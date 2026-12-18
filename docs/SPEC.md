# Hunt Club Mesh: Build Spec

2026-11-26 · Jake

> Originally exported from the [Build Spec doc](https://claude.ai/artifact/B6A6qTjctza5HrnVLiU2Be) on 2026-11-26, then revised in the repo. This file is now the source of truth. Mockups: [design canvas](https://claude.ai/artifact/2jjFAGqLWADJBm8UAALbpW).

## Overview

Build a phone app that pairs over Bluetooth with low-cost Meshtastic LoRa radios. It gives hunters a live map, texting and check-in with no cell service. Individual hunters and small parties use it free. Hunting clubs pay a subscription for shared club setup and admin tools, replacing paper sign-in sheets and old printed maps.

**Visual reference:** [design canvas](https://claude.ai/artifact/2jjFAGqLWADJBm8UAALbpW). **Design D (Live Map)** is the approved direction. Designs A–C show screen content only, not the visual style.

**Who uses it**

- **Hunters**, often 50–75 years old, often in gloves, in cold weather, at dawn and dusk. Most use only the free version.
- **Club admins**, who buy the club subscription and set up the club's properties, zones, stands, members and location policy.
- **The clubhouse board**, a wall tablet that replaces the paper sign-in sheet (club only).

**Product rules**

1. Works with zero cell service. Cloud features are extras, never required in the field.
2. **Everything that travels over the Meshtastic mesh is free, forever.** Paid features are the cloud and club-admin layer only.
3. **Free users cost us close to nothing.** Free users have no account and never call our backend (the club API and its Lambdas). Their basemaps come straight from public servers (USGS imagery and the other public map services in "Basemap data"); the contours and public land come from our tile host (owner decision D4, see docs/STATUS.md). The tile host is static CloudFront hosting of map tiles only (it also mirrors the public tiles for the web): no account, no sign-in, no club API and no Lambda.
4. **Safety is never behind a paywall.** If a club's subscription lapses, Ask for a Hand, overdue alerts and the mesh keep working; only the club's shared setup and admin tools freeze.
5. If you can scan a QR code, you can use it. No channels, keys or radio settings in the normal UI.
6. Large text, large buttons and a word label on every control.
7. Location is shared only while you're checked in (at a stand, at a spot or on the move), and only as precisely as the club's location policy allows (see "Location privacy"). Ask for a Hand always shares your exact location while it is open.
11. Stands are optional. Many hunters walk the woods; every feature must work for a hunter who never sits in a stand.
12. **Runs on both iOS and Android, with equal features.** Every milestone is tested on both platforms (simulator/emulator at minimum; real phones for Bluetooth). No platform-only features.
8. "Ask for a Hand" pings your party or club. Nothing in the app may look like it calls 911.
9. No legal shooting hours. Show sunrise and sunset only, since rules vary by state.
10. Compatible with stock Meshtastic radios and firmware.

## Free vs Club

| Feature | Free (any hunter, no account) | Club (paid) |
|---|---|---|
| Pair a radio, mesh status | Yes | Yes |
| Live map with free USGS topo and aerial (downloaded on device) | Yes | Yes |
| Wind, sunrise and sunset, scent cone | Yes | Yes |
| Hunting party by QR code: map, chat, quick replies, direct messages | Yes, **max 3 people** | Yes; whole-club chat plus parties |
| Check in (see Ways to hunt) | At a spot or On the move; your party sees it | Also at a club stand or in a zone; open/occupied stands |
| Ask for a Hand | To your party | To the whole club |
| Overdue alert (sunset + grace time) | To your party | To the whole club and the board |
| Club properties (one or more, each with its line and acreage), shared stands and zones | No | Yes |
| Roster, roles, invites, guest passes, reset club key | No | Yes |
| Clubhouse board | No | Yes |
| High-res offline map pack for each property | No | Yes |
| Club location policy: Exact location or Zone only | No (a party always shares exact location) | Yes; set by the club admin |
| Log a harvest (private by default, optional share) | Yes; share with your party | Yes; share with the club |
| Harvest reports and season summaries | No | Yes |
| Zones (named parts of a property such as "North 40" or "Creek Bottom"; once called club areas) | No | Yes |
| Safety warnings near occupied stands and hunters on the move | No | Later |

**MVP:** the full free version, plus club setup, stands and zones, check-in, the clubhouse board and Stripe checkout. Harvest reports and safety warnings come after the field test.

**Party limit:** the 3-person cap is enforced by the app (party QR codes stop being shown and the app refuses to join a full party). It is a soft limit: someone with a stock Meshtastic client and the key could still listen on the channel. That's acceptable. A member whose radio has not been heard for 9 h (three NodeInfo periods, `PARTY_MEMBER_GONE_MS` in `packages/core/src/party.ts`) has gone: every phone leaves them out of the cap, the party's size and "Delivered to N of M", and they come back if heard again while there is room. **Remove from party** takes a gone member off the list; it is offered only for gone members, so every phone keeps the same cap. Leave party always leaves on the phone; if the radio is away or refuses the change, the left party is kept as a pending leave and the radio moves off its channels at the next connect.

**Out of scope for v1:** legal shooting hours, 911 or SOS calling over the mesh, trail-camera integration, marketplaces or social feeds, and custom radio firmware (stock Meshtastic firmware only).

## Ways to hunt

Check-in describes where you are hunting, not just which stand you're in. Every mode gets the same map, chat, Ask for a Hand and overdue alert.

| Mode | For | What others see | Positions |
|---|---|---|---|
| **At a stand** (club) | Tree stands, ladders, ground blinds on the club's stand list | Stand name; stand shows as occupied | Every 5 min, plus smart position on movement |
| **At a spot** | Sitting anywhere: a log, a field edge, a portable stand | "My spot" or a name you give it, pinned where you are | Every 5 min, plus smart position on movement |
| **On the move** | Still-hunting, stalking, walking the woods, drives | "On the move" on your live position; the zone name if you're inside one | Every 2 min while moving, smart position |
| **In a zone** (club) | Hunting a named zone without a fixed spot (was "In an area") | Zone name; zone shows how many hunters are in it | As On the move |

- A hunter can switch modes without checking out (for example, from a stand to On the move to track a deer).
- Zones are optional polygons the admin draws inside a property; stands can sit inside zones.
- "What others see" is for a club whose location policy is **Exact location** (and for every free party). Under **Zone only** others see the zone or "On the property" instead of the position, the stand or the spot, in every mode (see "Location privacy").

## System architecture

Everything that matters in the field travels over the LoRa mesh, with no server involved. The cloud only handles clubs: setup, membership, billing and map packs. It runs only when a club phone or the board has internet. **No always-on compute:** every cloud piece is pay-per-use or a free tier.

```text
 Hunter phone ──BLE── Personal radio ═LoRa═╗
 Hunter phone ──BLE── Personal radio ═LoRa═╬═ Solar repeater (ROUTER, optional)
 Clubhouse board ─USB/BLE─ Board radio ═LoRa═╝
        ┆ club users only, only when online
        ├┄ AWS DynamoDB (on-demand, always-free tier) + Cognito (sign-in)
        └┄ AWS
            ├─ S3 + CloudFront: web admin + checkout page, club map packs, DB backups,
            │    tile host (map tiles only, read by free users too: D4)
            ├─ Lambda (function URLs, no API Gateway): Stripe webhook, club
            │    provisioning, signed entitlements, map-pack builds, backups
            └─ EventBridge Scheduler: daily jobs (subscription expiry, keep-alive, backup)

 Free users ┄┄ USGS and other public tile servers, and our CloudFront tile host
              (map tiles only: no account, no club API, no Lambda)
```

**Components**

- **Hunter phone app** (iOS and Android). Talks to its paired radio over Bluetooth LE, stores everything locally first, and renders offline maps.
- **Personal radio.** Any Meshtastic-compatible LoRa device **with GPS**. Positions come from the radio's GPS, so the phone doesn't need to stay awake in a pocket. Recommended test hardware: a RAK WisBlock or Heltec board with GPS.
- **Solar repeater.** A Meshtastic node set to the ROUTER role, placed on high ground to cover the property.
- **Clubhouse board.** A wall tablet running the app in Board mode, connected to its own radio over Bluetooth.
- **DynamoDB + Cognito (AWS).** Club data (clubs, properties, zones, members, stands, invites, subscriptions, club radio keys, shared harvests) in one on-demand DynamoDB table; sign-in with a Cognito user pool (email one-time code). All access goes through our Lambda API, which enforces club permissions. Never required in the field.
- **AWS.** Static web admin page, Stripe webhook and other Lambda functions, map-pack hosting, scheduled jobs. Defined as code with AWS CDK (TypeScript). An AWS budget alarm at $5/month.

**Cost targets** (verify current free-tier limits before relying on them)

| Item | Expected cost at launch |
|---|---|
| Free users | ~$0 (no account, no club API or Lambda calls; basemaps from USGS and other public servers; contours and public land from our CloudFront tile host, pay-per-use cents) |
| DynamoDB + Cognito | $0 (always-free: 25 GB DynamoDB; Cognito free to 10,000 monthly users) |
| Lambda, CloudFront, EventBridge | $0 within always-free tiers |
| S3 | Cents per month |
| Route 53 hosted zone + domain | ~$0.50/month + domain |
| Stripe | Per-sale fees only |
| Apple Developer / Google Play | $99/year / ~$25 one-time |

**Suggested stack** (confirm current package names and versions before installing)

| Layer | Choice | Why |
|---|---|---|
| App | React Native with Expo (dev build), TypeScript | One codebase for iOS and Android |
| Mobile builds | EAS Build (free tier) for iOS and Android; local Android builds in CI | iOS builds need macOS; EAS avoids paying for a Mac. No AWS Mac instances (24-hour minimum billing) |
| Bluetooth | react-native-ble-manager 13.x (New Architecture TurboModule, Expo plugin) | ble-plx is legacy-bridge only and its rewrite has stalled; ble-plx stays the fallback. See `docs/research/meshtastic.md` |
| Mesh protocol | `@meshtastic/protobufs` 2.8.x + `@bufbuild/protobuf`, with our own thin client in `packages/mesh` | `@meshtastic/core` and its transports were removed upstream; the BLE protocol is ~300 lines we can unit-test |
| Android background link | Small in-repo Expo module for a `connectedDevice` foreground service | No library provides it; avoids another dependency |
| Phone settings checks | Small in-repo Expo module (`app/modules/phone-settings`): iOS Bluetooth and location permission read without asking, iOS one-time precise location; Android battery optimisation and the Location switch | No library reads these; avoids another dependency |
| Maps | MapLibre React Native with offline packs (app); `maplibre-gl` 6.19.0 (web admin, approved 2026-12-06) | Free, open source, works fully offline. One style catalog (`packages/shared/src/map/mapStyle.ts`: Hunt Hybrid by default, Hunt Topo, Night Scout in the dark theme, red light's reds) drives both |
| Basemap data | USGS imagery (free); PAD-US 4.1 public land (USGS, public domain) as our own pre-built PMTiles on the tile host; AWS Terrain Tiles (Tilezen Terrarium) for the hillshade; OpenFreeMap vectors and glyphs (OpenStreetMap, ODbL); per-club PMTiles pack (Club). Contours: pre-built PMTiles, proposed in docs/research/contours-pipeline-2026-12-06.md | Free and keyless; the US data is public domain, OpenStreetMap credited as ODbL asks |
| Local data | SQLite (expo-sqlite) | Offline-first storage and queueing |
| Database + auth | DynamoDB on-demand (single-table) + Cognito user pool | $0, no pausing, no project limits, all in AWS; permissions enforced in the Lambda API |
| Cloud functions + hosting | AWS Lambda, S3, CloudFront, EventBridge via CDK | Pay-per-use, nothing always running |
| Payments | Stripe Checkout + webhooks on the web admin page | No app store cut; per-sale fees only |
| Sun and wind | Sunrise and sunset computed on device; wind from forecast when online, cached | Works offline after the morning sync |
| Icons | Lucide: `lucide-react` (web admin) and `lucide-react-native` (app, drawn through react-native-svg), exact pinned versions | Approved in docs/UI_REDESIGN.md (coordinator decisions); one icon set on both, stand-type icons shared through `STAND_TYPE_ICON_NAMES` in `@huntclub/shared` |
| Web UI kit | shadcn/ui ("new-york", CSS variables) in `packages/ui`, one copy for the web admin and the site; the app hand-ports the same names and sizes | Owner-ordered redesign (docs/design/redesign-spec.md); components are source in the repo, not a dependency |
| Web styling | `tailwindcss` 4.3.5 and `@tailwindcss/vite` 4.3.5; `tw-animate-css` 1.4.0 (enter and exit animations) | Owner-ordered (shadcn on Tailwind v4); compiled to static CSS files at build time, so the CSP needs no inline styles |
| Web UI primitives | `radix-ui` 1.8.1 (replaces `@radix-ui/react-tabs`, `-toast` and `-tooltip`) | Owner-ordered; each runtime primitive is checked in Chromium under the real CSP (`packages/ui` CSP check); Dialog, AlertDialog, Sheet and Select are not Radix, because their Radix versions inject `<style>` elements the CSP blocks |
| Class helpers | `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.3 | Owner-ordered; shadcn's variant and `cn()` helpers |
| Tables | `@tanstack/react-table` 9.3.1 | Owner-ordered; shadcn DataTable (sorting, filtering) |
| Crash reports | `@sentry/react-native` ~8.28.1 (Expo SDK 58's pin), through its Expo config plugin | Owner-approved 2026-12-05 after the TestFlight 0.1.0 (4) abort: names the native module behind an NSException. Crash reports only (no tracing, replay, sessions or PII), scrubbed in `app/src/crash/scrub.ts`, off without a DSN and behind Settings → About → Send crash reports. Free tier. Setup in docs/IOS_BUILD.md |
| Cognito admin calls | `@aws-sdk/client-cognito-identity-provider` | Accepted 2026-12-12 (#399): the club API Lambda calls AdminDeleteUser when a user deletes their account |
| Clipboard (app) | `expo-clipboard` | Accepted 2026-12-12 (#408): copy-address fallback for Send feedback when no mail app is set up |
| Haptics (app) | `expo-haptics` ~58.0.8 (Expo SDK 58's pin) | Product-approved 2026-12-17 (via the UI Director): a success when the radio links and on Check In's slide, a light tap when Ask for a Hand goes out; called only through `app/src/feedback/haptics.ts`, which does nothing where haptics are missing or fail and uses each phone's own haptics engine, so the phone's haptics setting is respected (iOS and Android alike) |

## Clubs and subscriptions

**A club is items in one shared DynamoDB table, never new infrastructure.** Every club item is keyed by club ID, and the Lambda API checks the caller's Cognito identity and club role on every request. No table or stack per club.

**Setting up a club**

1. The admin opens the web admin page (S3 + CloudFront), signs in with Cognito (email one-time code) and pays through **Stripe Checkout**. The free trial is once per club and once per account that created it, taken when its Checkout starts; one account creates at most 3 clubs (`CLUBS_PER_USER_MAX`).
2. Stripe calls a **webhook Lambda**. It verifies the Stripe signature and creates or updates the club and subscription items (status and paid-through date). Webhooks are idempotent on the Stripe event ID.
3. The admin signs in to the app with the same account. The app creates the club's radio channel key, stores it through the API, and generates the Club QR code. The admin draws the club's first property (its line), then any more properties, zones and stands, and picks the location policy.
4. Members scan the Club QR code. That joins the mesh immediately, even offline. When online, the invite token in the QR code adds them to the club's members (an atomic DynamoDB transaction that also enforces expiry, use count and the plan's member limit, and refuses someone an admin removed after the invite was made). Members sign in once to join a club.
5. **Club features work offline.** A Lambda signs an entitlement token (club ID, plan, expires at paid-through date + grace period). Phones and the board cache it and check the signature locally.

**When a subscription lapses:** status goes to `past_due`, then `canceled`. Club features freeze when the cached entitlement expires: no property, zone or stand edits, no new invites, no board, no new map packs. The mesh, chat, Ask for a Hand and overdue alerts keep working. Club data is kept for [N] days so a club can renew without losing setup.

**Club radio keys** are stored in DynamoDB, returned by the API only to that club's admins. They let admins reset the key and add other admins. This is deliberately low-security: the key only protects radio traffic, and an attacker would also need to be within radio range of the property.

**Cloud data (logical entities; stored single-table in DynamoDB)**

| Table | Key fields | Notes |
|---|---|---|
| clubs | id, name, region, overdue grace minutes, location policy (`exact` or `zone`, default `exact`), time zone (optional IANA name, checked with Intl; set from the creating admin's device, admins change it in Club settings), created by | Harvest days, seasons, weekly counts and the CSV on the web are in the club's time zone (a club without one: the reader's own). The club's acreage is the sum of its properties' (derived, never stored). `boundary` and `acreage` are gone: read once by the properties migration |
| properties | id, mesh id, club id, name, boundary (GeoJSON), acreage, active, updated at | One or more per club; replaces `clubs.boundary`. Acreage defaults to the drawn line's (`shapeAcres`); the admin may type the deeded figure. Each has its own map pack. Mesh id as stands |
| club_secrets | club id, channel key, key version | Admins only |
| club_members | club id, user id, display name, initials, role (admin, member, guest), node ID, expires at | Guests expire |
| subscriptions | club id, Stripe customer ID, Stripe subscription ID, plan, status, paid through, source (`stripe`, or `comp` for an operator's complimentary pilot plan) | Written only by the webhook Lambda, and for a pilot plan the comp-plans Lambda |
| invites | id, club id, token, created by, expires at, uses | Enforces member limit |
| stands | id, mesh id, club id, name, type, lat, lon, notes, active, updated at | mesh id = integer used on the radio. Its property and zone are derived from lat/lon (`placeAt`), never stored |
| zones | id, mesh id, club id, property id, name, boundary (GeoJSON), notes, active, updated at | Were `areas`: same items and mesh ids, plus the property they divide. Inside the property, never overlapping (see "Properties, zones and location privacy") |
| harvests | id, club id, member id, species, sex, lat, lon, stand or zone id, notes, harvested at | Only harvests a member chose to share with the club; feeds reports |
| map_packs | id, club id, property id, bounds, zoom range, source, S3 key, size, built at | One per property; bounds are that property's. Builds stay one at a time per club |
| stripe_events | event ID, processed at | Webhook idempotency |

## Properties, zones and location privacy

Owner requests of 2026-12-08. Reasoning, migration detail and open questions: `docs/research/properties-zones-privacy-2026-12-08.md`.

**Properties**

- A club has one or more **properties**: separate pieces of ground it hunts (a home farm, a lease two counties over). Each has a name, a property line, an acreage and its own offline map pack. They replace the single `clubs.boundary`.
- Every map that showed the property line shows every active property's line, with its name and acreage on it. **Fit property** fits all of the club's properties, or the selected one when one is selected (a property's name tapped on the map, or picked in the Club tab or the web admin's list); Reset the map centres on the club's ground (all properties) when the phone has no fix.
- The phone downloads each property's map pack (Club tab → Map packs, one row per property, each with its size).

**Zones**

- Zones subdivide a property: the existing club areas become zones, each belonging to one property (`propertyId`), named by the admin (the editor offers "Zone 1", "Zone 2" and so on, which the admin may change).
- Rule: **inside its property, no overlaps, gaps allowed.** Ground in no zone is just "on the property".
- A stand needs no zone; its property and zone are where it stands (`placeAt`).

**Shape rules (one source: `packages/shared`, next to the property-line rule in `propertyLine.ts`)**

The club API refuses what breaks them (400, in the rule's own words), and the web and app editors say why first, from the same functions:

- `propertyProblem(property, otherProperties, itsZones)`: `propertyLineProblem` (corners, crossing sides, size, map-pack limit), plus `overlapsProperty` (two properties of a club never share ground, so a point is on at most one) and `leavesZoneOutside` (a redrawn line may not leave one of its zones outside; the refusal names the zone).
- `zoneProblem(zone, property, otherZonesOfProperty)`: `shapeProblem`, plus `outsideProperty` (every corner inside the property line or on it, and no zone side crossing it) and `overlapsZone` (no shared interior with another active zone of the same property: no side properly crossing another's, no corner strictly inside the other, not identical). Touching sides and shared corners are allowed; so are gaps. Coordinates are compared at 1e-7° (the mesh's resolution).
- The editors snap a corner within `ZONE_SNAP_METRES` (3 m) of a neighbouring zone's side or the property line onto it, so neighbouring zones meet without slivers or overlaps.
- `placeAt(point, properties, zones)` → `{ propertyId?, zoneId? }`: the one point-in-shape rule for "where is this point", used by the phone's zone-only sharing, stand placement and the club API. A point on a line counts as inside; on a side two zones share, the lower mesh id wins, so every phone agrees.

**Location privacy (club location policy)**

The club admin sets the club's **location policy** (web admin and app, Club settings → Location sharing; admins only):

| Policy | What a checked-in hunter shares | Hunter's choice |
|---|---|---|
| **Exact location** (default; today's behaviour) | Exact position, stand or spot, as in "Ways to hunt" | None: everyone checked in shares their exact location; nobody can choose zone only |
| **Zone only** | Only the property and zone they are in | Any hunter may turn on **Show my exact location** (exact is always allowed; it is the most a hunter shares). Off by default, kept per club on the phone, changeable while checked in |

- **Not checked in: nothing is shared**, under either policy (rule 7).
- **Zone only, as it works:** the phone works out the zone itself, offline, from the freshest local fix (the phone's GPS, or its own radio's GPS read over Bluetooth) with `placeAt`, and sends only the property and zone over the mesh (CheckIn and ZonePresence, below). The radio's own position broadcasts are switched off (position precision 0 on every channel, as when checked out, see "Mesh protocol"), and the phone never sends its own fix. A spot's pin and a stand's id are never sent.
- **What others see under Zone only:** no dot. The zone is shaded as occupied with its name and who is in it, "Zone 3 · occupied (Dale)" (two or more: "Zone 3 · occupied (Dale, Jim)"), drawn from the zone tokens (never blaze, which stays for you and the selected item). Inside a property but in no zone: "On the property" (with the property's name when the club has more than one); outside every property: "Off the property". Both appear in the sheet's list of everyone out and on the board, never as a point on the map. Freshness reads from the last CheckIn or ZonePresence heard.
- **Your own phone always shows your own dot** to you; it never leaves the phone under Zone only.
- **Under Zone only a zone with a hunter in it is occupied (owner, 2026-12-08):** the zone is the unit of occupancy, since a zone-only CheckIn names no stand. Once a hunter sharing zone only is checked into a zone (at a stand, at a spot or in the zone itself), its stands show taken, exactly as a taken stand under Exact: they can't be picked in Check In, are listed last, and leave the map's and the board's open stands. A stand taken this way shows no name ("Taken: in an occupied zone"); the zone's wash and label ("Creek Bottom · occupied (Dale B.)") already say who is there. Check-in there follows the taken-stand rule: refused. The zone itself can't be picked in In a zone ("Sam L. is here") and is never suggested; Right here inside it is refused ("Creek Bottom is taken"), with **Message Dale B.** for each hunter there (a direct message). On the move is never refused. Your own zone-only check-in never takes a zone from you. One rule (`occupiedZones`, `withOccupancy`, `takenZone` in `app/src/checkin/placement.ts`, zones by `placeAt`); words in `packages/shared/src/club/locationPrivacy.ts`. Exact clubs and free parties: unchanged (nobody shares zone only, so no zone is occupied).
- **Policy changes:** Exact → Zone only takes effect on every phone as soon as it learns of it (cloud sync, the Club QR code, or the StandListVersion broadcast). Zone only → Exact never widens a hunter's sharing mid-hunt: it applies from their next check-in, and the phone says so ("Your club now shares exact locations. This starts at your next check-in.").
- **Works the same at a spot and on the move**, stands or no stands; free over the mesh; on iOS and Android alike. A free party has no policy and shares exact location, as today. A club party inherits its club's policy.
- **Ask for a Hand overrides the policy (safety, coordinator decision 2026-12-08):** while an Ask for a Hand is open, the asker's exact location goes to their party or club, whatever the policy and their choice. Before it sends, the hunter is told plainly: "Your exact location goes to your club until you say you're OK." When the request ends (HelpEnded or check-out), sharing goes back to what the policy and the hunter's choice say. Worded and styled as every Ask for a Hand: gold, a hand, never 911-like.
- Harvest shares and Share on map in a direct message are the hunter's own explicit choice of what to send, so a pin there is allowed under either policy; under Zone only a harvest share sends the zone by default and offers "Add exact spot".
- Radio settings behind this (channel position precision) are never shown to members outside Advanced settings; the member sees only the policy and, under Zone only, Show my exact location.

**Permissions** (`packages/club-data` authz, one rule per action): admins create, edit and delete properties and zones and set the location policy; members and guests read them (needed offline for `placeAt` and the map). A hunter's Show my exact location is on their phone only, never on the server. Everything above works offline once synced, and keeps working when a subscription lapses (only editing freezes).

## Mesh protocol

Use stock Meshtastic channels, positions and text messages. Put the hunting-specific data in compact app messages on the private app port, which stock clients ignore. Bandwidth is tiny, so every message type has a size and rate budget.

**Implementation notes** (details and sources: `docs/research/meshtastic.md`)

- BLE carries raw `ToRadio`/`FromRadio` protobuf bytes (no serial framing). Handshake: connect, request MTU 512 (Android), subscribe to fromNum, write `want_config_id`, drain fromRadio until empty; drain again on every fromNum notify. **Re-run the handshake after every reconnect.** A write the link fails while it stays up (Android GATT 133, an iOS write error) goes again from the front of the send queue with a capped backoff (`WRITE_RETRY`), never waiting for other traffic; after three failed writes in a row `BleTransport` drops the link and reconnects (iOS and Android alike). A failed write inside a settings transaction fails the whole transaction and nothing more of it is sent.
- `packages/mesh` is pure TypeScript (no React Native imports) behind a `Transport` interface, tested in Node with a `FakeTransport` (scripted radio + two-node in-memory loopback). The app provides a `BleTransport`; a `TcpTransport` for `meshtasticd --sim` is for dev/CI only.
- All app messages use **private port 314**, with a version byte and a message-type byte inside the payload. Payloads ≤ 200 bytes.
- One **hunt radio profile** (`packages/mesh/src/provisioning.ts`, details in `docs/research/meshtastic.md` "Hunt radio profile") is put on our radio on join and at every connect, writing only what differs, by read-modify-write inside one `begin_edit_settings` / `commit_edit_settings` (one reboot), and read back after the radio comes back: device role CLIENT, `rebroadcast_mode = ALL` (CORE_PORTNUMS_ONLY drops private ports in firmware 2.7+), NodeInfo every 3 h; the group's preset, frequency slot and hop limit (the Meshtastic default 3 when the group sets none or one outside firmware's 1 to 7), transmit on, the radio's own LoRa region kept (never guessed: an unset region asks the hunter, in Advanced radio settings); the club's or party's channels (club primary, party secondary; slots after them disabled); the owner name and initials (licensed mode off). Failures retry at the next connect and show "Radio setup didn't finish" with Try again.
- Positions go out only while checked in: check-in sets the hunt channel's `position_precision = 32` (one `set_channel`, no reboot) and check-out sets it back to `0` on every channel, so stock firmware sends no position at all. Channel sets and QR codes carry `0`. While checked in, the phone also shares its own GPS fix (stock POSITION_APP) when the radio has no GPS fix of its own; the radio then shares that fix on its own schedule.
- **Zone only (club location policy):** the hunt channel's `position_precision` stays `0` while checked in, exactly as when checked out, so stock firmware sends no position of ours on any channel; the phone sends no POSITION_APP and never sets a fixed position. Only CheckIn and ZonePresence say where the hunter is (property and zone). It goes to `32` while the hunter has Show my exact location on, or while their Ask for a Hand is open, and back to `0` when that ends: each a lone `set_channel`, no reboot. The radio's GPS stays on (so the switch is instant and the phone can read its fix); a precision between 1 and 31 (a coarse position) is never used. Evidence and the firmware behaviour: `docs/research/properties-zones-privacy-2026-12-08.md`.
- Radio GPS: `position_broadcast_secs` 120 with smart position on (30 m / 60 s), GPS enabled (a radio with no GPS keeps NOT_PRESENT), fixed position off.
- One phone per radio at a time. The UI needs a "Forget and re-pair" helper for lost Bluetooth bonds.
- Record each radio's firmware version; parse unknown `FromRadio` variants leniently.
- Direct messages (texts and SharedShape): firmware 2.5+ encrypts them to the destination's public key from its NodeInfo, whatever channel either radio is on, and refuses one when it lacks that key. The app settles a direct message on the destination's own ack (shown as "Delivered"), asks a radio it has no key for for its node info (opening the thread, or after a refused send, which then goes again by itself), and words each failure plainly with Try again. Failure mapping: `packages/mesh/src/delivery.ts`. The reason is saved with the message, so a restart shows the same words and Try again.
- Signal to each person (party rows, club members, the map's Out now list) comes from what stock firmware already gives the phone: each packet's rx_snr / rx_rssi and hop_start − hop_limit, and NodeInfo snr / hops_away / last_heard. One reading (`packages/mesh/src/signal.ts`, thresholds in `SIGNAL_THRESHOLDS`) gives Strong, OK or Weak, "direct" or "via N relays", and "Not heard for 12 min" past the freshness rule's faded window. A relayed packet's signal is the nearest relay's, and the words say so. **Check signal** is a stock traceroute (TRACEROUTE_APP, on the channel the person was last heard on) that measures every hop there and back; one at a time and at most one every 30 s from a phone (`TRACEROUTE_INTERVAL_MS`) to save airtime. Free, offline, no backend.
- Try again keeps the message's identity. A text (stock TEXT_MESSAGE_APP, no app payload) goes out again under its first Meshtastic packet id (`SendOptions.id`), so stock clients still get a plain text and every radio and phone treats it as the same packet: a radio that already has it drops the copy and acks a direct message again; the app drops it on (sender, packet id), also after a restart (chat history keys on it). A shape keeps its app message id. Trade-off: a relay that already passed the first try on may hold back the copy as a repeat; firmware handles that as the sender's own retransmission. No sender + text + time-window matching is needed.

**Channels and onboarding**

- **Free party:** the phone that starts the party generates a primary channel with a random 256-bit key, picks the region from GPS (US: 915 MHz) and a default modem preset (LongFast). The Party QR code shares it. Max 3 people.
- **Club:** the admin's phone generates the club's primary channel the same way, and the key is stored in the club's cloud data (DynamoDB, via the API). A hunting party inside a club is a secondary channel (Meshtastic supports up to 8 per radio).
- QR codes wrap a standard Meshtastic channel-set URL in the app's own deep link (`huntclub://join?...`), plus the party ID or the club ID and invite token. Scanning one configures the paired radio and joins in one step.
- **Join link format** (one builder and parser, `packages/mesh` `encodeJoinUrl` / `decodeJoinUrl`; parameter names in `JOIN_PARAMS`): app form `huntclub://join?<params>`, web form `https://<host>/join#<params>` (in the fragment, so the key never reaches a server or CDN log). Parameters: `cs` (base64url `ChannelSet`), then `party=<id>`, or `club=<id>&invite=<token>` with optional `name=<club name>` and `policy=exact`. A link without `policy` is Exact location. The parser takes only what our builders make (one schema, `packages/mesh/src/codec/joinLinkSchema.ts`): exactly one channel with a 32-byte key, a known modem preset (`usePreset` true), no frequency override, and frequency slot 0 (the slot the channel's name picks) except that a party started inside a club pins the club's slot (`channel_num`, worked out as firmware does: `packages/mesh/src/frequencySlot.ts`) so a friend's radio outside the club joins on the club's frequency, and URL-safe ids of bounded length; anything else is "not a Hunt Club code". In a club, a scanned free party (another slot) is refused in plain words: the club member starts the party and the friend scans theirs. A scanned Party QR code asks "Join this party?" before the radio changes.
- **Zone only Club QR codes** carry the channel set as `zcs` instead of `cs`, and no `policy` (`zcs` means Zone only). Builds from before Zone only ignore `policy` but require `cs`, so they refuse the code as not a Hunt Club code and get no key, instead of joining and sharing exact positions over the mesh; current builds read both. A link with both `cs` and `zcs`, or a party link with `zcs`, is invalid. Exact clubs' links are unchanged byte for byte, so printed codes keep working. When a club switches to Zone only, every Club QR code shown afterwards (web Roster, made fresh from the club's policy) is the `zcs` form. Codes shared or printed before the switch still carry `cs` and still let an old app join until the club key is reset.
- **Reset club key:** the admin generates a new key and QR code. Old radios lose access. Admins only: web My club (Club QR codes) and the app's Club tab, after a confirmation in plain words (`RESET_CLUB_KEY` in `packages/shared/src/club/locationPrivacy.ts`). The key is made in the browser or on the phone (`newClubChannelKey`) and sent with `PUT /clubs/:clubId/secret`; admins' phones pick it up at their next sync, and members get back on the club radio by scanning the new Club QR code. A code for a club already on the phone under another key is asked about first ("This code doesn't match the <saved club name> code already on this phone") and then held, never put on the radio, until the club redeems its invite online (the invite must be that club's); then it replaces the club's saved key, an admin key included, so an account no longer an admin follows the reset too (a real admin's same sync brings the club API's key back). A scan never deletes a saved admin key. Anyone with a club's id could otherwise print a code that moves its members onto their own key. Switching a club to Zone only recommends it ("Reset key now" or "Not now"), so codes from before the switch stop working.
- Hunters never see channels, keys, presets or regions. An Advanced screen exposes them for power users.

**Message types**

| Type | Meshtastic port | Sent when | Budget |
|---|---|---|---|
| Position | Position (stock, from radio GPS) | While checked in and sharing exact location: every 5 min sitting, every 2 min on the move; smart position on movement. Never under Zone only (unless Show my exact location or an open Ask for a Hand) | Stock size |
| Text | Text message (stock) | User sends | 200 bytes of UTF-8 max (what the radio counts: an emoji takes 4), enforced in the UI with a live counter and "Too long to send over the radio"; a direct message's limit never exceeds what fits after its encryption (`TEXT_MAX_BYTES` in `packages/mesh/src/textLimit.ts`) |
| CheckIn | Private app port | Check in, change mode (stand, zone, spot, on the move) or change what you share (zone only or exact) | Under 40 bytes with counted mesh ids (derived ids can take a zone-only one to 48; budgets are soft, 200 bytes is the cap), request ack. Under Zone only: mode, property, zone and `share = zone`; no pin, no stand id |
| ZonePresence | Private app port | Zone only, while checked in: the property or zone you are in changed (after the dwell rule), and a keep-alive every 10 min | Under 32 bytes, no ack (like a position); the latest by time wins |
| CheckOut | Private app port | Check out | Under 40 bytes, request ack |
| HelpRequest | Private app port | Ask for a Hand | Under 60 bytes, retry until at least one Receipt. Always carries the asker's exact pin, whatever the policy. Optional `pinAge` (field 23, seconds): how old the pin's fix was when that copy was sent (absent: as of the copy's time); older apps skip it |
| HelpReply | Private app port | A hunter answers someone's Ask for a Hand ("I'm coming", "Can't come") or changes the answer | Under 32 bytes, request ack; the latest answer from a person wins |
| HelpEnded | Private app port | The asker ends their Ask for a Hand ("I'm OK, stop asking"), seen or not | Under 24 bytes, request ack; kept in the safety outbox until the radio sends it |
| Receipt | Private app port | On receiving a Text, CheckIn or HelpRequest | Under 20 bytes; de-duplicated, rate-limited |
| HarvestShare | Private app port | Hunter chooses to share | Under 80 bytes: a long note (up to the form's 500 characters) is shortened to fit, never a failed share. Under Zone only (unless Show my exact location, or Add exact spot for this share): mode, property, zone and `share = zone`; no pin, no stand id |
| StandListVersion | Private app port | Admin edits properties, zones or stands, or the location policy (club); an admin's phone or the board also sends it when a sync brings a newer version | Version number and the location policy; full lists sync via cloud |
| OverdueAlert | Private app port | Board or phone detects overdue | Under 40 bytes. Dropped when heard after the subject's CheckOut for that check-in (same `checkInId`, or sent at or before it); a stored alert goes when that member's CheckOut arrives |
| SharedShape | Private app port, direct to one member | Hunter shares a pin, line or area in a direct message | 200 bytes max (see below), request ack and Receipt |

**Rules**

- Encode app messages as small protobufs with: message ID, sender node ID, timestamp, mode, stand or zone ID or pin location, and payload. De-duplicate on (sender, message ID). **The exact wire format's single source of truth is the field table in `packages/mesh/src/codec/appPort.ts`;** this spec doesn't repeat it.
- Properties, zones and stands travel on the mesh as a small integer `mesh_id` (uint32, unique within the club and kind), not their UUIDs, to fit the size budgets. Zones keep the mesh ids they had as areas. Two ranges, one rule in `packages/shared/src/meshIds.ts`: **counted** (1 to 2^31−1), the club API's per-club counter for places made with signal; **derived** (2^31 to 2^32−1), FNV-1a of the place's UUID, proposed by a phone that made it offline and claimed first-come. A place whose derived id was claimed first gets a counted one, and a check-in there is sent again under it.
- Show delivery state in the UI (for example, "Delivered to 5 of 6") using **app-level receipts** on our port: a firmware ack on a broadcast only proves one neighbour heard it. Receipts are de-duplicated and rate-limited to protect airtime. Ask for a Hand retries until at least one receipt arrives.
- Mark positions as stale in the UI: solid ring under 2 min, dashed between 2 and 10 min, faded after that.
- The hop limit defaults to the Meshtastic default (3); avoid chatty updates. Airtime is shared by everyone in range. As the stock apps do, the phone sends each packet with the hop limit configured on its radio (the group's, written by the hunt radio profile), and falls back to 3 only while that is unknown or outside firmware's 1 to 7 (`usableHopLimit` in `packages/mesh/src/codec/radio.ts`).
- Prefer GPS or radio time over the phone clock for timestamps.
- **Order:** a relay can deliver an older message last. A CheckIn older (by `time`) than the one held for that hunter is ignored, as is a ZonePresence, so a late copy never moves them back or widens what they share. A CheckIn or OverdueAlert from before the hunter's latest CheckOut is history, never news.
- **Forward compatibility:** unknown fields are skipped, and an enum value this build doesn't know (from a newer app) reads as absent and the message is kept, so an Ask for a Hand is never dropped over an optional field. Only a required enum we can't read (a CheckIn's mode, a shape's kind, a HelpReply's answer) drops that one message. The encoder writes only known values.

**Zone-only messages** (the field table stays in `packages/mesh/src/codec/appPort.ts`; these are its additions, all forward compatible, so `APP_PROTOCOL_VERSION` stays 1)

- New fields: `propertyId` (varint, the property's mesh id), `share` (enum: 1 exact, 2 zone), `policy` (enum, the same values: the club's location policy). The zone travels in the existing `areaId` field (6), renamed `zoneId` in code: same number and mesh ids, so an older phone still reads it.
- **CheckIn** gains `propertyId` and `share`. Under Zone only it carries mode, `propertyId` (omitted off every property), `zoneId` (omitted outside every zone), `share = zone`, `until`; never `pin` or `standId`. Under exact sharing it is as today, plus `share = exact`.
- **ZonePresence** (new type 11): id, sender, time, `propertyId`, `zoneId`. Both absent = off the property. Sent only by a hunter sharing zone only, while checked in: when `placeAt` of the local fix gives a new property or zone and keeps giving it for `ZONE_DWELL` (30 s or two fixes, so a hunter walking a zone line doesn't flap), and every `ZONE_KEEPALIVE` (10 min) so freshness works. A phone with no fix for longer than that sends nothing; others see the last zone go stale. Zone freshness: solid under 12 min, dashed to 30 min, faded after (constants in `packages/shared` `freshness.ts` beside the position ones).
- **StandListVersion** gains `policy`, so a phone that is offline learns a policy change from the mesh. Zone only applies from a version at least as new as the one the phone holds (narrowing is never late); Exact only from a newer one. A stale or replayed version older than that is ignored.
- **`share` absent or unknown:** an unknown value reads as zone (no pin, no stand shown: the decoder drops them), never exact. Absent keeps meaning exact because today's senders rely on it: a HarvestShare under Exact omits `share` (byte for byte as before), and apps before Milestone 17 send no `share` at all. Today's CheckIn always writes it.
- **Receivers:** a CheckIn with `share = zone` deletes that hunter's stored position at once, and while their open check-in says zone, stock positions from their node are not drawn (unless their Ask for a Hand is open): defence in depth against a relay replaying old positions or a radio still set to share. A HelpRequest shows the asker's dot until HelpEnded or check-out.

**Shapes in direct messages**

- In a direct thread, Share on map offers: Pin where I am, Drop a pin on the map (tap or long-press), Draw a line, Draw an area. Drawing reuses the club editor's tools. An optional label (24 bytes).
- One `SharedShape` app message per shape, sent to the one member (never broadcast) like a direct text: queued while the radio is away, with the same delivery state from Receipts. De-duplicated on (sender, message ID). Points travel packed at 1e-5° (first absolute, then zigzag deltas). The field table, the packing and the derived limits (`SHARED_SHAPE_LIMITS`: 35 points for a line or an area, about 0.08° across, so a shape always fits one packet) live in `packages/mesh/src/codec/appPort.ts`; the rule (`sharedShapeProblem`) in `packages/mesh/src/sharedShape.ts`.
- The thread shows a bubble with a small preview, the label and Show on map. Show on map puts that conversation's shapes on the Map tab as a temporary overlay ("From chat with Dale", Hide), in the `sharedMark` colour, never as the club's stands, zones or property line and never on anyone else's map. Stored on the phone only, with the conversation. Free, offline, no backend.

## Local data model (on the phone)

The phone's SQLite database is the source of truth in the field. For club users, the cloud tables above sync when online. IDs are UUIDs, and synced records carry `updated_at` for last-write-wins sync. A property, zone or stand made on a phone keeps the phone's UUID in the cloud: its create carries it as the idempotency key, so a create sent again (a lost response, a retry) returns the place as saved, never a second one (`createOnce` in `packages/club-data`).

| Entity | Key fields | Notes |
|---|---|---|
| Group | id, kind (party or club), name, channel key, region, overdue grace minutes, entitlement token, location policy, show my exact location | Key never logged. Policy: club only (a party is always exact). Show my exact location: this phone's choice under Zone only, default off |
| Member | id, group id, display name, initials, role, node ID | From the party QR or club sync |
| Radio | node ID, member id, hardware model, battery, last heard, last SNR | Filled from Meshtastic node info |
| Stand | id, club id, name, type (tree stand, ladder, ground blind), lat, lon, notes, active | Club only; names, not coordinates, in the UI; zone derived (`placeAt`) |
| Property | id, mesh id, club id, name, boundary, acreage, active | Club only |
| Zone | id, mesh id, club id, property id, name, boundary, notes, active | Club only (was Area) |
| CheckIn | id, member id, mode (stand, zone, spot, moving), share (exact or zone), stand id, property id, zone id, pin lat/lon, pin name, checked in at, checked out at, overdue alert sent at | One open check-in per member; mode and share can change. Under zone sharing no stand id or pin from others |
| Position | node ID, lat, lon, accuracy, received at | Last known only; deleted when that hunter's CheckIn says zone |
| ZonePresence | node ID, property id, zone id, heard at | Last known only, for hunters sharing zone only |
| Message | id, channel (club, party, direct), sender, body, sent at, delivered count | 200-byte limit (stored under a 200-character check); a direct message can be a shared shape (kind, label, points) |
| HelpRequest | id, member id, lat, lon, created at, acknowledged by, resolved at | |
| Harvest | id, member id, species, sex, lat, lon, stand or zone id, notes, photo (local), shared with (none, party, club), harvested at | Private unless shared |
| MapPack | id, property id, bounds, zoom range, source, size, downloaded at | Free: USGS region; Club: one pack per property |

## Design system (map-first)

The look is the map-first direction, approved by the owner on 2026-11-27: docs/DESIGN.md is the source of truth for palette, type, shape and principles (it supersedes the visual spec in docs/UI_REDESIGN.md, whose structure and accessibility rules still apply). The map is every screen's background and everything else is a small, dark, dense "plate" bolted over it, reading out numbers. Plates, not cards. Orange is reserved for three things: you, the main action and the selected item. Build everything from the tokens in `@huntclub/design`; never hard-code colors.

**Themes:** dark ("gunmetal") first, with a daylight ("overcast") theme for both the app and the club admin: a cool grey-green white chosen for glare, never cream. The theme choice is System / Dark / Light (System follows the device). Both themes use the same semantic tokens (`themes` in `@huntclub/design`), and a test holds every pair the direction draws at 4.5:1 for text and 3:1 for control edges and rings, in both.

**Color tokens (dark; the redesign's values from Phase 1a, docs/design/redesign-spec.md 1.2, which also lists daylight; `packages/design/src/theme.ts` is the source)**

| Token | Direction name | Value | Use |
|---|---|---|---|
| canvas | pit | #0A0C0B | Page, tab bar, admin rail, text fields |
| plate | plate | #121614 | Anything floating on the map; sheets, panels, tables |
| raised | raised | #1A1F1C | Secondary buttons, table heads, the selected row |
| border-subtle | hair | #252B28 | Hairlines between cells and rows |
| border-control | edge | #6F7A74 | Outlines of controls (≥3:1 on every surface) |
| text | ink | #ECEEEC | Text and readouts |
| text-secondary | quiet | #9CA6A0 | Second-line text, inactive tabs |
| accent | blaze | #FF7A1F | You, the main action, the selected item. Text on it is #160E06 |
| warning | lantern | #F5C04E | Ask for a Hand (on its #2A2310 wash) |
| fresh | fresh | #4ADE80 | Position heard just now (solid ring), "Open", mesh connected |
| stale | stale | #F5C04E | Position not heard just now (broken ring) |
| alert | alert | #FF5A4E | Unread badge, north arrow: the only red |
| wind | wind | #8EC5FF | Wind arrow |
| water-label | water-text | #C9DCDD | Creek and pond names |
| map-halo | halo | #0B0D0E | 3 px outline behind all map text |
| map-line | mapLine | #CCFF00, 4 px over a 7 px map-casing (clubLayers `propertyLineLayers`) | Club property line: hi-vis, never a road's white |

**Public site:** drawn in the same two themes as the app and the admin (dark by default, daylight when the device prefers light); there are no separate light bands.

**Type:** Archivo variable font only (width 75–100, weight 400–800; the redesign uses normal width and 400, 500 and 600 only, with its scale in `uiTextScale`). Words are set at normal width; anything measured (times, distances, counts, "2 min", prices) is condensed (76%) with tabular figures. Titles 800 at 88%; buttons 750 at 92%, 17 px; body 16–17 px at 450; tab labels 14 px; marker plate 15 px / 800 at 86% over a 13 px second line; map labels at least 13 px. Mixed case, left aligned; no capitals-only labels, no monospace.

**Shape and size:** three radii with jobs: 6 px for a marker plate, 10–12 px for controls and plates, 16 px for the top of a sheet. Control outlines 1.5 px. Buttons 52 px (48 in a header, 64 for the one big action). Hunters are 42 px circles with a freshness ring, stands 38 px rounded squares with a type icon, each with a name plate; their tap areas are padded to 48 px. Shadows only under things floating over imagery. Minimum tap target is 48 px everywhere.

**Avoid:** cards and pill-shaped chips, decoration and textures, gradient backgrounds, Inter or system fonts, emoji, and orange on anything that isn't you, the main action or the selected item.

## Screens

The app has three tabs (Map, Chat, Club) plus Check In (opened from the map's sheet), onboarding and the clubhouse board. Only the Map screen has an approved mockup. Build the other screens in the same style, using the content from Designs A–C on the canvas. Free users see the same screens with party content instead of club content.

**1. Map (approved: Design D)**

- Full-screen offline basemap; for clubs, every property's line with its name and acreage, and its zones. Water and road labels and a 500 ft scale bar.
- Top bar: party or club button beside one conditions panel showing Sunrise · Sunset, wind direction and speed with a "blowing toward" arrow, and temperature.
- Mesh status line: "Mesh: 3 radios · heard 12s ago". Tapping it opens radio details.
- Right-side controls: map layers and Find me (the map's reset: centred on you or the club's ground, north up and flat), each icon with its short name under it, with an always-shown compass under them that turns the map north up.
- Hunter markers: initials in a circle with a freshness ring, plus the stand, spot or zone name (or "On the move") and "2 min ago". Club open stands: icon by stand type plus "Open".
- Under the Zone only policy, a hunter sharing zone only has no marker: their zone is shaded as occupied ("Zone 3 · occupied (Dale)"), and "On the property" or "Off the property" hunters are in the sheet's list of everyone out (see "Location privacy").
- Your marker: an orange dot with a pulse and a scent cone pointing downwind, labeled "Your scent".
- Bottom sheet when checked in: "Checked in at" plus the stand, spot or zone name (or "On the move") and time since check-in, and under Zone only a line saying what the club sees ("Your club sees: Zone 3"); **Ask for a Hand** (gold outline, "Pings your party" / "Pings club members"); **Check Out** (orange); a "Change mode" control; a "Log a harvest · Private" row.
- Bottom sheet when not checked in: one large "Check In" button (club: nearest open stand suggested).
- No search bar on the map.

**2. Chat**

- Segmented control: Party and Direct (free); Whole Club, Hunting Party and Direct (club).
- Message bubbles with sender, stand/spot/zone or "On the move" (under Zone only, the zone or "On the property"), and time; system cards for check-ins, help requests and shared harvests.
- Quick replies: Coming to you, Seeing deer, All quiet, On my way out.
- Text field with a live 200-byte limit ("11 of 200", then "Too long for the radio") and delivery status ("Delivered to 5 of 6").

**3. Check In**

- First choice, as large buttons: **Right here** (spot, with an optional name), **On the move**, and for clubs **At a stand** and **In a zone**.
- Club stands: the nearest open stand by GPS highlighted at the top; full stand list where open stands are tappable and occupied ones show who is there.
- Zones: list by property with how many hunters are in each; the zone you're standing in is suggested (`placeAt`).
- Under Zone only, a line above the slide says what will be shared ("Your club sees which zone you're in, not your spot"), with Show my exact location beside it.
- Note explaining the overdue alert: sunset plus the grace time.
- A large "Slide to check in" control to prevent pocket taps. Same pattern for Check Out.

**4. Party / Club**

- Free: party members (max 3) with radio status and battery; Party QR code; "Start a club" card linking to the web admin page.
- Club: properties (each with its map pack), search for stands, zones, members and pins (search lives here, not on the map); member list with radio status and battery; Club QR code to invite members (admins only).
- Settings: location sharing (the club's policy, read only for members, set here by admins; under Zone only, Show my exact location), text size, red-light night mode, Advanced radio settings.

**5. Onboarding**

1. Welcome, then pair a radio over Bluetooth (one tap, with a pairing-PIN helper).
2. Start a party, scan a Party QR code, or scan a Club QR code (club: sign in once).
3. Enter your name and initials.
4. Allow location, Bluetooth and notifications, with a plain-language reason for each.
5. Download the map for your area.
6. Land on the map.

**6. Clubhouse board (Club)**

- A landscape tablet showing the map and a large list of everyone out: stand, spot, zone or On the move (under Zone only: zone, On the property or Off the property), and since when. Open stands listed separately.
- Overdue members highlighted, with a full-screen alert after sunset plus grace time.
- Runs unattended, keeps the screen awake and auto-recovers the radio connection.

**7. Web admin page (Club)**

- Sign in, buy or renew the club subscription (Stripe Checkout), manage billing (Stripe customer portal).
- Roster and roles, invite links, guest passes, properties (add, draw, rename, delete; Fit all or the selected one), zones and stands, the location policy, harvest reports and season summaries, request a high-res map pack for each property.

## Safety, privacy and accessibility

The app helps hunters look out for each other; it is not an emergency service. All copy, store listings and marketing must say so, and nothing in the UI may imply a 911 call.

**Safety**

- Ask for a Hand sends a HelpRequest to your party or club with your current exact location (not just your stand, spot or zone), and retries until at least one person acknowledges it. **It always shares your exact location while it is open, whatever the club's location policy**: under Zone only the phone says so before it sends, and the radio shares positions until the request ends (see "Location privacy"). The first copy goes immediately, never waiting for GPS, with the freshest position the phone has; later copies carry a fresher fix. Receivers keep the freshest pin heard (still one alert) and show its age ("Location: 12 min ago").
- Everyone who hears it can answer "I'm coming" or "Can't come" (HelpReply), from the alert or later from the map, and change the answer while the request is open; the latest answer from a person wins. The asker sees each person's latest answer and ends the request ("I'm OK, stop asking", a HelpEnded), which takes its pin off every phone that hears it.
- The overdue alert fires at sunset plus the grace time (club: admin-set; default 30 minutes). Never use legal shooting hours. Where the sun does not set that day (polar day or night), it fires 12 hours after the check-in (coordinator decision, 2026-12-16), and the check-in note says so.
- Check-out, extend and "I'm OK" always succeed on the phone, radio linked or not. Our CheckIn, CheckOut and HelpEnded are saved in a safety outbox (kept across a relaunch, `packages/core/src/safetyOutbox.ts`) and go out when the radio connects, before any overdue check. A failed send is retried on the next link or on Try again, under the same message id.
- Hearing an overdue alert about our own ended check-in rebroadcasts our CheckOut (same message id), at most once every 5 minutes. Likewise, hearing a copy of our own ended Ask for a Hand still being relayed (a phone that missed our HelpEnded) rebroadcasts our HelpEnded (same message id), at most once every 5 minutes; a request still open never ends this way. One mechanism for both (`SafetyOutbox.repeat`; `CORE_CONFIG.overdue.repeatCheckOutMs` and `CORE_CONFIG.helpEnded.repeatMs`). Both survive a relaunch: our last CheckOut and last HelpEnded are kept in the safety snapshot, the HelpEnded until its request is older than one outing (`CORE_CONFIG.checkIn.sameOutingMs`).
- If the mesh is down, say so plainly ("No radios heard for 15 min"); never show stale positions as live.
- Include a plain note in settings: for emergencies, call 911 from your phone if you have service.
- Safety features never depend on payment status or internet.

**Privacy**

- Your location is shared only while you're checked in, and only as precisely as the club's location policy allows: Exact location, or Zone only (the property and zone, never a point, unless you choose Show my exact location or your Ask for a Hand is open). Check-out sends one CheckOut; every phone that hears it takes you off the map and out of your stand, and remembers it, so a check-in or position from before it (a slow relay, a radio replaying its queue) never puts you back.
- Keep only last-known positions; no location history.
- Harvests are private by default; sharing (party or club) is a per-harvest choice. Sharing with the club over the mesh works whatever the club's plan (the mesh is never paywalled); only the copy sent to the club API for the web's Harvests page needs the plan on. This reverses the 2026-12-11 UAT decision that offered Club only while the plan was on (coordinator, 2026-12-16).
- Free users have no account; nothing about them is stored on our servers.
- Mesh messages are encrypted with the party or club key. Never log keys or message bodies.

**Accessibility**

- Minimum 13 px text on the map and 16 px for body text; support the system text size up to 200%.
- 48 px minimum tap targets; slide-to-confirm for check-in and check-out.
- Every icon has a word label; screen-reader labels on all markers ("Creek Stand, Dale, updated 2 minutes ago").
- Text contrast of at least 4.5:1, including map labels with their halo.
- Red-light night mode for pre-dawn use.

## Pricing, stores and licensing

The app is free to download and free to use for individual hunters and parties of up to 3. Clubs buy a subscription on the web admin page. Radio kits are sold separately.

| Item | Price | Cost to us |
|---|---|---|
| Free app | $0 | ~$0 (no backend) |
| Club subscription | [YOUR PRICE]; model open (see Open decisions) | Stripe fees; no app store cut when sold on the web |
| Radio kit and solar repeater | [YOUR PRICE] | No app store cut on physical goods |
| Apple Developer Program | — | $99 per year |
| Google Play developer account | — | About $25 one-time (verify) |

- Apple's standard in-app cut is 30%, or 15% in the Small Business Program for developers under $1M a year ([Apple](https://developer.apple.com/app-store/small-business-program/), [Paddle summary](https://www.paddle.com/blog/app-store-fees)).
- Sell the club subscription on the web admin page. Check Apple's and Google's current rules on linking to outside payment before launch.
- **Licensing:** Meshtastic firmware is GPL-3.0. Before a closed-source release, confirm the licenses of the protobuf definitions and any Meshtastic client libraries the app uses.

## Open decisions

1. **Club pricing model:** flat price per club, or tiers by member count? Per season or per year?
2. **Club member limits** per plan, and whether hunting parties inside a club are capped.
3. ~~Clubhouse board~~ **Decided (2026-11-26):** Board mode inside the app on a tablet, connected by Bluetooth, reusing the app's components and core logic.
4. **Lapsed clubs:** how many days to keep club data after cancellation ([N]).
5. **Open or closed source.** Research found the Meshtastic `.proto` files and every Meshtastic JS package are GPL-3.0 with no app exception. A closed-source app bundling them conflicts with the license; the cloud can stay proprietary either way. **Must be decided before the app ships** (development continues meanwhile).
6. **Properties, zones and location privacy (2026-12-08):** the owner questions in `docs/research/properties-zones-privacy-2026-12-08.md` ("Open questions for the owner"): the default policy for new clubs, stands under Zone only, overdue alerts under Zone only, a cap on properties per club, and a minimum app version before Zone only is offered. Development proceeds on the defaults written there.

## Build plan

Build in this order. Each milestone ends with something you can test on real radios. You'll need two or three Meshtastic radios with GPS before Milestone 2.

1. **Project setup:** Expo dev build, TypeScript, theme tokens from the design system, tab navigation, SQLite.
2. **Radio link:** scan, pair and connect over BLE; read node info; send and receive text on the primary channel. Test: two phones text with no cell service.
3. **Free party:** start a party, Party QR code, scan to join (max 3), Advanced settings screen.
4. **Live map:** MapLibre with on-device USGS map download; positions on the map with freshness rings; mesh status line.
5. **Check-in (free):** At a spot and On the move modes, mode switching, slide to check in and out, CheckIn and CheckOut app messages with acks, bottom sheet states.
6. **Safety:** Ask for a Hand with retries and acks, overdue alert from sunset plus grace time, mesh-down warnings.
7. **Chat and harvests:** party and direct channels, quick replies, delivery status; log a harvest, share with the party. *The free version is complete here.*
8. **Cloud foundation:** AWS CDK stacks (S3, CloudFront, Lambda Function URLs, DynamoDB, Cognito, EventBridge), the club data layer and its permission checks with tests against DynamoDB Local, budget alarm.
9. **Club subscriptions:** web admin page, Stripe Checkout and webhook, club provisioning, signed entitlements, invites and member limits.
10. **Club in the app:** club sign-in, club key storage and reset, stand and area sync, At a stand and In an area check-in (areas become zones in Milestone 16), whole-club chat and alerts, harvest sharing to the club.
11. **Clubhouse board.**
12. **Club map packs:** build per-club PMTiles/MBTiles, host on S3 + CloudFront, download in the app.
13. **Harvest reports:** season summaries on the web admin page.
14. **Field test:** one real club for one weekend; log range, battery and confusion points.

Next, in this order (owner requests 2026-12-08; design and migration in `docs/research/properties-zones-privacy-2026-12-08.md`):

15. **Properties:** the properties entity (shared schema, club-data items and mesh-id counter, club API routes and authz), the lazy migration of `clubs.boundary` into a first property named after the club, one map pack per property, every map drawing all properties with Fit all or the selected one, the web and app property editors, the app's SQLite migration. Tests: `propertyProblem` (overlap, zone left outside) and acreage; migration idempotent and run once under concurrent reads (DynamoDB Local); authz (members read, admins write); map-pack keyed by property; Fit-bounds for all and one property; iOS and Android.
16. **Zones:** areas become zones with a property id (same items and mesh ids, `zoneId` in code, the `areaId` wire field kept), `zoneProblem` and `placeAt` in `packages/shared` used by the API and both editors (snap to neighbours), "In a zone" check-in, migration of existing areas to the club's first property with those that break the rule flagged for the admin, not deleted. Tests: `zoneProblem` table (inside, on the line, crossing, overlapping, touching sides allowed, gaps allowed, identical), `placeAt` (edges, shared sides, lower mesh id wins, off the property), API refusals in the rule's words, old-app CheckIn with `areaId` still read; iOS and Android.
17. **Location privacy:** the club location policy (club item, API, authz, Club QR, StandListVersion `policy`), Show my exact location, zone-only sharing (precision 0 on every channel while checked in, ZonePresence type 11 with the dwell rule and keep-alive, CheckIn `share` and `propertyId`), receivers' zone shading and "On the property" / "Off the property", the Ask for a Hand override with its plain notice. Tests: codec round trips and budgets for the new fields and ZonePresence; de-duplication; the provisioning plan gives precision 0 on every channel under Zone only and 32 on the hunt channel with Show my exact location or an open Ask for a Hand (a lone `set_channel`, no reboot); a zone-only CheckIn never carries `pin` or `standId`; the phone never sends POSITION_APP under Zone only; receivers drop a hunter's dot on `share = zone` and ignore later stock positions; dwell and keep-alive with fake timers; policy change narrows at once and widens only at the next check-in; a simulated `meshtasticd` node confirms no POSITION_APP leaves a zone-only radio (and none in reply to a position request); iOS and Android.

Agent instructions live in `CLAUDE.md` at the repo root.
