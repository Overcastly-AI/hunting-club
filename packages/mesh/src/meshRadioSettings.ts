/**
 * MeshClient's radio settings (MeshClient.ts): AdminMessages to our own radio, one settings
 * transaction (begin...commit) at a time, read-modify-write over the radio's config as it is when
 * each change's turn comes, waiting for the radio to settle after each reboot.
 */
import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Mesh, Portnums } from './protobufs';
import { encodeAdmin } from './codec/radio';
import {
  buildProvisioningMessages,
  provisioningWrite,
  type AdminMessage,
  type CurrentRadioConfig,
  type ProvisioningPlan,
  type ProvisioningWrite,
} from './provisioning';
import { ownerMessages, type Owner } from './owner';
import { MeshReceiver } from './meshReceiver';
import type { SettingsResult, SendHandle } from './meshClientTypes';

export abstract class MeshRadioSettings extends MeshReceiver {
  protected nextTxn = 1;
  protected settingsChain: Promise<unknown> = Promise.resolve();
  protected closed = false;

  /** Sends an AdminMessage, by default to our own radio. */
  sendAdmin(
    admin: MessageInitShape<typeof Admin.AdminMessageSchema>,
    opts: { to?: number } = {},
  ): SendHandle {
    return this.sendAdminPacket(admin, opts.to);
  }

  protected sendAdminPacket(
    admin: MessageInitShape<typeof Admin.AdminMessageSchema>,
    to?: number,
    edit?: { txn: number; edit?: 'begin' | 'commit' },
  ): SendHandle {
    return this.sendPacket({
      portnum: Portnums.PortNum.ADMIN_APP,
      payload: encodeAdmin(admin),
      to: to ?? this._myNodeNum,
      wantAck: false,
      wantResponse: true,
      // The radio answers an admin request with a Routing reply; wait for it like an ack.
      awaitRouting: true,
      ...(edit ? { edit } : {}),
    });
  }

  /**
   * Sends AdminMessages to our own radio. A begin_edit_settings ... commit_edit_settings run
   * is one transaction: if the link drops before its commit is written, the rest of it is
   * never sent (it would land outside the transaction, on a radio that dropped the first half)
   * and every part settles as failed. After the commit, nothing more is written until the radio
   * has rebooted (settled()).
   */
  sendAdminMessages(msgs: readonly AdminMessage[]): SendHandle[] {
    const txn = msgs[0]?.payloadVariant.case === 'beginEditSettings' ? this.nextTxn++ : undefined;
    return msgs.map((m) => {
      const v = m.payloadVariant;
      const edit =
        v.case === 'beginEditSettings'
          ? 'begin'
          : v.case === 'commitEditSettings'
            ? 'commit'
            : undefined;
      const handle = this.sendAdminPacket(
        m,
        undefined,
        txn ? { txn, ...(edit ? { edit } : {}) } : undefined,
      );
      if (!txn && v.case === 'setChannel') {
        // A lone set_channel saves without a reboot, so no config dump will show it: keep our
        // copy of the radio's channels in step once the radio took it.
        void handle.result.then((r) => {
          if (r.status === 'acked' || r.status === 'sent')
            this.channels.set(v.value.index, v.value);
        });
      }
      return handle;
    });
  }

  /** What our radio holds now, for a read-modify-write (provisioning.ts). */
  get currentRadioConfig(): CurrentRadioConfig {
    const user = this.radioUser;
    return {
      ...(this.config.device ? { device: this.config.device } : {}),
      ...(this.config.position ? { position: this.config.position } : {}),
      ...(this.config.lora ? { lora: this.config.lora } : {}),
      ...(this.channels.size ? { channels: this.channels } : {}),
      ...(user
        ? {
            owner: {
              longName: user.longName,
              shortName: user.shortName,
              isLicensed: user.isLicensed,
            },
          }
        : {}),
    };
  }

  /**
   * Changes our radio's settings, one change at a time: each waits until the radio has settled
   * from the one before (its reboot is over), then builds its AdminMessages from the radio's
   * config as it is at that moment (read-modify-write), sends them, and waits for the radio to
   * settle again. Every settings writer goes through here, so two can never interleave or land
   * in each other's reboot. `build` returns no messages when nothing differs.
   */
  applySettings(build: (current: CurrentRadioConfig) => AdminMessage[]): Promise<SettingsResult> {
    const run = async (): Promise<SettingsResult> => {
      await this.settled();
      if (this.closed) return { written: 0, failed: { status: 'cancelled' } };
      const msgs = build(this.currentRadioConfig);
      if (msgs.length === 0) return { written: 0 };
      const results = await Promise.all(this.sendAdminMessages(msgs).map((h) => h.result));
      await this.settled();
      const failed = results.find((r) => r.status !== 'acked' && r.status !== 'sent');
      return failed ? { written: msgs.length, failed } : { written: msgs.length };
    };
    const next = this.settingsChain.then(run, run);
    this.settingsChain = next.catch(() => undefined);
    return next;
  }

  /**
   * Writes our name and initials to our radio (see owner.ts; validate first) in one settings
   * transaction (one reboot), and to our own node record, which is what `sendNodeInfo` shares.
   * Nothing is written when the radio already carries them.
   */
  setOwner(owner: Owner): Promise<SettingsResult> {
    const user = this.nodes.get(this._myNodeNum)?.user;
    if (user) {
      this.updateNode(this._myNodeNum, (n) => {
        n.user = create(Mesh.UserSchema, { ...user, ...owner });
      });
    }
    return this.applySettings((current) => ownerMessages(current, owner));
  }

  /**
   * Brings our radio to a provisioning plan's profile, read-modify-write over the radio's
   * config when its turn comes (applySettings). Writes nothing when the radio already matches.
   * Given a function, the plan is built when its turn comes, so a write queued behind others
   * puts on what is wanted then, never what was wanted when it was queued (undefined: nothing).
   */
  provision(
    plan: ProvisioningPlan | (() => ProvisioningPlan | undefined),
  ): Promise<SettingsResult> {
    return this.applySettings((current) => {
      const p = typeof plan === 'function' ? plan() : plan;
      return p ? buildProvisioningMessages(withCurrent(p, current)) : [];
    });
  }

  /** What provision would write to our radio now for the plan (provisioning.ts). */
  planWrite(plan: ProvisioningPlan): ProvisioningWrite {
    return provisioningWrite(withCurrent(plan, this.currentRadioConfig));
  }

  /** True when our radio already carries the plan's profile (provision would write nothing). */
  matchesPlan(plan: ProvisioningPlan): boolean {
    return this.planWrite(plan) === 'none';
  }
}

/** The plan over the radio's config (what the plan says of it wins). */
const withCurrent = (plan: ProvisioningPlan, current: CurrentRadioConfig): ProvisioningPlan => ({
  ...plan,
  current: { ...current, ...(plan.current ?? {}) },
});
