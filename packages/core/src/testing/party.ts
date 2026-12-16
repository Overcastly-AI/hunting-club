/**
 * Test harness: a party of radios on one FakeAir, each phone running the
 * core services. Shared by every core test file.
 */
import type { CalendarDay, SunApi } from '@huntclub/shared';
import { connectedMesh, createClient, NODES, seededRandom, tick } from '@huntclub/mesh/testing';
import type { FakeAir, FakeAirOptions, FakeRadio, FakeRadioOptions } from '@huntclub/mesh/testing';
import {
  HUNTCLUB_PORT,
  generatePartyChannelSet,
  decodeAppMessage,
  encodeJoinUrl,
  type AppMessage,
  type AppMessageType,
  type ChannelSet,
  type MeshClient,
  type MeshClientOptions,
} from '@huntclub/mesh';
import { CheckInController } from '../checkIn';
import type { CheckInOptions } from '../openCheckIn';
import { CheckInBoard } from '../checkInBoard';
import { CORE_CONFIG } from '../config';
import { MemoryPartyStore, type StoredParty } from '../partyStore';
import { DeliveryTracker, ReceiptService, type ReceiptPolicy } from '../receipts';

/** A fixed test location (central Minnesota). */
export const HOME = { lat: 46.0, lon: -94.0 } as const;

/**
 * Deterministic SunApi for tests: sunset every UTC day at `sunsetUtcHour`,
 * sunrise ten hours earlier, calendar days in UTC. The real calculation is `SUN` in ../sun.ts.
 */
export function fixedSun(
  sunsetUtcHour = 23,
  polar: 'polarDay' | 'polarNight' | null = null,
): SunApi {
  return {
    localCalendarDay: (d: Date): CalendarDay => ({
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
    }),
    sunTimes: (day: CalendarDay) =>
      polar
        ? { kind: polar }
        : {
            kind: 'normal',
            sunrise: new Date(Date.UTC(day.year, day.month - 1, day.day, sunsetUtcHour - 10)),
            sunset: new Date(Date.UTC(day.year, day.month - 1, day.day, sunsetUtcHour)),
          },
  };
}

export interface Phone {
  radio: FakeRadio;
  client: MeshClient;
  checkIns: CheckInController;
  board: CheckInBoard;
  receipts: ReceiptService;
  delivery: DeliveryTracker;
  /** The context the services were built with (deterministic random). */
  ctx: { client: MeshClient; random: ReturnType<typeof seededRandom> };
}

/** Alice, Bob and (optionally) Carol, connected over FakeAir, with receipts running. */
export async function party(
  opts: {
    size?: 2 | 3 | 4;
    /** Each radio starts on its own private channel (nobody hears anybody until they share a party). */
    separateChannels?: boolean;
    air?: FakeAirOptions;
    receipts?: Partial<ReceiptPolicy>;
    clubModes?: boolean;
    /** Extra check-in options for each phone, by index (its LocationPrivacy, zoneOf). */
    checkIn?: (index: number) => Omit<CheckInOptions, 'clubModes'>;
    /** Extra options for every phone's MeshClient and every FakeRadio. */
    client?: Partial<MeshClientOptions>;
    radio?: Partial<FakeRadioOptions>;
  } = {},
): Promise<{ phones: Phone[]; air: FakeAir }> {
  const nodes = [NODES.alice, NODES.bob, NODES.carol, NODES.dave].slice(0, opts.size ?? 3);
  const mesh = await connectedMesh(
    nodes.map((nodeNum) =>
      opts.separateChannels
        ? {
            ...opts.radio,
            nodeNum,
            channels: generatePartyChannelSet({ random: seededRandom(nodeNum), name: 'Solo' })
              .settings,
          }
        : { ...opts.radio, nodeNum },
    ),
    { ...(opts.air ? { air: opts.air } : {}), ...(opts.client ? { client: opts.client } : {}) },
  );
  const phones = mesh.clients.map((client, i) => {
    const ctx = { client, random: seededRandom(nodes[i]! ^ 0x5eed) };
    return {
      radio: mesh.radios[i]!,
      client,
      checkIns: new CheckInController(ctx, {
        clubModes: opts.clubModes ?? false,
        ...opts.checkIn?.(i),
      }),
      board: new CheckInBoard(ctx),
      receipts: new ReceiptService(ctx, opts.receipts).start(),
      delivery: new DeliveryTracker(client),
      ctx,
    };
  });
  return { phones, air: mesh.air };
}

