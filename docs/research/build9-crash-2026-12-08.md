# TestFlight 0.1.0 (9): "The app stopped" (audit, 2026-12-08)

Build 9 (2026-12-06 17:28 UTC, main at about c4233d5, before #262) showed the app-level crash
screen on the owner's iPhone. There is no error log or error code from the phone, so this is an
audit from the code. Branch `crash-hunt`.

## What can show "The app stopped"

`crashCopy.fallback.app` is drawn only by `RootErrorBoundary` (expo-router's boundary on the root
layout). Every route is inside `ScreensErrorBoundary`, which shows "This screen stopped". So the
error came from something above the screens, while it was drawing or in one of its effects:

- `RootLayout`: fonts, `SQLiteProvider` (an `onInit` failure, which is the migrations, is thrown
  in render).
- `AppProviders`: `ThemeProvider`, `ProfileProvider`, `ClubProvider`, `AppRadioProvider` /
  `RadioProvider`, and `OwnerSync` and `StandListSync`, which draw next to the screens and not
  inside them.

A throw in a timer, an event listener or a promise goes to React Native's global handler instead.
A fatal one closes the app, and an unhandled rejection is only a warning. Neither shows the crash
screen. I reproduced this in jest with a render error and an effect error in a Map tab under
expo-router: both show the screens fallback, never the app fallback.

## Most likely cause (confirmed crash path, medium-low confidence that it is the one)

**`RadioProvider`'s club reload effect threw an `AppCodecError` ("sender must be a non-zero
uint32").** `RadioProvider` hands every club reload to the live services in a `useEffect`
(`services.setClub`). When the reload carries `renumbered` (a sync gave a stand or area that the
phone made offline another mesh id), `CheckInController.renumber` sent our check-in again at once.
Right after launch the radio link exists, but the handshake is not done yet, so
`client.myNodeNum` is 0. The CheckIn then has `sender: 0`, and `encodeAppMessage` throws. The throw
is in a provider effect, so the root boundary catches it and shows "The app stopped".

When it happens: you are checked in at a club stand or area that was made or moved on this phone
offline (#226 move a stand, and the app's stand and area editing), and you open the app. The club
sync on open sends the queued edit, the club renumbers the place, and the radio is still
connecting. Reopen then works, because new services start from the same club and there is nothing
new to hand over. This matches a one-off crash screen with no other symptoms. It needs the owner
to have been checked in at a place made offline, which is why my confidence that it is *the* cause
is only medium-low. It is a real crash path in build 9 and on main, and it is fixed here.

I reproduced it in jest (`app/src/radio/__tests__/clubReload.test.tsx`, "a sync that renumbers our
stand before the radio is ready…"): the app is relaunched with the radio's handshake held, and a
renumbering reload follows. Without the fix it throws `AppCodecError: sender must be a non-zero
uint32` out of `RadioProvider`. With the fix, the check-in names the new id at once and is
announced under it when the radio is ready.

**Fix (at the source):** `CheckInController.renumber` with no node number yet updates the open
check-in in place and sends it once the radio is `ready` (`announceWhenReady`). Any later send
covers it, and `dispose()` stops the wait. `RadioServices.dispose` calls `checkIns.dispose()`.

## Other paths found and fixed

1. **Overdue alert in a timer with no node number** (`OverdueMonitor`). Another member's alert
   timer fired while our radio had no node number (relaunched with the radio off or out of range),
   which threw `AppCodecError` in a timer. That is a fatal error on the global handler, so the app
   closes; on iOS it is a SIGABRT, not the crash screen. Now the alert waits for `ready` and goes
   once (`whenLinked` / `sendUnsent`), and an alert heard from someone else meanwhile cancels it.
   Test: `packages/core/src/__tests__/overdue.test.ts` "with no radio link yet, the alert waits…".
2. **Kept safety state from older builds or damaged rows** (`SafetyKeeper.restore`). The snapshot
   was cast, not read. A part an older build left out, or one written by a newer shape (#262–#274
   added `replying`, `endedAt`, `responses`, `checkOuts`), could throw part-way through restore.
   Nothing more was then kept (no subscribe), or bad fields reached the screens: a `pin` without
   numbers on the map, `responses` that is not a list in the Ask for a Hand sheet, an unknown mode
   in `placeOf`. Now there is one tolerant shared reader, `parseSafetySnapshot` in
   `packages/core/src/safetyStore.ts`, which `SafetyKeeper` uses for every store:
   - Required fields are checked, and an entry that fails is dropped.
   - A damaged optional field reads as absent.
   - A check-in's placement is checked with the same `placementProblem` that check-in uses
     (extracted from `CheckInController.validate`).
   - A kept unsent HelpReply comes back only if it still encodes (new `isEncodable` in
     `@huntclub/mesh`, the codec's own check, not a copy).
   - Restore puts back what it read and always subscribes after (`try/finally`).

   Tests: `safetyStore.test.ts` "a kept snapshot read back…".

## Checked and ruled out (for build 9)

- **Map styles and the Map tab:** inside `ScreensErrorBoundary`, and #263 validates every style.
- **Migrations (`initDatabase`):** v20 to v23 are additive or rebuild tables with copied values,
  and their CHECK lists come from the same constants as before. There is no failing path on a
  database from builds 4 to 8.
- **`ThemeProvider`:** #259 swapped `resolveThemeName` for the shared `resolveTheme`, with the same
  logic.
- **`ProfileProvider` and `OwnerSync`:** the profile is null unless both name and initials are
  set, and `fitUtf8` is safe.
- **`ClubProvider`:** loads are async. A rejection is a warning, not the crash screen.
- **Hermes gaps:** no `structuredClone`, `Object.groupBy`, Set methods, iterator helpers or
  `Intl.*Format` beyond Hermes. `crypto.getRandomValues` (the mesh `defaultRandom`) is never
  reached in the app: `AppRadioProvider` injects `expo-crypto` into the client and every service.
- **Sentry init and the error log:** `startCrashReporting` reads a small file with try/catch, and
  `recordError` never throws.
- **Native modules:** expo-file-system `File.writeSync` and `textSync` exist (v58).
- **`setClubChannelSet`** throws for a party built without club channels. It is unreachable from
  the reload effect, because the club link key includes "channels" or "no-channels", so the
  services are rebuilt (and the old ones disposed) before the effect runs.

## Follow-ups

- Build 10 or later shows an error code and Share error log (#264). If the owner sees the screen
  again, the code and log will confirm or rule this out.
- An app-level jest smoke test of the real `RootLayout` (all providers, a seeded database) would
  catch provider errors earlier. I tried it during this audit and it passes; it is not added
  because it takes about 60 s.
