# Properties, zones and location privacy (2026-12-08)

Owner requests of 2026-12-08, with the coordinator's decisions. The spec text is in docs/SPEC.md
("Properties, zones and location privacy", "Mesh protocol", "Cloud data", "Local data model",
"Build plan" milestones 15 to 17). This file holds the reasoning, the evidence, the migration and
the open questions. Nothing here is built yet.

## The requests

1. **Multiple properties per club.** Each with an id, club id, name, boundary, acreage and its own
   offline map pack. Replaces `clubs.boundary`. Migration: the existing boundary becomes the first
   property, named after the club. The club map shows all; Fit fits all or the selected one.
2. **Zones subdivide a property.** The existing areas become zones that belong to a property, named.
   Inside the property, no overlaps, gaps allowed.
3. **Location privacy**, the owner's exact rule: the club admin sets the policy.
   - *Exact location:* everyone checked in shares their exact location; no hunter can choose zone only.
   - *Zone only:* hunters share their zone by default; any hunter may show their exact location
     instead (exact is always allowed; it is the most a hunter shares). The phone works out the
     zone from GPS and sends only property and zone; others see "Zone 3 · occupied (name)" shading,
     no dot; outside every zone, "On the property" or "Off the property".
   - Not checked in: nothing shared (unchanged).
   - Coordinator decision (safety): Ask for a Hand always shares the asker's exact location with
     their party or club while it is open, whatever the policy; the asker is told before sending.
4. **Build plan:** properties, zones, privacy, in that order, each with tests.

## How it works today (2026-12-08, origin/main 578dc35)

- `ClubSchema` (`packages/shared/src/club/club.ts`) has `boundary: polygonSchema.optional()` and
  `acreage`; client input goes through `propertyLineSchema` (`propertyLine.ts`:
  `propertyLineProblem` = `shapeProblem` + too small + too big for a map pack).
- Areas: `AreaSchema` = place identity (id, club id, mesh id) + name, notes, active, `boundary`
  checked only by `areaShapeSchema` (corners, no crossing). **No rule ties an area to the property
  line or forbids overlaps today**, and there is no point-in-polygon helper anywhere in the repo.
- Stands carry an optional stored `areaId`.
- DynamoDB: club partition `CLUB#<id>` with `AREA#`, `STAND#`, `MAPPACK#` collections, mesh-id
  counters `MESHID#AREA` / `MESHID#STAND` and claims (`packages/club-data/src/items.ts`). One map
  pack build at a time per club; a pack's bounds come from the club's boundary.
- Mesh (`packages/mesh/src/codec/appPort.ts`): CheckIn, HelpRequest, HarvestShare and OverdueAlert
  share the placement fields `mode` (4), `standId` (5), `areaId` (6), `pin` (7/8, sfixed32 at
  1e-7°). The app (`app/src/checkin/placement.ts`) adds the pin to **every** mode when it has a
  fix, not only to a spot. Unknown fields are skipped by the decoder; an unknown message type makes
  `tryDecodeAppMessage` return undefined (an old phone ignores it).
- Positions: check-in sets the hunt channel's `position_precision` to 32 and check-out to 0 on every
  channel (`packages/mesh/src/provisioning.ts` `desiredChannels`, lines 241 to 251; a lone
  `set_channel`, no reboot). `LocationShare` (`packages/core/src/locationShare.ts`) also sends the
  phone's own fix as a stock POSITION_APP when the radio has no fresh GPS fix.
- Ask for a Hand (`packages/core/src/help.ts`) already puts the asker's current GPS pin in the
  HelpRequest, falling back to the check-in's pin.
- On the move shows "On the move in <area>" only from the area id picked at check-in
  (`app/src/map/place.ts`), not from where the hunter actually is.

## Decisions and reasoning

### Properties

- A **new entity**, not a MultiPolygon on the club: each property needs its own name, acreage,
  map pack and mesh id (for "On North Farm" over the mesh), and zones need something to belong to.
