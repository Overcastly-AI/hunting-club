# iOS test builds (TestFlight)

How the owner gets Hunt Club Mesh onto iPhones to test with real Meshtastic radios.
Builds go to **TestFlight**: EAS builds the app with the `testflight` profile
(`app/eas.json`, App Store signing, build number bumped automatically) and submits it to
App Store Connect. Testers install it from the TestFlight app. No device registration.

## One-time setup (in this order)

1. **Apple Developer Program.** Enroll at developer.apple.com/programs (paid, yearly).
   Note your **Team ID** (developer.apple.com → Account → Membership details).
2. **Expo account.** Sign up at expo.dev, then on your computer:
   `npm i -g eas-cli@27.11.0` and `eas login`.
3. **Link the project.** Done. The EAS project is **@overcastly/hunt-club-mesh**, id
   `1eac20db-892d-493e-ac78-fe1fd0200d42`. That id is `EAS_PROJECT_ID` at the top of
   `app/app.config.ts` (the only place it lives) and flows into `extra.eas.projectId`.
   The id is not a secret. Do not run `eas init` again.
4. **App Store Connect app record.** Done. Bundle ID **com.overcastly.huntclub** is
   registered. The App Store Connect app is *Hunt Club Mesh*, Apple ID **6843371519**.
   That number is `submit.production.ios.ascAppId` in `app/eas.json` (the `testflight`
   submit profile extends it). Apple Team ID **VTSPGBF47F** is `appleTeamId` alongside it.
5. **App Store Connect API key.** Users and Access → Integrations → App Store Connect API
   → generate a key with the **App Manager** role. Download the `.p8` file (offered only
   once) and note the **Key ID** and **Issuer ID**.
6. **First build, interactively.** From `app/`: `eas build -p ios --profile testflight`.
   Sign in with your Apple ID when asked and let EAS create the distribution certificate
   and provisioning profile. EAS stores them, so GitHub's builds reuse them. (This build
   is not submitted; the GitHub workflow submits from then on.)
7. **GitHub secrets.** Repo → Settings → Secrets and variables → Actions:
   - Secrets: `EXPO_TOKEN` (expo.dev → Account settings → Access tokens), `ASC_KEY_ID`,
     `ASC_ISSUER_ID`, `ASC_KEY_P8` (the whole contents of the `.p8` file).
   - Variable: `APPLE_TEAM_ID` (from step 1).

   Nothing secret goes in the repo. The committed identifiers are the EAS project id, the
   App Store Connect app id, and the Apple Team ID.
8. **Internal testers.** App Store Connect → the app → TestFlight → Internal Testing →
   create a group and add testers (they must be users on your App Store Connect team; up
   to 100). Internal testers get new builds without Beta App Review.

### Export compliance

