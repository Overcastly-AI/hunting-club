// Set-up shared by core's Ask for a Hand tests. Not for production code.

import { HelpRequester } from '../help';
import type { Phone } from './party';

export const HERE = { lat: 46.0123, lon: -94.0456 };

export function requester(p: Phone, getLocation = () => HERE as typeof HERE | undefined) {
  return new HelpRequester(p.ctx, { getLocation, checkIns: p.checkIns });
}
