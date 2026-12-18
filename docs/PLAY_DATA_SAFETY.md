# Google Play Data safety (suggested answers)

The answers to give in Play Console → App content → Data safety for the Android app, written
2026-12-18 against `main` at #549. The iOS counterpart is [APP_PRIVACY_LABEL.md](APP_PRIVACY_LABEL.md)
(App Store Connect) and `IOS_PRIVACY_MANIFEST` in `app/app.config.ts`. The two must say the same
thing; both must stay true to the Privacy Policy (`packages/shared/src/copy/legalPrivacy.ts`).
When a fact changes, change it in the Privacy Policy and the code first, then in both labels.

Where a row below says "as iOS", the reason and the code reference are in the matching
APP_PRIVACY_LABEL.md row and are not repeated here. Items marked **TO CONFIRM** could not be
settled from the code; each names the question.

## How the Play form differs from Apple's

- **One set of answers for the whole app.** Play has no per-user-type form. The answers below are
  everything any user's data can go through; [Free hunters and club members](#free-hunters-and-club-members)
  splits them out, and "Optional" marks what only some users (or only some actions) send.
- **Collected** means the app sends it off the phone, to us or anyone else, including straight to a
  third party. **Shared** means it goes to a third party that is not working for us. Service
  providers (AWS, Amazon Cognito, Sentry, Stripe) count as collection, not sharing.
- Play asks for purposes per data type and has **Account management**, which Apple doesn't; Apple's
  "Linked to the user" and "Tracking" have no Play question.