- **Stored as items in the one shared table** (CLAUDE.md): `PROPERTY#<id>` in the club partition,
  mesh-id counter `MESHID#PROPERTY` and claims, same counted/derived rule (`meshIds.ts`).
  `PlaceKind` gains `'property'`. No per-club infrastructure.
- **Properties never overlap** each other, so a point is on at most one property and `placeAt` is
  unambiguous. Separate pieces of ground can be any distance apart; each must pass the existing
  map-pack size rule on its own (that is what makes "own map pack" possible for a club whose ground
  is spread over two counties: today one boundary has to fit one pack).
- **Acreage:** stored per property, defaulted from `shapeAcres(boundary)`; the admin may type the
  deeded figure (drawn lines are approximate). The club's acreage becomes the sum (derived, so it
  is never stored twice).
- **Map packs:** `propertyId` on `map_packs`; bounds are that property's. The per-club build lock
  stays (one build at a time per club; costs stay pay-per-use).
- **Fit:** `propertyBounds` (`app/src/map/clubGround.ts`) and the web's Fit property take a list of
  properties: all of them, or the selected one. Reset the map's fallback is "the club's ground"
  (all properties).

### Zones

- **Evolve areas, don't add a parallel entity** (DRY): same items, same mesh ids, plus
  `propertyId`. Code and UI say Zone; storage keeps its names where renaming would rewrite data
  for nothing: the `AREA#` sort-key prefix, the `MESHID#AREA` counter and claims, and the wire
  field number 6 (`areaId`, renamed `zoneId` in the field table). The API path becomes `/zones`;
  `/areas` is served by the same handler while app versions that call it are in use.
- **Rule** (one source, `packages/shared`, beside `propertyLine.ts` and reusing its segment
  helpers rather than copying them):
  - `zoneProblem(zone, property, otherZonesOfProperty): ZoneProblem | null`, where
    `ZoneProblem = ShapeProblem | 'outsideProperty' | 'overlapsZone'`, words in `ZONE_PROBLEMS`.
  - `outsideProperty`: a corner outside the property line (on the line counts inside), or a zone
    side properly crossing the line.
  - `overlapsZone` against each other active zone of the same property: a side of one properly
    crossing a side of the other, a corner of one strictly inside the other, or the same ring.
    Touching sides and shared corners are allowed (neighbouring zones), and so are gaps. This needs
    a "proper crossing" mode of the existing `segmentsTouch` (which today also counts touching);
    extend it with a flag, don't copy it.
  - Coordinates compared at 1e-7° (the mesh's own resolution), so a shape the API accepted never
    looks different on a phone.
  - `propertyProblem(property, otherProperties, itsZones)` = `propertyLineProblem` +
    `overlapsProperty` + `leavesZoneOutside` (refuse, naming the zone; never clip a zone silently).
  - `placeAt(point, properties, zones) → { propertyId?, zoneId? }`: ray casting, a point on a line
    counts as inside, and on a side shared by two zones the lower mesh id wins so every phone
    computes the same zone.
  - The club API needs the siblings, so the check runs in the zone and property handlers (inside
    the write's transaction condition on the club's place version), not as a context-free zod
    refinement; the zod schemas keep the shape rule as today.
  - Editors snap a corner within `ZONE_SNAP_METRES` (3 m) onto a neighbour's side or the property
    line, so neighbours meet without slivers. Without it, hand-drawn neighbours would either overlap
    by a metre (refused) or leave hair-thin gaps.
- **Stands:** their zone becomes derived (`placeAt` of the stand's point) instead of a stored
  `areaId`, so it can never disagree with the map. The stored `areaId` is ignored after migration.

### Location privacy

- **Policy on the club** (`locationPolicy: 'exact' | 'zone'`, `LOCATION_POLICIES` in
  `packages/shared/src/enums.ts`, with its wire codes beside `CHECK_IN_MODE_KEYS` in
  `packages/mesh/src/domain.ts`). Default `exact`, which is today's behaviour, so nothing changes
  for a club until its admin chooses.
- **How a phone learns the policy, offline-first:** cloud sync (cached with the club), the Club QR
  deep link (a member who joins offline gets it), and the StandListVersion broadcast, which gains a
  `policy` field. Without the mesh field, a phone that hadn't synced would over-share after a switch
  to Zone only.
- **Narrow at once, widen at the next check-in.** Exact → Zone only applies the moment a phone
  learns of it. Zone only → Exact would expose hunters who checked in on a promise of zone only, so
  it starts at their next check-in, and the phone says so.
- **Show my exact location** (under Zone only): a per-phone, per-club switch, default off. It is a
  member setting, not a radio setting, so it lives in Settings → Location sharing, not Advanced;
  the radio precision behind it stays hidden. Changing it while checked in sends a CheckIn with the
  new `share`, and switches precision.
- **Where the zone comes from:** the freshest local fix: the phone's GPS (when-in-use permission,
  already asked) or its own radio's GPS read over Bluetooth (the radio still has a fix with
  precision 0; only its broadcasts stop). The radio's fix is what keeps zone-only working with the
  phone asleep in a pocket, without asking for background ("Always") location on iOS or
  `ACCESS_BACKGROUND_LOCATION` on Android. To verify on a real radio in Milestone 17 that firmware
  still reports its own position to the connected phone with every channel at precision 0 (open
  question 6 if not).