/**
 * `p` on a new radio link that has not linked yet (a relaunch, Reconnect or a permission change,
 * with the radio off or out of range): no node number until `client.connect()`. Its packet ids
 * are new ones (as a real phone's are), so the other radios never drop one as a repeat.
 */
export function unlinked(p: Phone, seed = 1): Phone {
  const client = createClient(p.radio, { random: seededRandom(p.radio.nodeNum + seed) });
  return { ...p, client, ctx: { client, random: seededRandom(seed) } };
}

/** Start time used by tests: 2026-11-26 14:00 UTC (sunset in fixedSun() is 23:00 UTC). */
export const T0 = Date.UTC(2026, 10, 26, 14);

/** Every app message that went over the air, decoded, with its packet id, in order. */
function appPacketsOnAir(air: FakeAir): { packetId: number; message: AppMessage }[] {
  return air.log
    .filter((p) => Number(p.data.portnum) === HUNTCLUB_PORT)
    .map((p) => ({ packetId: p.id, message: decodeAppMessage(p.data.payload) }));
}

/** Every app message that went over the air, decoded, in order. */
export const appMessagesOnAir = (air: FakeAir): AppMessage[] =>
  appPacketsOnAir(air).map((p) => p.message);

/** App messages of one type that went over the air, decoded, with their packet ids, in order. */
export function packetsOnAir<T extends AppMessageType>(
  air: FakeAir,
  type: T,
): { packetId: number; message: Extract<AppMessage, { type: T }> }[] {
  return appPacketsOnAir(air).filter(
    (p): p is { packetId: number; message: Extract<AppMessage, { type: T }> } =>
      p.message.type === type,
  );
}

/** App messages of one type that went over the air, decoded, in order. */
export function onAir<T extends AppMessageType>(
  air: FakeAir,
  type: T,
): Extract<AppMessage, { type: T }>[] {
  return packetsOnAir(air, type).map((p) => p.message);
}

/** A saved party on `channelSet` (its join link holds the key), as PartyStore keeps it. */
export function savedParty(
  channelSet: ChannelSet,
  overrides: Partial<StoredParty> = {},
): StoredParty {
  const id = overrides.id ?? 'partyAAA';
  return {
    id,
    joinLink: encodeJoinUrl({ channelSet, target: { kind: 'party', partyId: id } }),
    role: 'creator',
    joinedAt: T0,
    channelIndex: 0,
    members: [],
    ...overrides,
  };
}

/**
 * A party store whose first `step` (load or save) fails as a phone's can (bad JSON, a SQLite error,
 * a Keystore that will not decrypt), with words a report must never repeat: they quote the saved
 * join link, which holds the channel key. Later calls work.
 */
export class FailingPartyStore extends MemoryPartyStore {
  readonly error: Error;
  private failing = true;

  constructor(
    private readonly step: 'load' | 'save',
    saved: StoredParty | null = null,
  ) {
    super(saved);
    this.error = new SyntaxError(`Unexpected token in JSON: ${saved?.joinLink ?? 'huntclub://'}`);
  }

  override load(): Promise<StoredParty | null> {
    return this.failsAt('load') ? Promise.reject(this.error) : super.load();
  }

  override save(party: StoredParty): Promise<void> {
    return this.failsAt('save') ? Promise.reject(this.error) : super.save(party);
  }

  private failsAt(step: 'load' | 'save'): boolean {
    if (!this.failing || step !== this.step) return false;
    this.failing = false;
    return true;
  }
}

/**
 * Runs a promise while advancing fake time (a second at a time) until it settles, or `ms` (a party
 * join's discovery and then some) has passed.
 */
export async function settle<T>(
  p: Promise<T>,
  ms = CORE_CONFIG.party.discoveryMs + 5_000,
): Promise<T> {
  let done = false;
  const out = p.finally(() => (done = true));
  out.catch(() => {}); // the caller asserts on it; don't report it as unhandled meanwhile
  for (let t = 0; t < ms && !done; t += 1_000) await tick(1_000);
  return out;
}