## Overview section

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** (location for the forecast and crash reports apply even to free hunters) |
| Is all of the user data collected by your app encrypted in transit? | **Yes**: every endpoint is HTTPS (club API Lambda Function URL and Cognito in `packages/shared/src/cloud.ts`, the tile host `TILE_HOST` in `packages/shared/src/tiles/tileOrigin.ts`, `NWS_ORIGIN` in `app/src/weather/nws.ts`, Sentry, the Census and USGS place services) |
| Do you provide a way for users to request that their data is deleted? | **Yes**: in-app Club tab → Club account → Delete account (`DELETE_ACCOUNT_APP_PATH`, `app/src/club/DeleteAccountSheet.tsx`, the club API's `DELETE /me`), the same action in the web club admin's account menu (`web/src/shell/Account.tsx`), or email hello@overcastly.com. Free hunters have no account and nothing of theirs is stored by us |
| Delete account URL (Data deletion section) | The Privacy Policy's "How long we keep data" section at `LEGAL_ORIGIN` + `/privacy` (`legalUrl('privacy')` in `packages/shared/src/app.ts`), which names both ways to delete and the email. **TO CONFIRM:** the production domain (`LEGAL_ORIGIN` is still the dev domain until the owner approves overcastly.com), and whether Legal wants a dedicated public deletion page instead, since the web admin's Delete account needs sign-in |
| Independent security review (MASA) | No |
| Data collected from children | Not designed for children (Privacy Policy, "Children"); set Target audience to 13+ to match App Store Connect |

## Data types

"Collected" and "Shared" are the answers for the app as a whole. Purposes: AF = App functionality,
AM = Account management, AN = Analytics.

| Play category → type | Collected | Shared | Ephemeral | Required / optional | Purposes | Source in the code (and the iOS row) |
|---|---|---|---|---|---|---|
| Location → Precise location | Yes | **Yes** (US National Weather Service) | No | Optional | AF | As iOS "Precise Location". The forecast request sends the position rounded to 4 decimals, about 11 m (`pointsUrl` in `app/src/weather/nws.ts`): precise under Play's definition, not approximate. It is your position when the map has one, else the map's middle at a close zoom (`useMapReadout.ts`). Club harvest spots go to the club service (`app/src/harvest/clubUpload.ts`); stored, so not ephemeral. Optional: location permission can be refused, and harvest sharing is per harvest |
| Location → Approximate location | No (see TO CONFIRM 3) | No | | | | Nothing derives an approximate location; Zone only sends a zone over the mesh, not to a server |
| Personal info → Email address | Yes | No | No | Optional | AF, AM | As iOS "Email Address": club sign-in through Amazon Cognito (`createCognitoAuth` in `app/src/club/cloud.ts`) |
| Personal info → Name | Yes | No | No | Optional | AF | As iOS "Name": display name and initials synced to the club (`app/src/club/nameSync.ts`) |
| Personal info → User IDs | Yes | No | No | Optional | AF, AM, AN | As iOS "User ID": the Cognito user ID on member, harvest and club records; a keyed hash of it on usage events |
| Financial info → Purchase history | Yes (see TO CONFIRM 5) | No | No | Optional | AF | As iOS "Purchase History": the app reads the club's plan, status and paid-through date. Payment itself is Stripe on the web; no in-app purchases |
| Financial info → Payment info | No | No | | | | Stripe's own checkout page on the web, never the app |
| App activity → App interactions | Yes | No | No | Optional | AN | As iOS "Product Interaction": `club_active_day` and the account and club lifecycle events (`packages/shared/src/productEvents.ts`, `packages/club-data/src/productEvents.ts`), kept `PRODUCT_EVENT_RETENTION_DAYS` (400) days, deleted with the account. Club members only |
| App activity → In-app search history | **TO CONFIRM 4** | **TO CONFIRM 4** | | Optional | AF | The club map editor's place search sends the typed text straight to the US Census geocoder and USGS place services (`PLACE_SEARCH_SOURCES.app` in `packages/shared/src/map/placeSearchWords.ts`, `app/src/map/components/PlaceSearchPlate.tsx`); nothing of it reaches us |
| App activity → Other user-generated content | Yes | No | No | Optional | AF | As iOS "Other User Content": club setup an admin makes (properties, zones, stands, notes) and harvests shared with the club (species, sex, notes, time) |
| App info and performance → Crash logs | Yes | No | No | Optional | AF | As iOS "Crash Data": Sentry, scrubbed (`app/src/crash/sentry.ts`, `scrub.ts`). On by default, off in Club tab → About → Send crash reports (`CRASH_REPORTS_DEFAULT` in `app/src/crash/preference.ts`). Applies to free hunters too |
| App info and performance → Diagnostics | Yes | No | No | Optional | AF | The same crash reports carry phone model, OS, free memory, battery, language and time zone (Privacy Policy, "Crash reports"). Apple folds these into Crash Data |
| App info and performance → Other app performance data | No (see TO CONFIRM 6) | No | | | | |
| Device or other IDs | No (see TO CONFIRM 2) | No | | | | The member schema has the radio's `nodeId` (`packages/shared/src/club/clubMembers.ts`), but only the web admin sets it; no app code sends it. Once the crash reporter has started, native crash reports name the same fixed user on every phone (`CRASH_REPORT_USER` in `app/src/crash/sentry.ts`), not an ID; a native crash in the first moments of launch, before that, may still carry Sentry's random per-install ID (TO CONFIRM 2) |
| Messages → Other in-app messages | No | No | | | | As iOS "not collected": chat, direct messages, check-ins, Ask for a Hand and live location go radio to radio over the mesh, encrypted with the party's or club's secret, and never reach our servers or any service |
| Photos and videos | No | No | | | | The camera only scans QR codes; no photo is taken or saved (`PERMISSION_REASONS.camera`) |
| Audio, Files and docs, Calendar, Contacts, Web browsing, Health and fitness, Installed apps, other Personal info | No | No | | | | Not read by the app |

Send feedback and Share error log hand text to the phone's own mail app or share sheet
(`app/src/about/FeedbackRow.tsx`, `app/src/crash/shareErrorLog.ts`); the user sends it, the app
transmits nothing, so they are not declared.

## Free hunters and club members

| | Free hunter (no account) | Club member (signed in) |
|---|---|---|
| Our backend (club API, Cognito) | Never called | Email, name and initials, user ID, club setup, shared harvests, plan status, app feature level (`appLevel`), usage events |
| Our tile host (CloudFront) | Map tiles only (owner decision D4, `packages/shared/src/tiles/tileHost.ts`); see TO CONFIRM 3 | Same, plus club map packs |
| Third parties | Forecast position to api.weather.gov (shared); map tiles direct from USGS, OpenFreeMap and AWS terrain only when our tile host can't be reached | Same, plus place search to the Census and USGS (map editor) |
| Sentry | Crash logs and diagnostics unless turned off | Same; no account details are attached |
| Deletion | Nothing stored to delete; uninstalling removes everything on the phone (`allowBackup: false`, so no Google backup) | Delete account in the app or the web admin, or email |

Free-hunter answers alone would be: Precise location (shared, optional), Crash logs and
Diagnostics (optional). The Play form gets the union above.

## Location: foreground and background (Android)

- Permissions (`app/app.config.ts`): `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` only. No
  `ACCESS_BACKGROUND_LOCATION`, so Play's separate location-permissions declaration (background
  access) does not apply. The radio foreground service is `connectedDevice`, not `location`
  (`app/modules/radio-service/android/src/main/AndroidManifest.xml`).
