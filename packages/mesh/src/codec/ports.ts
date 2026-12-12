import { Portnums } from '../protobufs';

/**
 * The Meshtastic ports we read and write, as plain numbers. A packet's port is a number on the
 * wire and may be one the firmware's enum lacks (our private HUNTCLUB_PORT), so ports compare
 * as numbers, never as the enum.
 */
export const PORT: Readonly<
  Record<
    'text' | 'position' | 'nodeInfo' | 'routing' | 'admin' | 'telemetry' | 'traceroute',
    number
  >
> = {
  text: Portnums.PortNum.TEXT_MESSAGE_APP,
  position: Portnums.PortNum.POSITION_APP,
  nodeInfo: Portnums.PortNum.NODEINFO_APP,
  routing: Portnums.PortNum.ROUTING_APP,
  admin: Portnums.PortNum.ADMIN_APP,
  telemetry: Portnums.PortNum.TELEMETRY_APP,
  traceroute: Portnums.PortNum.TRACEROUTE_APP,
};
