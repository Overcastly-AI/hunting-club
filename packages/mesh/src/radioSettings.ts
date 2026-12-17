/**
 * MeshClient's radio settings (MeshClient.ts): AdminMessages to our own radio, one settings
 * transaction (begin...commit) at a time, read-modify-write over the radio's config as it is when
 * each change's turn comes, waiting for the radio to settle after each reboot
 * (settingsTransaction.ts).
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
import type { SettingsResult, SendHandle } from './meshClientTypes';
import type { NodeDb } from './nodeDb';
import type { SendPacketInit } from './outgoing';

export interface RadioSettingsDeps {
  /** Sends a packet through the send queue (MeshClient.sendPacket). */
  readonly send: (init: SendPacketInit) => SendHandle;
  /** Resolves once the radio has settled from the last commit (SettingsTransaction.settled). */
  readonly settled: () => Promise<void>;
  readonly db: Pick<
    NodeDb,
    'nodes' | 'channels' | 'myNodeNum' | 'updateNode' | 'currentRadioConfig'
  >;
}

/** An AdminMessage to send (MeshClient.sendAdmin). */
export type AdminInit = MessageInitShape<typeof Admin.AdminMessageSchema>;

/** A provisioning plan, or a function that builds it when its turn comes (undefined: nothing). */
export type PlanSource = ProvisioningPlan | (() => ProvisioningPlan | undefined);

export class RadioSettings {
  private readonly deps: RadioSettingsDeps;
  private nextTxn = 1;
  private settingsChain: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(deps: RadioSettingsDeps) {
    this.deps = deps;
  }

  /** The client is closing: settings changes still to come give up. */
  close(): void {
    this.closed = true;
  }

  /** Sends an AdminMessage, by default to our own radio. */
  sendAdmin(
    admin: AdminInit,
    to?: number,
    edit?: { txn: number; edit?: 'begin' | 'commit' },
  ): SendHandle {
    return this.deps.send({
      portnum: Portnums.PortNum.ADMIN_APP,
      payload: encodeAdmin(admin),
      to: to ?? this.deps.db.myNodeNum,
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
      const handle = this.sendAdmin(
        m,
        undefined,
        txn ? { txn, ...(edit ? { edit } : {}) } : undefined,
      );
      if (!txn && v.case === 'setChannel') {
        // A lone set_channel saves without a reboot, so no config dump will show it: keep our
        // copy of the radio's channels in step once the radio took it.
        void handle.result.then((r) => {
          if (r.status === 'acked' || r.status === 'sent')
            this.deps.db.channels.set(v.value.index, v.value);
        });
      }
      return handle;
    });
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
      await this.deps.settled();
      if (this.closed) return { written: 0, failed: { status: 'cancelled' } };
      const msgs = build(this.deps.db.currentRadioConfig);
      if (msgs.length === 0) return { written: 0 };
      const results = await Promise.all(this.sendAdminMessages(msgs).map((h) => h.result));
      await this.deps.settled();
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
    const { db } = this.deps;
    const user = db.nodes.get(db.myNodeNum)?.user;
    if (user) {
      db.updateNode(db.myNodeNum, (n) => {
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
  provision(plan: PlanSource): Promise<SettingsResult> {
    return this.applySettings((current) => {
      const p = typeof plan === 'function' ? plan() : plan;
      return p ? buildProvisioningMessages(withCurrent(p, current)) : [];
    });
  }

  /** What provision would write to our radio now for the plan (provisioning.ts). */
  planWrite(plan: ProvisioningPlan): ProvisioningWrite {
    return provisioningWrite(withCurrent(plan, this.deps.db.currentRadioConfig));
  }
}

/** The plan over the radio's config (what the plan says of it wins). */
const withCurrent = (plan: ProvisioningPlan, current: CurrentRadioConfig): ProvisioningPlan => ({
  ...plan,
  current: { ...current, ...(plan.current ?? {}) },
});