- PR #549: the phone's location is read only while the app is on screen, except while the hunter's
  own Ask for a Hand is open, when the app asks the phone in the background, only when the radio
  has no fresh fix (`app/src/radio/positionFixes.ts`, `mayReadPhone`). Shared positions normally
  come from the radio's GPS over the mesh, not to any server, so this does not change any Data
  safety answer.
- That background ask is best effort. Without background location permission or a `location`
  foreground service type, Android 10+ answers it with at best the last known fix, which the app
  drops when it is not fresh; iOS (When In Use only) is the same. The #549 commit notes fresh fixes
  on Android 8/9, which have no separate background permission.
- **TO CONFIRM 7** (owner decision, not a form answer): whether to make that read work. Adding
  `ACCESS_BACKGROUND_LOCATION` or the `location` service type makes Play's background location
  declaration and review video required, and iOS needs the same behaviour (parity: Always
  permission and the `location` background mode).

## Android and iOS

No functional difference: the same data goes to the same places on both platforms (CLAUDE.md
parity). Differences are only in the forms: Play's Account management purpose on email and user
ID; Diagnostics listed apart from Crash logs; "Shared" marked for the forecast position (Apple asks
about tracking, not sharing); and Android's `allowBackup: false` where iOS keeps the database off
iCloud backup (`app/src/db/backup.ts`).

## TO CONFIRM

1. **Deletion URL:** the production domain for `/privacy`, and whether Play's reviewers will accept
   the Privacy Policy section or Legal wants a dedicated public "delete your account" page (the web
   admin's Delete account needs sign-in).
2. **Sentry installation ID (open: decision needed):** `scrubEvent` drops `user` from JavaScript
   events, but native crashes (iOS signals, Android JVM, NDK and ANRs) are sent by the native SDKs,
   which add their random per-install ID as `user.id` when the event has no user id. Once the crash
   reporter has started, the app gives the native SDKs one fixed user, `{ id: 'anonymous' }`, the
   same on every phone (`CRASH_REPORT_USER` in `app/src/crash/sentry.ts`), and turns off their
   automatic breadcrumbs. **The gap:** the fixed user reaches the native SDK only after it has
   started (`onReady`), so a native crash in the first moments of launch, and an Android ANR or iOS
   watchdog report rebuilt from a scope saved before then, may still carry the per-install ID. The
   SDK (`@sentry/react-native` 8.38.0) gives no way to hand the native SDK a user before it starts
   (no native option for it; `initialScope` stays in JavaScript), so closing the gap needs native
   code: start the native SDK from native code before JavaScript, with a beforeSend that sets the
   fixed user (`RNSentrySDK.init(context, configuration)` on Android,
   `RNSentrySDK startWithConfigureOptions:` on iOS, both in the installed SDK), wired by an Expo
   config plugin on both platforms, and the JavaScript init told not to start it again
   (`autoInitializeNativeSdk: false`). Decide one:
   - **Declare it:** Device or other IDs, Collected Yes, Shared No, Optional, App functionality, not
     linked to the user, here and on the iOS label (Identifiers → Device ID, not linked, App
     Functionality), and in `IOS_PRIVACY_MANIFEST`; or
   - **Close the gap** with that native start-up, then confirm it with the manual check in
     `docs/IOS_BUILD.md`, "Crash reports (Sentry)" (which also covers a crash at launch).
   Until one is done, the "No" in the Device or other IDs row is not certain.
3. **IP addresses in access logs:** our map tile servers and website host keep standard access logs
   with the IP address for up to 90 days for security (Privacy Policy, "Who else sees your data"),
   and the tile host serves free hunters too. Play may read a kept IP as Approximate location. Neither
   label declares it today; Legal to decide, and if declared (Approximate location, Fraud
   prevention, security and compliance), add it to the iOS label too. Also confirm Sentry's
   "Prevent storing of IP addresses" is on.
4. **Place search:** the typed text goes straight from the app to the Census and USGS. That is
   collection by Play's definition (and arguably shared, though the user started the search and
   expects it to go to a search service). Neither label lists search history; Legal to decide, and
   change both labels together.
5. **Purchase history:** the app only reads the club's plan status; nothing is bought in the app.
   Declared here to match the iOS label; Legal may drop it from both.
6. **App feature level:** the app reports a feature level (`appLevel`, `app/src/club/sync.ts`) to
   the club service, which the Privacy Policy calls "which version of the app you have". Treated as
   app metadata and not declared, as on iOS; Legal may want Other app performance data on both.
7. **Background read on Android 10+** during an open Ask for a Hand: see above (owner decision).
8. **"Optional" for account data:** marked optional because a club account is optional and the app
   works fully without one. Confirm Legal is happy with that reading of Play's definition.
