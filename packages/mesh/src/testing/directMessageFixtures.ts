// Set-up shared by the direct message tests. Not for production code.

import { MeshClient } from '../MeshClient';
import { FIRMWARE_TEXT_RATE_LIMIT_MS } from '../firmware';

/** Long enough for the client's spacing between two texts (the firmware's rate limit). */
export const TEXT_GAP = FIRMWARE_TEXT_RATE_LIMIT_MS + 1_000;

export const sendDirect = (from: MeshClient, to: number, text = 'Meet at the truck') =>
  from.sendText(text, { to, wantAck: true });
