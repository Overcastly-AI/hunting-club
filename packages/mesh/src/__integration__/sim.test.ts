/**
 * Integration tests against stock Meshtastic firmware running as
 * `meshtasticd --sim` (CI workflow "mesh-sim"). Each test reports what it
 * saw with report(), so the job log shows what works on real firmware even
 * while the job is non-blocking.
 */
import { clone, create, toBinary } from '@bufbuild/protobuf';
import type { MeshClient, SettingsResult } from '../MeshClient';
import { AppMessageType, CheckInMode, SharedShapeKind, type AppMessage } from '../codec/appPort';
import { generatePartyChannelSet } from '../codec/channelUrl';
import { inEditTransaction, planFromChannelSet } from '../provisioning';
import { Admin, Config, Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import { seededRandom } from '../testing/seededRandom';
import {
  SIM_ENABLED,
  SIM_IS_FAKE,
  clientLogs,
  connectClient,
  nextEvent,
  report,
  simNodes,
  sleep,
  stopSim,
  withTimeout,
  type SimNode,
} from './sim';

const suite = SIM_ENABLED ? describe : describe.skip;

suite('meshtasticd --sim', () => {
  let nodes: SimNode[] = [];
  let clients: MeshClient[] = [];
  const party = generatePartyChannelSet({ random: seededRandom(0x5eed) });
  const a = () => clients[0]!;
  const b = () => clients[1]!;
  const twoNodes = () => clients.length >= 2;

  async function connectAll() {
    await Promise.all(clients.map((c) => c.close().catch(() => {})));
    clients = await Promise.all(nodes.map((n) => connectClient(n)));
  }

  beforeAll(async () => {
    nodes = await simNodes();
    expect(nodes.length).toBeGreaterThanOrEqual(1);
    report(
      `nodes: ${nodes.map((n) => `${n.host}:${n.port}`).join(', ')}${SIM_IS_FAKE ? ' (fake)' : ''}`,
    );
    await connectAll();
  });

  afterAll(async () => {
    // Client-side view of every send (ids, ports, queue status, states), for diagnosing CI runs.
    for (const [node, lines] of clientLogs) {
      report(
        `client log ${node} (last ${Math.min(lines.length, 80)} lines):\n  ${lines.slice(-80).join('\n  ')}`,
      );
    }
    await Promise.all(clients.map((c) => c.close().catch(() => {})));
    await stopSim();
  });

  it('handshake: config dump with my_info, node info, channels and firmware version', () => {
    for (const c of clients) {
      expect(c.state).toBe('ready');
      expect(c.myNodeNum).toBeGreaterThan(0);
      expect(c.channels.size).toBeGreaterThan(0);
      expect(c.nodes.get(c.myNodeNum)?.user).toBeDefined();
      report(
        `handshake ok: node !${c.myNodeNum.toString(16)} firmware ${c.firmwareVersion ?? '?'}, ` +
          `${c.channels.size} channels, config sections: ${Object.keys(c.config).join(',')}`,
      );
    }
  });

  it('re-handshake on a new connection', async () => {
    const first = a().myNodeNum;
    await connectAll();
    expect(a().myNodeNum).toBe(first);
    report('re-handshake on reconnect ok');
  });

  it('provisioning: party channel (and UDP mesh for the simulator) accepted and kept', async () => {
    for (const c of clients) {
      const results: SettingsResult[] = [];
      if (c.config.lora?.region === Config.Config_LoRaConfig_RegionCode.UNSET) {
        // The hunter picks the region (the app never guesses one): here, US.
        results.push(
          await c.applySettings((current) =>
            inEditTransaction([
              create(Admin.AdminMessageSchema, {
                payloadVariant: {
                  case: 'setConfig',
                  value: {
                    payloadVariant: {
                      case: 'lora',
                      value: { ...current.lora!, region: Config.Config_LoRaConfig_RegionCode.US },
                    },
                  },
                },
              }),
            ]),
          ),
        );
      }
      results.push(
        await withTimeout(
          c.provision({ ...planFromChannelSet(party), sharingLocation: true }),
          150_000,
          'provisioning',
        ),
      );
      if (!SIM_IS_FAKE) {
        // Let simulated nodes on one host mesh over UDP multicast (firmware 2.6+).
        results.push(
          await c.applySettings(() => {
            const network = c.config.network
              ? clone(Config.Config_NetworkConfigSchema, c.config.network)
              : create(Config.Config_NetworkConfigSchema);
            network.enabledProtocols = Config.Config_NetworkConfig_ProtocolFlags.UDP_BROADCAST;
            return inEditTransaction([
              create(Admin.AdminMessageSchema, {
                payloadVariant: {
                  case: 'setConfig',
                  value: { payloadVariant: { case: 'network', value: network } },
                },
              }),
            ]);
          }),
        );
      }
      report(
        `provisioning !${c.myNodeNum.toString(16)}: ${JSON.stringify(results.map((r) => r.written))}`,
      );
      expect(results.filter((r) => r.failed)).toEqual([]);
    }

    // The radio may restart to apply the settings: reconnect and read them back.
    await sleep(SIM_IS_FAKE ? 100 : 5_000);
    await connectAll();
    for (const c of clients) {
      const ch = c.channels.get(0)?.settings;
      expect(ch?.psk).toEqual(party.settings[0]!.psk);
      expect(ch?.moduleSettings?.positionPrecision).toBe(32);
      expect(c.config.device?.rebroadcastMode).toBe(Config.Config_DeviceConfig_RebroadcastMode.ALL);
      report(
        `after provisioning !${c.myNodeNum.toString(16)}: party channel active, region ${
          Config.Config_LoRaConfig_RegionCode[c.config.lora?.region ?? 0]
        }, UDP ${c.config.network?.enabledProtocols ?? 0}`,
      );
    }
  });

  it('app-port message: a CheckIn is accepted by the radio and settles', async () => {
    const msg: AppMessage = {
      type: AppMessageType.CheckIn,
      id: 0x1234_5678,
      sender: a().myNodeNum,
      time: Math.floor(Date.now() / 1000),
      mode: CheckInMode.Spot,
      pin: { lat: 46.0001, lon: -94.0001 },
    };
    const result = await withTimeout(a().sendAppMessage(msg).result, 150_000, 'CheckIn result');
    report(`CheckIn send result: ${JSON.stringify(result)}`);
    expect(['acked', 'failed', 'sent']).toContain(result.status);
  });

  describe('two nodes', () => {
    const maybe = (name: string, fn: () => Promise<void>) =>
      it(name, async () => {
        if (!twoNodes()) {
          report(`skipped (one node): ${name}`);
          return;
        }
        await fn();
      });

    maybe('text both ways', async () => {
      const toB = nextEvent<{ text: string; from: number }>(
        (cb) => b().on('text', cb),
        (t) => t.text === 'ping from A',
        90_000,
        'text A→B',
      );
      a().sendText('ping from A');
      const got = await toB;
      expect(got.from).toBe(a().myNodeNum);
      const toA = nextEvent<{ text: string }>(
        (cb) => a().on('text', cb),
        (t) => t.text === 'pong from B',
        90_000,
        'text B→A',
      );
      b().sendText('pong from B');
      await toA;
      report('text both ways ok');
    });

    maybe(
      'direct messages: settle on the destination’s ack, or fail with a named problem',
      async () => {
        const to = b().myNodeNum;
        // Firmware 2.5+ only sends a direct message to a node whose public key it holds.
        report(
          `direct: A holds B's key ${a().hasPublicKey(to)}, B holds A's key ${b().hasPublicKey(a().myNodeNum)}`,
        );
        const received: string[] = [];
        const offs = [
          b().on('text', (t) => {
            if (t.isDirect) received.push(`text pki=${t.pkiEncrypted === true} ch=${t.channel}`);
          }),
          b().on('appMessage', (e) => {
            if (e.to === to) received.push(`app pki=${e.pkiEncrypted === true} ch=${e.channel}`);
          }),
        ];
        try {
          const shape: AppMessage = {
            type: AppMessageType.SharedShape,
            id: 0x5a9e0001,
            sender: a().myNodeNum,
            shape: SharedShapeKind.Pin,
            points: [{ lat: 46.0001, lon: -94.0001 }],
          };
          const sends = [
            ['app', a().sendAppMessage(shape, { to, wantAck: true })],
            ['text', a().sendText('direct from A', { to, wantAck: true })],
          ] as const;
          for (const [kind, handle] of sends) {
            const result = await withTimeout(handle.result, 150_000, `direct ${kind} result`);
            report(`direct ${kind}: ${JSON.stringify(result)}`);
            if (result.status === 'acked') expect(result.by).toBe(to);
            else expect(['failed', 'timeout']).toContain(result.status);
          }
          await sleep(SIM_IS_FAKE ? 1_000 : 10_000);
          report(`direct: B got ${received.length ? received.join(', ') : 'nothing'}`);
        } finally {
          offs.forEach((off) => off());
        }
      },
    );

    maybe(
      'zone only: no POSITION_APP leaves a radio at precision 0, not even in reply to a request',
      async () => {
        const settle = SIM_IS_FAKE ? 1_000 : 30_000;
        const from = a().myNodeNum;
        const positions: string[] = [];
        const off = b().on('heard', (h) => {
          if (h.from === from && h.portnum === PORT.position)
            positions.push(`ch${h.channel}:${h.packetId.toString(16)}`);
        });
        // A position the radio could share: the phone's fix sent to its own radio only (firmware
        // PositionModule "Incoming update from MYSELF"), never broadcast.
        const here = toBinary(
          Mesh.PositionSchema,
          create(Mesh.PositionSchema, { latitudeI: 460_001_000, longitudeI: -940_001_000 }),
        );
        const askForPosition = () =>
          b().sendPacket({
            portnum: Portnums.PortNum.POSITION_APP,
            payload: toBinary(Mesh.PositionSchema, create(Mesh.PositionSchema)),
            to: from,
            wantResponse: true,
          });
        try {
          // Zone only while checked in: position_precision 0 on every channel (a lone set_channel).
          const zoneOnly = await withTimeout(
            a().provision({ ...planFromChannelSet(party), sharingLocation: false }),
            150_000,
            'zone-only provisioning',
          );
          report(`zone only: wrote ${JSON.stringify(zoneOnly.written)}`);
          expect(zoneOnly.failed).toBeFalsy();
          expect(a().channels.get(0)?.settings?.moduleSettings?.positionPrecision ?? 0).toBe(0);
          a().sendPacket({ portnum: Portnums.PortNum.POSITION_APP, payload: here, to: from });
          askForPosition();
          await sleep(settle);
          report(`zone only: B heard ${positions.length} positions from A: ${positions.join(' ')}`);
          expect(positions).toEqual([]);

          // Show my exact location (or an open Ask for a Hand): precision 32 on the hunt channel.
          await withTimeout(
            a().provision({ ...planFromChannelSet(party), sharingLocation: true }),
            150_000,
            'exact provisioning',
          );
          askForPosition();
          await sleep(settle);
          report(`exact: B heard ${positions.length} positions from A after a request`);
          // Real firmware answers only with a fix of its own; the fake radio has the phone's.
          if (SIM_IS_FAKE) expect(positions.length).toBeGreaterThan(0);
        } finally {
          off();
        }
      },
    );

    maybe('CheckIn + Receipt on the app port', async () => {
      const checkInId = 0x0c0ffee0;
      const off = b().on('appMessage', ({ message }) => {
        if (message.type === AppMessageType.CheckIn) {
          b().sendAppMessage(
            {
              type: AppMessageType.Receipt,
              id: 0x0dec0de0,
              sender: b().myNodeNum,
              ackedId: message.id,
            },
            { wantAck: false },
          );
        }
      });
      const receipt = nextEvent<{ message: AppMessage }>(
        (cb) => a().on('appMessage', cb),
        (e) => e.message.type === AppMessageType.Receipt,
        90_000,
        'Receipt at A',
      );
      a().sendAppMessage({
        type: AppMessageType.CheckIn,
        id: checkInId,
        sender: a().myNodeNum,
        mode: CheckInMode.Moving,
      });
      const r = await receipt;
      off();
      expect(r.message).toMatchObject({
        type: AppMessageType.Receipt,
        ackedId: checkInId,
        sender: b().myNodeNum,
      });
      report('CheckIn + Receipt ok');
    });

    maybe(
      'de-duplication: one event per message, and a retried app message is a repeat',
      async () => {
        const settle = SIM_IS_FAKE ? 1_000 : 20_000;
        const texts: string[] = [];
        const apps: number[] = [];
        const repeats: number[] = [];
        const heard: string[] = [];
        const offs = [
          b().on('text', (t) => texts.push(t.text)),
          b().on('appMessage', ({ message }) => apps.push(message.id)),
          b().on('appMessageRepeat', ({ message }) => repeats.push(message.id)),
          b().on('heard', (h) => heard.push(`${h.portnum}:${h.packetId.toString(16)}`)),
        ];
        try {
          // A text: wait for it, then make sure no second copy follows.
          const arrived = nextEvent<{ text: string }>(
            (cb) => b().on('text', cb),
            (t) => t.text === 'only once',
            90_000,
            'dedup text at B',
          );
          const textSend = a().sendText('only once');
          await arrived;
          await sleep(settle);
          report(
            `dedup text: send result ${JSON.stringify(await textSend.result)}, copies seen ${texts.length}`,
          );
          expect(texts.filter((t) => t === 'only once')).toHaveLength(1);

          // The same app message id twice under two packets (a sender retry).
          const id = 0x0fed0001;
          const first = nextEvent<{ message: AppMessage }>(
            (cb) => b().on('appMessage', cb),
            (e) => e.message.id === id,
            90_000,
            'dedup app message at B',
          );
          a().sendAppMessage(
            { type: AppMessageType.CheckOut, id, sender: a().myNodeNum },
            { wantAck: false },
          );
          await first;
          const again = nextEvent<{ message: AppMessage }>(
            (cb) => b().on('appMessageRepeat', cb),
            (e) => e.message.id === id,
            90_000,
            'retried app message at B',
          );
          a().sendAppMessage(
            { type: AppMessageType.CheckOut, id, sender: a().myNodeNum },
            { wantAck: false },
          );
          await again;
          await sleep(settle);
          expect(apps.filter((x) => x === id)).toHaveLength(1);
          expect(repeats.filter((x) => x === id)).toHaveLength(1);
          report('de-duplication ok (text once; app message once plus one repeat)');
        } finally {
          offs.forEach((off) => off());
          report(`dedup: B heard ${heard.length} packets: ${heard.join(' ')}`);
          for (const [i, c] of clients.entries()) {
            report(`client ${i}: state ${c.state}, ${c.pendingCount} queued`);
          }
        }
      },
    );
  });
});