- **Ask for a Hand override:** the asker's HelpRequest already carries their pin. Under Zone only
  the phone also sets the hunt channel's precision to 32 while the request is open (one lone
  `set_channel`, no reboot, the same switch check-in uses), so helpers can follow a hunter who is
  moving; it goes back to 0 at HelpEnded or check-out. Receivers draw the asker's dot while the
  request is open. The notice before sending: "Your exact location goes to your club until you say
  you're OK." (party: "your party"). Gold, a hand, plain words, nothing like a 911 call. Helpers who
  answer "I'm coming" keep their own sharing (not overridden).
- **Other places a point could leak under Zone only, and what happens:**

| Path | Under Zone only |
|---|---|
| Radio's own position broadcasts | Off: precision 0 on every channel (below) |
| Phone's POSITION_APP (`LocationShare`) | Not sent: `sharingLocation` is exact-only |
| CheckIn `pin` (every mode today) and `standId` | Never sent; `propertyId` + `zoneId` instead |
| HelpRequest `pin` | Sent: the safety override, with the notice |
| OverdueAlert placement | The last zone only (no one has the point) |
| HarvestShare `pin` | Zone by default; "Add exact spot" is the hunter's explicit choice |
| SharedShape "Pin where I am" in a DM | Allowed: an explicit, one-person share |
| NodeInfo / telemetry | Carry no position |
| A stock client's position request | Firmware sends no position on a channel whose precision is 0 (below) |
| MQTT map report | Not ours to enable; MQTT stays off on a hunt radio. Has its own `position_precision` (ModuleConfig.MapReportSettings field 2) if ever turned on |
| Relays replaying old positions | Receivers drop the hunter's dot on `share = zone` and ignore their stock positions while zone-only |
| An old app version on the hunter's phone | It doesn't know the policy and would share exact: open question 5 |

## Stopping position leaks with stock Meshtastic: the setting and the evidence

**Setting:** `ChannelSettings.module_settings.position_precision = 0` on every channel while a
hunter shares zone only (exactly the checked-out state), set by the app's radio profile; 32 on the
hunt channel only with Show my exact location or an open Ask for a Hand. GPS mode, broadcast
interval and smart position are left as they are.

Evidence in the repo:

- `@meshtastic/protobufs` 2.8.0, `node_modules/@meshtastic/protobufs/dist/mod.d.ts`:
  - lines 115 to 126: `meshtastic.ModuleSettings`, "This message is specifically for modules to
    store per-channel configuration data", field `uint32 position_precision = 1`, "Bits of precision
    for the location sent in position packets". It is per channel
    (`ChannelSettings.module_settings`, field 7, line 104).
  - lines 10846 to 10852: `Position.precision_bits = 23`, "Indicates the bits of precision set by
    the sending node", so a receiver can see what a sender chose.
  - lines 1221 to 1320: `Config.PositionConfig` (`position_broadcast_secs` 1, smart broadcast 2,
    `fixed_position` 3, smart distance 10 and interval 11, `gps_mode` 13 with DISABLED 0, ENABLED 1,
    NOT_PRESENT 2 at lines 1433 to 1449). These are radio-wide config writes.
- `packages/mesh/src/provisioning.ts` lines 14 to 23: a precision change alone is a lone
  `set_channel` that firmware saves without a reboot (`AdminModule::handleSetChannel`); firmware
  sends its position on the first channel with non-zero precision and none when every channel has
  0 (`PositionModule::sendOurPosition`). Lines 241 to 251 already write 0 on every channel except
  the hunt channel, and never non-zero on a channel without a real key.
- `docs/research/meshtastic.md` item 5 (line 19) and lines 441 to 446: since firmware 2.7 a channel
  with no precision set means "don't send"; positions go out on the first channel with non-zero
  precision. Line 567 lists precision 0 versus `gps_mode` / `position_broadcast_secs` as the two
  ways to stop sharing, at the same write cost.

Why precision 0 and not the alternatives:

- **A coarse precision (1 to 31 bits)** still sends a point, only blurred to a grid square that
  has nothing to do with the club's zones; with the owner's rule (zone, no dot) it would be a
  second, different leak. Never used.
- **`gps_mode = DISABLED` or a huge `position_broadcast_secs`** are `set_config` writes: firmware
  reboots the radio on commit, and the Ask for a Hand override would then need a reboot at the worst
  moment. With GPS disabled the radio also has no fix to give the phone for the zone. Precision is
  per channel and switches without a reboot.
- **Fixed position** makes the radio broadcast a stored point: the opposite of what we want. The
  profile keeps it off.

Firmware behaviour to confirm on a simulated node (`meshtasticd --sim`, Milestone 17 test) and a
real radio: no POSITION_APP leaves a zone-only radio on its own schedule, on smart position, or in
reply to a stock client's position request (firmware's reply path checks the channel's precision
and skips a position at 0).

## Zone-only mesh messages

All forward compatible (the body is protobuf wire format; old phones skip new fields), so
`APP_PROTOCOL_VERSION` stays 1. The field table in `appPort.ts` stays the one source.

| Field | No. | Kind | Used by |
|---|---|---|---|
| `zoneId` (was `areaId`) | 6 | varint | CheckIn, ZonePresence, HelpRequest, HarvestShare, OverdueAlert |
| `propertyId` | 20 | varint | CheckIn, ZonePresence, HelpRequest, HarvestShare, OverdueAlert (in the placement fields) |
| `share` | 21 | enum (1 exact, 2 zone) | CheckIn |
| `policy` | 22 | enum (1 exact, 2 zone) | StandListVersion |

**ZonePresence** (type 11): id, sender, time, `propertyId`, `zoneId`; both absent = off the
property. Worst case: 2 (version, type) + 5 (id) + 5 (sender) + 6 (time) + 7 (`propertyId`, a 2-byte
tag and a 5-byte derived id) + 6 (`zoneId`) = 31 bytes: budget "under 32". No ack and no Receipt (like
a position); latest by `time` wins; de-duplicated on (sender, id) as every app message.

**When it is sent:** only while checked in and sharing zone only. On a change of `placeAt` result
that holds for `ZONE_DWELL` (30 s or two fixes, whichever is later), so a hunter walking along a
zone line doesn't flap; and every `ZONE_KEEPALIVE` (10 min). Airtime: one 31-byte packet per zone
change and six an hour at rest, against a stock position every 2 to 5 min under Exact: Zone only
uses less airtime than today.

