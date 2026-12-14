/**
 * The Hunt Club app messages on Meshtastic private port 314 (appPort.ts): their types, fields and
 * the codec's errors. The wire format is in appSchema.ts; the encoder and decoder in appPort.ts.
 */
import { CheckInMode, HelpAnswer, SharedShapeKind, type HarvestSex, type LocationShareCode } from '../domain';

export {
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  SharedShapeKind,
  type HarvestSex,
  type LocationShareCode,
} from '../domain';

export const HUNTCLUB_PORT = 314;
export const APP_PROTOCOL_VERSION = 1;
/** Hard cap for any app payload (spec). */
export const MAX_APP_PAYLOAD_BYTES = 200;

export enum AppMessageType {
  CheckIn = 1,
  CheckOut = 2,
  HelpRequest = 3,
  Receipt = 4,
  HarvestShare = 5,
  StandListVersion = 6,
  OverdueAlert = 7,
  SharedShape = 8,
  HelpReply = 9,
  HelpEnded = 10,
  ZonePresence = 11,
}

export interface LatLon {
  /** Degrees, WGS84. Stored on the wire at 1e-7 degree resolution. */
  lat: number;
  lon: number;
}

interface Base {
  /** Random uint32 chosen by the sender; with `sender` it identifies the message. */
  id: number;
  /** Meshtastic node number of the sender. */
  sender: number;
  /** Unix seconds; prefer GPS/radio time. Omit when unknown. */
  time?: number;
}

/** Where a hunter is on the club's ground: the property's and zone's mesh ids (both absent: off it). */
interface ZonePlace {
  /** The property's `mesh_id` (uint32, unique within the club). */
  propertyId?: number;
  /**
   * The zone's `mesh_id` (uint32, unique within the club). Wire field 6, named `areaId` before
   * zones: an older phone still reads it.
   */
  zoneId?: number;
}

/** Where a hunter is. Stands are optional: spot and moving use a pin or nothing. */
interface Placement extends ZonePlace {
  mode?: CheckInMode;
  /** The stand's `mesh_id` (uint32, unique within the club). */
  standId?: number;
  pin?: LatLon;
}

export interface CheckIn extends Base, Placement {
  type: AppMessageType.CheckIn;
  mode: CheckInMode;
  /**
   * Unix seconds the hunter expects to be out until, when they extended past
   * sunset + grace ("Still out? Extend 30 min"). Overdue is not raised
   * before this time.
   */
  until?: number;
  /**
   * What the hunter shares (LOCATION_SHARE_CODES): exact, or zone only (then never `pin` or
   * `standId`: only mode, property and zone). Absent from an app before Milestone 17: exact. A
   * value this build doesn't know reads as zone (decodeAppMessage), never as exact.
   */
  share?: LocationShareCode;
}

export interface CheckOut extends Base {
  type: AppMessageType.CheckOut;
  checkInId?: number;
}

export interface HelpRequest extends Base, Placement {
  type: AppMessageType.HelpRequest;
  note?: string;
  /**
   * How old the pin's fix was when this copy was sent (seconds; absent: taken as of `time`). Every
   * copy carries the sender's freshest fix: a receiver keeps the freshest pin it heard. An app
   * before this field skips it and keeps the first copy's pin.
   */
  pinAge?: number;
}

export interface Receipt extends Base {
  type: AppMessageType.Receipt;
  /** The message id being acknowledged. */
  ackedId: number;
}

export interface HarvestShare extends Base, Placement {
  type: AppMessageType.HarvestShare;
  species: string;
  sex?: HarvestSex;
  note?: string;
  /**
   * What the harvest says of where (LOCATION_SHARE_CODES), as a CheckIn's `share`: zone (the
   * club's Zone only default) carries only mode, property and zone, never `pin` or `standId`.
   * Absent: exact (an app before this field, and every share under Exact, today too: so absent
   * keeps meaning exact). A value this build doesn't know reads as zone, never as exact.
   */
  share?: LocationShareCode;
}

export interface StandListVersion extends Base {
  type: AppMessageType.StandListVersion;
  version: number;
  /** The club's location policy (LOCATION_SHARE_CODES), so a phone offline learns a change. */
  policy?: LocationShareCode;
}

/**
 * A hunter sharing zone only, while checked in: the property and zone they are in now (both
 * absent: off the property). Sent when that changes (after the dwell rule) and as a keep-alive.
 * No ack and no Receipt, like a position; the latest by `time` wins.
 */
export interface ZonePresence extends Base, ZonePlace {
  type: AppMessageType.ZonePresence;
}

export interface OverdueAlert extends Base, Placement {
  type: AppMessageType.OverdueAlert;
  /** Node number of the member who is overdue. */
  subject: number;
  checkInId?: number;
}

/**
 * A pin, line or area one hunter sends another in a direct message (sent to one node, like a
 * direct text). It lives in that conversation on both phones only: never a club stand, zone
 * or property line. `points` are WGS84 degrees, carried at SHARED_SHAPE_PRECISION_DEG; an
 * zone's ring is not closed on the wire (no repeated first point).
 */
export interface SharedShape extends Base {
  type: AppMessageType.SharedShape;
  shape: SharedShapeKind;
  label?: string;
  points: readonly LatLon[];
}

/**
 * A hunter's answer to someone else's Ask for a Hand: coming, or can't come. Sent to the whole
 * party or club (everyone sees who is coming); a changed answer is a new message, and the latest
 * from a person wins (`time`, then the order heard).
 */
export interface HelpReply extends Base {
  type: AppMessageType.HelpReply;
  /** Node number of the hunter who asked for a hand. */
  subject: number;
  /** The HelpRequest's message id. */
  ackedId: number;
  answer: HelpAnswer;
}

/** The hunter who asked for a hand is OK now, or has stopped asking: the request is over. */
export interface HelpEnded extends Base {
  type: AppMessageType.HelpEnded;
  /** The HelpRequest's message id. */
  ackedId: number;
}

export type AppMessage =
  | CheckIn
  | CheckOut
  | HelpRequest
  | Receipt
  | HarvestShare
  | StandListVersion
  | OverdueAlert
  | SharedShape
  | HelpReply
  | HelpEnded
  | ZonePresence;

/** The keys of each member of a union, together. */
type KeysOfEach<T> = T extends unknown ? keyof T : never;
/** Every property any app message can carry (except `type`). */
export type FieldName = Exclude<KeysOfEach<AppMessage>, 'type'>;

export type AppCodecErrorCode =
  | 'too-short'
  | 'unsupported-version'
  | 'unknown-type'
  | 'malformed'
  | 'missing-field'
  | 'invalid-field'
  | 'too-large';

export class AppCodecError extends Error {
  constructor(
    readonly code: AppCodecErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppCodecError';
  }
}
