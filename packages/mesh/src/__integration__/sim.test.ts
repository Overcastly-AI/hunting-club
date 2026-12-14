/**
 * Integration tests against stock Meshtastic firmware running as
 * `meshtasticd --sim` (CI workflow "mesh-sim"). Each test reports what it
 * saw with report(), so the job log shows what works on real firmware even
 * while the job is non-blocking.
 */
import type { MeshClient } from '../MeshClient';
import { AppMessageType, CheckInMode, type AppMessage } from '../codec/appPort';
import { generatePartyChannelSet } from '../codec/channelUrl';
import { Config } from '../protobufs';
import { seededRandom } from '../testing/seededRandom';
import {
  SIM_ENABLED,
  SIM_IS_FAKE,
  clientLogs,
  connectClient,
  report,
  simNodes,
  sleep,
  stopSim,
  withTimeout,
  type SimNode,
} from './sim';
import { provisionRadio } from './simSteps';
import { twoNodeTests } from './simTwoNodes';

const suite = SIM_ENABLED ? describe : describe.skip;

let nodes: SimNode[] = [];
let clients: MeshClient[] = [];
const party = generatePartyChannelSet({ random: seededRandom(0x5eed) });
const a = () => clients[0]!;
const sim = { a, b: () => clients[1]!, clients: () => clients, party };

async function connectAll() {
  await Promise.all(clients.map((c) => c.close().catch(() => {})));
  clients = await Promise.all(nodes.map((n) => connectClient(n)));
}

suite('meshtasticd --sim', () => {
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

  handshakeTests();
  radioTests();
  describe('two nodes', () => twoNodeTests(sim));
});

function handshakeTests(): void {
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
}

function radioTests(): void {
  it('provisioning: party channel (and UDP mesh for the simulator) accepted and kept', async () => {
    for (const c of clients) {
      const results = await provisionRadio(c, party);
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
}
