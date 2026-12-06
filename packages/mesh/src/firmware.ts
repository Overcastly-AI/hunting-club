/**
 * Limits stock Meshtastic firmware applies to what the phone sends, so the
 * client can respect them instead of having packets dropped.
 */

/**
 * Firmware drops a text message (TEXT_MESSAGE_APP) from the phone if it comes
 * within this long of the last one it accepted on the same connection. It
 * still answers with a QueueStatus (res 0) and then a Routing
 * RATE_LIMIT_EXCEEDED error (PhoneAPI::handleToRadioPacket, TWO_SECONDS_MS;
 * firmware 2.5 to 2.7 at least).
 */
export const FIRMWARE_TEXT_RATE_LIMIT_MS = 2_000;

/**
 * Stock firmware reboots this long after a settings change that needs one (AdminModule::reboot
 * with DEFAULT_REBOOT_SECONDS, src/configuration.h): after commit_edit_settings, after a changed
 * set_owner outside an edit transaction, and after most set_config writes outside one. Settings
 * written in that window but before a commit are lost with the reboot.
 */
export const FIRMWARE_REBOOT_DELAY_MS = 7_000;

/**
 * NodeInfo broadcast interval: stock firmware raises anything under `min` to `min`, and uses
 * `default` for 0 (src/mesh/Default.h).
 */
export const FIRMWARE_NODE_INFO_BROADCAST_SECS = { min: 60 * 60, default: 3 * 60 * 60 } as const;

/** Highest hop limit firmware accepts (HOP_MAX); a packet above it is cut to 3. */
export const FIRMWARE_MAX_HOP_LIMIT = 7;