**CheckIn under Zone only:** mode, `propertyId`, `zoneId`, `share = zone`, `until`; never `pin` or
`standId`. With counted (small) mesh ids that is about 36 bytes, inside the 40-byte budget; with
two derived ids and `until` it reaches 48, over the soft budget and far under the 200-byte cap
(budgets are design targets: `isWithinBudget`, not the encoder).

**Receivers:** a CheckIn with `share = zone` deletes the stored position of that hunter, and while
their open check-in is zone-only their stock positions are not drawn (unless their HelpRequest is
open). An old app version that receives a zone-only CheckIn reads the mode and the zone (field 6)
and shows the hunter at that zone, with no dot, since no position arrives.

**Freshness:** zone shading is solid under 12 min (one keep-alive plus slack), dashed to 30 min,
faded after, from constants beside the position thresholds in `packages/shared/src/freshness.ts`.

## Migration

Lazy and idempotent, in the club API (no operator script, nothing always on):

1. **Properties (Milestone 15).** On the first read or write of a club that has `boundary` and no
   property, the API writes, in one DynamoDB transaction conditioned on the club item still having
   `boundary`: a property named after the club with that boundary and the club's acreage (or
   `shapeAcres` when it had none), a counted mesh id, and the club item without `boundary` and
   `acreage`. Concurrent first reads: one transaction wins, the others re-read. A club without a
   boundary simply has no property until the admin draws one. Existing map packs get the new
   property's id (their bounds came from that boundary).
2. **Zones (Milestone 16).** In the same way, every area without a `propertyId` gets the property it
   lies in (`placeAt` of its corners), which at migration is the club's only property. An area that
   breaks the new rule (outside the line, or overlapping another) is **kept and flagged**, never
   deleted or clipped: the admin's zone list shows "Fix this zone" with the rule's words, and any
   edit must pass the rule. A club with areas and no property keeps them as zones with no property
   ("Not on a property yet") until a property is drawn around them. Where flagged zones overlap,
   `placeAt`'s tie rule (lower mesh id wins) decides, so every phone still agrees.
3. **Old app versions.** For app versions that read `club.boundary`, the club response carries the
   first property's boundary as `boundary`, computed on read (never stored twice), until the
   minimum supported app version includes Milestone 15.
4. **Phone (SQLite).** One migration: a `properties` table; `areas` gains `property_id` and is
   renamed `zones`; check-ins gain `property_id` and `share`; a `zone_presence` last-known table.

## Open questions for the owner

1. **Default policy for new clubs:** Exact location (today's behaviour; proposed) or Zone only?
2. **Stands under Zone only:** proposed, a zone-only hunter at a stand shows only the zone as
   occupied, so the stand list doesn't mark that stand occupied (the stand's spot is known to
   everyone, so naming it would give the exact location). The cost: a member could walk to a stand
   someone is in, guided only by the zone shading. Alternative: show the stand as "Occupied" with no
   name.
3. **Overdue under Zone only:** proposed, the overdue alert shows the hunter's last zone only, and
   their exact location is shared only if they Ask for a Hand. Alternative: an overdue hunter's
   phone switches to exact automatically after sunset plus grace.
4. **Properties per club:** a cap (proposed 20, each with its own map pack and build), or tied to
   the plan?
5. **Old app versions:** a phone without Milestone 17 doesn't know the policy and would keep sharing
   exact under Zone only. Offer Zone only only once every member's app is new enough (the API knows
   versions at sync), or require a minimum version for club sign-in?
6. **If firmware does not report the radio's own GPS fix to the phone at precision 0**, zone-only
   with the phone asleep needs background location on both platforms (a new permission prompt and
   App Store review justification). Acceptable, or should the zone come from the phone only while
   the app is open, with the last zone kept meanwhile?
7. **Club parties under Zone only:** a party inside a zone-only club follows the club's policy
   (proposed). Stock firmware sends positions on the first channel with non-zero precision, so
   "exact to my party, zone to the club" is possible later (precision 32 on the party channel only)
   if hunting partners want to see each other.
