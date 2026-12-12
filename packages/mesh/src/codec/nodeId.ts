// Its own module, free of the protobuf codec: the web admin's Members page shows radio ids
// (`@huntclub/mesh/node-id`) without loading the codec.

/** Meshtastic user id for a node number, e.g. 0x1a2b3c4d → "!1a2b3c4d". */
export const nodeId = (num: number): string => `!${(num >>> 0).toString(16).padStart(8, '0')}`;
