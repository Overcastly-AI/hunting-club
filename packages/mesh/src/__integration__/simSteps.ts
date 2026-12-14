/**
 * Steps of the meshtasticd --sim integration tests (sim.test.ts): provisioning a radio, and the
 * probes the two-node tests listen with.
 */
import { clone, create, toBinary } from '@bufbuild/protobuf';
import type { MeshClient, SettingsResult } from '../MeshClient';
import { AppMessageType, type AppMessage } from '../codec/appPort';
import type { ChannelSet } from '../codec/channelUrl';
import { inEditTransaction, planFromChannelSet } from '../provisioning';
import { Admin, Config, Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import { SIM_IS_FAKE, nextEvent, report, sleep, withTimeout } from './sim';

/** The hunter picks the region (the app never guesses one): here, US. */
const setUsRegion = (c: MeshClient) =>
  c.applySettings((current) =>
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
  );

/** Let simulated nodes on one host mesh over UDP multicast (firmware 2.6+). */
const meshOverUdp = (c: MeshClient) =>
  c.applySettings(() => {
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
  });

/** Provisions one radio with the party channel (and UDP mesh for the simulator). */
export async function provisionRadio(c: MeshClient, party: ChannelSet): Promise<SettingsResult[]> {
  const results: SettingsResult[] = [];
  if (c.config.lora?.region === Config.Config_LoRaConfig_RegionCode.UNSET) {
    results.push(await setUsRegion(c));
  }
  results.push(
    await withTimeout(
      c.provision({ ...planFromChannelSet(party), sharingLocation: true }),
      150_000,
      'provisioning',
    ),
  );
  if (!SIM_IS_FAKE) results.push(await meshOverUdp(c));
  return results;
}

/**
 * Positions B hears from A (`positions`), A's own fix sent to its radio only (firmware
 * PositionModule "Incoming update from MYSELF", never broadcast), and B asking A for one.
 */
export function positionProbe(a: MeshClient, b: MeshClient) {
  const from = a.myNodeNum;
  const positions: string[] = [];
  const off = b.on('heard', (h) => {
    if (h.from === from && h.portnum === PORT.position)
      positions.push(`ch${h.channel}:${h.packetId.toString(16)}`);
  });
  const here = toBinary(
    Mesh.PositionSchema,
    create(Mesh.PositionSchema, { latitudeI: 460_001_000, longitudeI: -940_001_000 }),
  );
  const sendOwnFix = () =>
    a.sendPacket({ portnum: Portnums.PortNum.POSITION_APP, payload: here, to: from });
  const askForPosition = () =>
    b.sendPacket({
      portnum: Portnums.PortNum.POSITION_APP,
      payload: toBinary(Mesh.PositionSchema, create(Mesh.PositionSchema)),
      to: from,
      wantResponse: true,
    });
  return { positions, off, sendOwnFix, askForPosition };
}

/** What B hears in the de-duplication test: texts, app messages, repeats and every packet. */
export function dedupProbe(b: MeshClient) {
  const heard = { texts: [] as string[], apps: [] as number[], repeats: [] as number[] };
  const packets: string[] = [];
  const offs = [
    b.on('text', (t) => heard.texts.push(t.text)),
    b.on('appMessage', ({ message }) => heard.apps.push(message.id)),
    b.on('appMessageRepeat', ({ message }) => heard.repeats.push(message.id)),
    b.on('heard', (h) => packets.push(`${h.portnum}:${h.packetId.toString(16)}`)),
  ];
  return { ...heard, packets, offs };
}

/** A's CheckOut `id` sent once more (a sender retry), awaited as `event` at B. */
export async function checkOutAt(
  a: MeshClient,
  b: MeshClient,
  id: number,
  event: 'appMessage' | 'appMessageRepeat',
  what: string,
) {
  const arrived = nextEvent<{ message: AppMessage }>(
    (cb) => b.on(event, cb),
    (e) => e.message.id === id,
    90_000,
    what,
  );
  a.sendAppMessage({ type: AppMessageType.CheckOut, id, sender: a.myNodeNum }, { wantAck: false });
  await arrived;
}

/** A text from A that B hears; then a wait for any second copy. */
export async function textOnce(a: MeshClient, b: MeshClient, settle: number) {
  const arrived = nextEvent<{ text: string }>(
    (cb) => b.on('text', cb),
    (t) => t.text === 'only once',
    90_000,
    'dedup text at B',
  );
  const textSend = a.sendText('only once');
  await arrived;
  await sleep(settle);
  return textSend;
}

/** Each client's state and queue, for the job log. */
export function reportClients(clients: readonly MeshClient[]): void {
  for (const [i, c] of clients.entries()) {
    report(`client ${i}: state ${c.state}, ${c.pendingCount} queued`);
  }
}