The app uses only standard encryption (Meshtastic's AES channel encryption and HTTPS), so
the iOS config sets `ITSAppUsesNonExemptEncryption` to `false` (`app/app.config.ts`).
App Store Connect then doesn't ask the export-compliance question for each build. If
asked anyway, answer that the app uses only exempt, standard encryption.

## Building

- **From GitHub:** Actions → *Build iOS for TestFlight* → Run workflow. It builds on EAS
  (about 15–30 minutes) and submits to App Store Connect.
- **From your computer:** `eas build -p ios --profile testflight --auto-submit` in `app/`,
  with `ASC_KEY_PATH` (path to the `.p8`), `ASC_KEY_ID` and `ASC_ISSUER_ID` set in your
  shell: the submit profile reads the API key from them.

After submission, Apple processes the build (usually 5–30 minutes); it then appears in
TestFlight for the internal testers.

## Installing

On the iPhone, install **TestFlight** from the App Store, sign in with the Apple ID that
was added as a tester, and accept the invite (email or TestFlight app). Tap **Install**.
New builds show up there automatically.

Then pair the radio from the app: it asks for Bluetooth and location the first time.

## Crash reports (Sentry)

The app sends crash reports to Sentry (`app/src/crash/`). Without the settings below it builds
and runs exactly as before, with crash reporting off; the on-phone error log (Settings → About →
Error log, shared by the tester) works either way. One-time setup:

1. **Sentry org and project.** Sign up at sentry.io (the free Developer plan is enough),
   create an organization, then a project with the **React Native** platform. Note the
   organization and project slugs.
2. **DSN.** Project → Settings → Client Keys (DSN): copy the DSN. It is not a secret (it ships
   inside the app) but keep it out of the repo.
3. **Auth token** (source maps and debug symbols, so crashes show file and line). Settings →
   Developer Settings → Organization Tokens → create one (scopes `project:releases` and
   `org:read` are what the upload needs). Shown once.
4. **EAS environment variables** (expo.dev → the project → Environment variables, environment
   **production**, which the `testflight` and `production` profiles build with):
   - `EXPO_PUBLIC_SENTRY_DSN` = the DSN, visibility **Sensitive** (it is compiled into the app).
   - `SENTRY_AUTH_TOKEN` = the token, visibility **Secret**.
   - `SENTRY_ORG` and `SENTRY_PROJECT` = the slugs, visibility **Plain text**.

   Or from `app/`: `eas env:create --environment production --name SENTRY_AUTH_TOKEN --value … --visibility secret`
   (and the same for the others). Builds without `SENTRY_AUTH_TOKEN` skip the upload instead of
   failing (`sentryPlugin` in `app/app.config.ts`).
5. **GitHub.** Nothing to add: the *Build iOS for TestFlight* workflow builds on EAS, which reads
   the variables above. (Only a `--local` build on a runner would need them as GitHub secrets.)
6. **Server-side privacy settings** (Project → Settings → Security & Privacy), to back up the
   app's own scrubbing (`app/src/crash/scrub.ts`), which cannot reach native crash events:
   - **Data Scrubber** on, **Use Default Scrubbers** on.
   - **Prevent Storing of IP Addresses** on.
   - **Additional Sensitive Fields**: `psk`, `key`, `token`, `invite`, `join`, `qr`, `body`,
     `text`, `lat`, `lon`, `latitude`, `longitude`.
   - **Advanced Data Scrubbing**: a rule that masks the regex `-?\d{1,3}\.\d{4,}` (coordinates)
     in `$string`.

What is sent: the error, its stack and module, device model and OS, app version and build. Not
sent: user ids, install or device IDs, IP, device name, screenshots, view hierarchy, console or
network breadcrumbs, native automatic breadcrumbs (taps, screens, app and system events),
performance traces, replays or session pings. Once crash reporting has started, native crash
reports name one fixed user, `anonymous`, the same on every phone (`CRASH_REPORT_USER` in
`app/src/crash/sentry.ts`), so the native SDKs don't add their per-install ID; a native crash in
the first moments of launch, before that, may still carry it (`docs/PLAY_DATA_SAFETY.md` TO
CONFIRM 2). Hunters can turn it off in Settings → About →
Send crash reports. Free tier (Developer plan, verify current limits): one user, 5,000 errors a
month, 30-day retention; past the quota new events are dropped, never billed.

**Manual check before release, and after every `@sentry/react-native` upgrade** (it needs a
real native crash, so no test covers it; `docs/PLAY_DATA_SAFETY.md` TO CONFIRM 2). On a
`testflight` build (iOS) and a `preview` build (Android) with crash reports on, make two native
crashes with a temporary debug-only `Sentry.nativeCrash()` in a test build (never ship it):

1. **After start-up:** open the app, wait for the map, then trigger the crash.
2. **At launch:** trigger it on the first render, as early as the app can.

Reopen the app each time so the report is sent. In Sentry, open each event's JSON:

- `user` must be exactly `{"id": "anonymous"}` (no other id, no `ip_address`), and no other install
  or device ID may appear anywhere in it. The launch crash may show a different `user.id` (the
  per-install ID, the known gap): if it does, record it in TO CONFIRM 2, which then needs its
  decision (declare Device ID on both labels, or close the gap) before release.
- Breadcrumbs must hold only the app's own scrubbed ones: none from the native SDKs (categories
  `ui.lifecycle`, `app.lifecycle`, `device.event`, `device.orientation`, `touch`, `ui.click`).

If the after-start-up crash fails either check, crash reports carry a device ID or native data:
update the Play and iOS labels (TO CONFIRM 2) and fix it before release.

## Android

Unchanged: `eas build -p android --profile preview` builds an installable APK, after
steps 2 and 3 above (no Apple steps). The `preview` profile is for Android only; iOS
builds use `testflight`.
