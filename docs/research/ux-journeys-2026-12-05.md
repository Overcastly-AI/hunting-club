# Hunt Club Mesh: user journeys audit (2026-12-05)

This was a read-only audit of `origin/main` at 7e1d3a7 (#204 merged; #205 not merged yet). The tree was extracted to the scratchpad, so the repo was not changed. I also read the in-progress worktrees `party-tab-scan` and `club-map-move-delete` (both uncommitted) and the branch `club-signin-sync` (#205) so I don't re-report what they fix.

File paths are relative to the repo root. Line numbers are from `origin/main`.

Known issues that this report does not count as new findings: the Club QR code being web-only, the missing scan button after setup (`party-tab-scan`), the editor hidden by a club that never synced (#205), the false "Location is off" (#204), and the web editor delete/redraw/move bugs (`club-map-move-delete`).

Ratings: **Good** (found in 1 to 2 taps, explains its gates), **Fair** (findable, but with friction or unclear copy), **Poor** (hidden, a dead end, or a silent gate), **Missing** (in SPEC, not built or unreachable).

---

## 1. Journey table

### App (iOS and Android: the same code paths; platform differences are noted)

| Feature | Entry point(s) | Steps from launch | Gates | What a blocked user sees | Rating |
|---|---|---|---|---|---|
| Onboarding | First launch, redirected by `app/(tabs)/_layout.tsx:36` | Welcome → Pair → Party → Name → Permissions → Map download → Map | Shown once (`markOnboarded`) | n/a | Fair. The party copy says "Party tab", but the tab is "Club" (being fixed in `party-tab-scan`) |
| Pair radio | Onboarding step 2; Club tab → Your radio → Pair your radio | 2 taps | Bluetooth permission, Bluetooth on | Bluetooth off: an alert with "Open Bluetooth settings". **Permission denied with "Not now": nothing on screen** (`radio/ui/PairRadioScreen.tsx:133-137` handles only `bluetoothOff`) | Fair |
| Start a party | **Onboarding only** (`party/PartyStep.tsx:102`) | n/a after onboarding | Radio paired | If pairing was skipped in onboarding: "Pair your radio first…". **After onboarding there is no way to start a party anywhere** | Poor |
| Join a party (scan) | Onboarding; Club tab "Scan a QR code" (in progress, `party-tab-scan`) | Club tab → Scan | Radio, camera | In progress | (in progress) |
| Party QR code | Club tab, only while in a party (`party/PartyQr.tsx:25`) | Club tab, scroll | In a party, party not full | **With no party, the group is silently missing**; a full party says so | Poor |
| Party members (radio status, battery) | **None** | n/a | n/a | Not built (SPEC Screens 4) | Missing |
| Leave party | **None** (`PartyService.leave()` at `packages/core/src/partyService.ts:225` is never called by the app) | n/a | n/a | Scanning another party will say "already in a party" (`party-tab-scan` copy), a dead end | Missing |
| Club join (QR) | Onboarding scan; deep link `huntclub://join`; Club tab scan (in progress) | Scan → Join club form → Join → Sign in to finish | None offline; sign-in to finish | Title "Join club" does not name the club. `join()` has no error handling (`club/JoinClubScreen.tsx`, `onJoin={(p) => void join(url, p).then(...)}`) | Fair |
| Club sign-in / sync | Club tab → Club account → Sign in; "Update club info" | 2 taps + email code | Cloud configured, online | Offline sync: "Could not reach the club service. Your club still works on the radio." (good) | Good (after #205) |
| Check in | Map sheet "Check In" → `/check-in` | 1 tap + choose mode + slide | **Radio paired** | "Connect your radio to check in…" as the slider's disabled reason, **with no button to pair** (`checkin/CheckInScreen.tsx:34,126-127`) | Fair (dead end with no radio) |
| Change mode | Map sheet half detent → "Change spot" | Drag the sheet up → tap | Checked in | The sheet says "Change spot" (`map/components/MapBottomSheet.tsx:118`), but the screen says "Change mode" / "Slide to change mode" (`CheckInScreen.tsx:56,171`); "spot" is wrong for a hunter on the move | Fair |
| Check out | Map sheet "Check Out" | 1 tap + slide | Radio | n/a | Good |
| Ask for a Hand | Map sheet peek: icon-only gold hand (`MapBottomSheet.tsx:98-106`) | 1 tap + slide | Radio | "Connect your radio to ask for a hand." with no pair action (`safety/components/AskForHandSheet.tsx:58`). **With no party it says "Pings your party" although nobody will receive it** | Fair; safety reach is Poor (finding S1) |
| Incoming Ask for a Hand / overdue / Still out? | `SafetyLayer` over the tabs | n/a | **App in the foreground** | **Nothing while the phone is locked or the app is in the background: no local notification is ever posted** | Poor (Critical) |
| Chat (party / club / direct) | Chat tab | 1 tap | Radio | Info alert "Connect your radio to chat…" with no pair action (`chat/ChatScreen.tsx:39,149`). **No unread badge anywhere** | Fair |
| Shared shapes (DM) | Chat → Direct → person → Share on map → 4 options | 4 taps | Radio, in a DM | Button disabled with no radio | Fair (deep, but SPEC puts it in DMs only) |
| Map layers | Map → right stack, top icon (icon only, labelled for screen readers) | 1 tap | none | n/a | Fair |
| Offline map download (free) | Onboarding step 6; Map → Layers → Saved on this phone → "Download the map for this area" | 3 taps | Online, location for onboarding | Empty "No areas saved yet…" inside Layers only. **The map never says "this area isn't saved" when you're looking at it** | Fair |
| Club map pack | Downloads automatically on sync; listed as "Club map" in Layers → Saved on this phone | 0 taps (automatic) | Signed in, plan, built pack | Web copy says members "download it in the app, under Map packs" (`web/src/pages/MapPacks.tsx:285`), but there is no such screen | Fair |
| Wind, scent cone, sunrise and sunset | Map pill (tap for the card); You marker | 1 tap | **Phone location fix** | **On launch the map sits on the continental US (`map/MapScreen.tsx:139`). `you` stays null until Find me is tapped (`map/useYourLocation.ts`, `MapScreen.tsx:200`), so there's no You marker or scent cone. For a free user, sunrise and sunset need zoom ≥ 8 (`MapScreen.tsx:218`)**. A club user gets the property fitted | Poor (free / on the move) |
| Mesh status | Map pill dot + card | 1 tap | none | Card text only; SPEC says "tapping it opens radio details". There is no link to radio or pairing (`map/components/MapPill.tsx:88-97`) | Fair |
| Out now (who's out) | Map sheet half detent | Drag up | none | Rows can't be tapped: no "show on map", no "message" (`MapBottomSheet.tsx:186-206`) | Fair |
| Harvest log | Map sheet half → Log a harvest; Club tab → My harvests → Log a harvest | 2 taps | none (offline, local) | n/a | Good |
| Club map editor (app) | Club tab → club rows → Edit club map | 2 taps | Admin AND features on (`club/ClubSection.tsx:132`) | Lapsed: "Club features are paused…" (good). **Not yet synced: hidden silently** (`synced && !featuresOn` is false, `ClubSection.tsx:127`) | Fair (after #205) |
| Club QR / invites in the app | **None** (known) | n/a | n/a | Club tab says "Scan your Club QR code" to everyone; admins get no pointer to where invites are made. **The app never links to the web admin** | Poor |
| Club roster / search in the app | **None** | n/a | n/a | SPEC Screens 4: search for stands, areas, members and pins plus a member list. Not built | Missing |
| Clubhouse board | Route `/board` exists (`app/board.tsx`), but **no in-app entry point anywhere** (only the screenshot mode reaches it) | Unreachable | Club entitlement | Its own gate copy says "Ask your club admin to sign this tablet in", but the board has no sign-in or way back | Missing (unreachable) |
| Settings: theme, name, legal, 911 note | Club tab | scroll | none | n/a | Good |
| Settings: location sharing, text size, red-light night mode, Advanced radio | **None** (grep finds no "Advanced", night mode or sharing toggle in `app/src`) | n/a | n/a | SPEC Screens 4 and Milestone 3 ("Advanced settings screen"). `docs/SITE_BRIEF.md:169` already flags night mode as unverified | Missing |

### Web admin (desktop and phone width; `web/src/shell/routes.tsx`)

| Feature | Entry point(s) | Steps | Gates | What a blocked user sees | Rating |
|---|---|---|---|---|---|
| Sign in / create club | `/app/` → sign-in → My club "Create club" | email code + form | Cognito | NoClub states point to Create club (good) | Good |
| My club map, Today, Needs you | Home (`#/club`) | 0 | Signed in | Member gets `MAP_EMPTY`; admin gets drawing | Good (editor bugs in progress) |
| Invites / Club QR | Roster → Invite members → choose days → Create invite link | 3 clicks (phone: More? no, Roster is a tab) | Admin (server side) | **The button isn't role-gated: a member gets "Could not make the invite. Try again."** (`web/src/pages/Roster.tsx:123-133,280-310`). QR is 136 px inside a 160 px white box; no full screen or print view; made invites aren't listed again | Fair |
| Roster roles / remove member | **None** (`web/src/api/types.ts` has no role or remove method; `packages/club-data` has `removeMember`) | n/a | n/a | Not built | Missing |
| Guest passes | **None** (invites are always `role: 'member'`, `Roster.tsx:285`) | n/a | n/a | Needs you promises "Billing, guest passes, invites…" (`web/src/pages/MyClub.tsx:270`) | Missing |
| Reset club key | **None** (web or app) | n/a | n/a | SPEC "Reset club key"; not built | Missing |
| Overdue grace minutes | Read-only on My club (`MyClub.tsx:236-239,297`) | n/a | n/a | Admin can't set it (SPEC: "club: admin-set") | Missing |
| Stands and areas | Tab "Stands" | 1 | Admin to edit | Member read-only | Good |
| Harvests (reports) | Tab | 1 | Club | Empty state explains the app | Good |
| Map packs | Phone: More → Map packs | 2 | Plan, property line | `needsLine` / `needsPlan` explain (good) | Good |
| Billing | Phone: More → Billing | 2 | Admin | Not role-gated (same pattern as invites); unverified | Fair |

---

## 2. Findings ranked by severity

### Critical

**S1. Ask for a Hand, overdue and "Still out?" never reach a locked phone.**
- The app asks for "Alerts" in onboarding with the promise "Hunt Club shows an alert … even if the app is in the background" (`app/src/permissions/notifications.ts:17-18`).
- No code calls `scheduleNotificationAsync` or any other notification API. `grep` finds `expo-notifications` only in the permission helper.
- `SafetyLayer` is an in-app overlay (`app/(tabs)/_layout.tsx` renders `<SafetyLayer />`).
- The radio link stays alive in the background: the Android foreground service and iOS BLE restoration (#183). So messages arrive and are kept, but the hunter in a tree stand with the phone in a pocket is never told.
- *Improvement:* post a local notification for an incoming Ask for a Hand, an overdue alert, and the hunter's own "Still out?", from the same SafetyKeeper events the overlay uses.
  - Gold hand wording from `safety/wording.ts`: "Dale asked for a hand · 0.4 mi NE". Never "Emergency" or "SOS", and no siren sound: the default sound plus one vibration pattern.
  - On Android, use a dedicated "Asks for a hand" notification channel at high importance.
  - On iOS, use a time-sensitive interruption level only if the owner approves (see O5).
  - Tapping the notification opens the alert screen.
  - Chat texts get a quiet notification (party and DM only, not the whole club).

**S2. A free hunter with no party checks in on whatever channel the radio already has.**
- `RadioServices` uses `PRIMARY_CHANNEL` for the party (`app/src/radio/RadioServices.ts:229-232`) and only reprovisions for clubs or hidden club channels (`:328-364`).
- A hunter who taps "Set up later" on the party step (`PartyStep.tsx:114-119`) and then checks in sends CheckIn, positions and Ask for a Hand on the radio's existing primary channel. On a stock radio that's the public default channel, so anyone in range on a stock client can see them.
- The check-in screen meanwhile says "so your party can see you", and Ask for a Hand says "Pings your party".
- It breaks SPEC Privacy ("encrypted with the party or club key"). It's also a safety false promise: nobody you know receives the request.
- *Improvement:* when there's no party and no club, Check In and Ask for a Hand show a plain gate: "You're not in a party yet. Start one or scan a friend's Party QR code." There are two buttons: Start a party, and Scan.
  - An option "Hunt on my own" would put a private Solo channel on the radio. Core already has it: `generatePartyChannelSet({ name: SOLO_CHANNEL_NAME })` in `partyService.ts:244,289`.
  - Ask for a Hand copy in that state: "Nobody is in your party yet, so nobody would get this." plus the 911 note from `SAFETY_NOTE`, as plain text, not styled as an alarm.
  - This changes radio behaviour, so the owner must confirm (O2). It also needs a check on a real radio to confirm the default channel.

### High

**H1. The Clubhouse board can't be opened.**
- `app/src/app/board.tsx` exists, but nothing navigates to `/board`. A grep of `router.push`, `navigate` and `href` finds no entry, and `_layout.tsx:65` only sets the orientation.
- Its locked state tells people to "sign this tablet in", but the board has no sign-in and no way back.
- *Improvement:* add a Club tab row for signed-in club members on a tablet-width screen (and on any phone too, under the club's rows): "Use as clubhouse board", with the detail "Shows who's out on a wall tablet".
  - In Board mode, add an "Exit board" control with a long press or slide, so a passer-by can't leave it by accident.
  - The locked state gets a "Sign in" button to `/sign-in`.

**H2. The party lifecycle exists only in onboarding.**
- You can't start a party after onboarding (`PartyStep.tsx:102` is the only `create()` call).
- You can't leave one (`leave()` is unused).
- You can't see members or their battery (SPEC Screens 4).
- The Party QR group just disappears when you're not in a party (`PartyQr.tsx:25`), with no hint.
- With `party-tab-scan`, scanning a second party will say "You are already in a party, so this phone cannot join another one", a dead end with no Leave.
- *Improvement:* replace `PartyQr` with a Party group on the Club tab:
  - With no party: "Start a party" and "Scan a QR code".
  - In a party: up to 3 member rows (initials ring, name, "Radio heard 2 min ago", "Battery 64%"), the Party QR code, then "Leave party" with slide-to-confirm and the copy "Your radio moves to a private channel only you use." (shown in plain words, with no mention of channels: "Your radio stops hearing this party.").
  - "Already in a party" offers "Leave and join this one".

**H3. The free Map tab opens on the whole United States with no "you".**
- It opens on `CONTINENTAL_US_VIEW` (`MapScreen.tsx:139`), and `you` is set only after Find me (`useYourLocation.ts` adds its listener only inside `locate()`).
- So a free hunter, or anyone without a property, sees no orange dot, no scent cone, and no sunrise or sunset (`MapScreen.tsx:218` needs zoom ≥ 8) until they find and tap an unlabelled icon.
- *Improvement:* on mount, if location permission is already granted (never prompt), start the listener. With no property, open on the newest downloaded area's bounds, else fly to the first fix at `CENTER_ON_ME_ZOOM`.
  - Remember the last camera view on the phone.
  - This works offline with no backend calls, and it doesn't share location, because it's phone-only. The CLAUDE.md "shared only while checked in" rule is about the mesh.

**H4. No-radio states are dead ends on Check In, Ask for a Hand and Chat.**
- Each says "Connect your radio…" with no action (`CheckInScreen.tsx:34`, `AskForHandSheet.tsx:58`, `ChatScreen.tsx:149`).
- The only way to pair is Club tab → Your radio → Pair your radio.
- The map pill's "No radio connected" doesn't link there either (`MapPill.tsx:88-97`).
- *Improvement:* add one shared `NeedsRadio` block (`app/src/radio/ui/NeedsRadio.tsx`): the reason plus a 52 px "Pair your radio" button to `PAIR_RADIO_ROUTE`. Use it in all three places and in the pill card's mesh row (SPEC: "tapping it opens radio details").
  - When a radio is paired but out of reach, show "Radio out of reach. Reconnecting…" from `radioCopy.link` instead of "Connect".

**H5. The app never points admins to the web admin, and members can't find the roster or search.**
- `ClubSection.tsx` has no invite row, no web admin link and no member list.
- `grep` finds no admin URL or `openURL` in the app.
- The admin who owns the club on the phone has no clue that invites, roster, billing and map packs live at the web admin. That's the root of the owner's "couldn't find the club QR".
- *Improvement:* for admins, under the club header, add the following:
  - An "Invite hunters" row. Either show the Club QR code in the app (SPEC Screens 4 and SPEC Clubs step 3 say the app does; see O3), or, until decided, link to "Open club admin on the web" with the detail "Roster, invites, billing and map packs". Use `WEB_DOMAINS` from `@huntclub/shared`, so there's one source.
  - For everyone in a club: a "Members" row listing the synced roster with radio heard and battery (from the mesh node info), and a search field over stands, areas, members and pins (SPEC: "search lives here, not on the map").

**H6. Club management features SPEC lists are missing from the web admin.**
- Guest passes are missing: invites are hard-coded `role: 'member'` (`Roster.tsx:285`), yet Needs you promises "guest passes" (`MyClub.tsx:270`).
- Changing a role or removing a member is missing.
- Reset club key is missing (SPEC "Reset club key").
- The overdue grace minutes are read-only (`MyClub.tsx:297`; SPEC: "club: admin-set").
- An admin who loses a phone or kicks a member has no way to lock them out of the radio traffic.
- *Improvement:* see WP8. On Roster:
  - Each row gets a "Change role" menu and a Remove action (behind an AlertDialog).
  - The invite dialog gets a "Who is this for?" choice: Member, or Guest for 1, 3 or 7 days (guest = SPEC "Guests expire").
  - A "Club radio" settings section has "Reset club radio key", with a two-step confirm that says what happens: "Every member scans the new Club QR code. Old radios stop hearing the club." The phrase "radio key" is admin-only.
  - A setting for "Overdue alert: sunset plus [30] min".

### Medium

**M1. Ask for a Hand and the map controls have no word label.**
- Ask for a Hand is a 48 px icon square (`MapBottomSheet.tsx:98-106`, `size="icon-action"` hides the label, `app/src/ui/button.tsx:77,196`). Layers and Find me are icon-only too (`MapControls.tsx:51-52`).
- SPEC product rule 6 and Accessibility say "a word label on every control". The users are 50 to 75 years old, at dawn, in gloves.
- `docs/design/decisions.md:62` lists it under "Not decisions, but flagged", so it was never decided.
- *Improvement:* needs owner decision O1. The proposal is a 2-line label under the hand ("Ask for / a Hand", 13 px) inside the same 48 px wide cell, raising the peek by about 16 px. Alternatively, the label could show at the half detent only.

**M2. The sheet says "Change spot", but the screen says "Change mode".**
- `MapBottomSheet.tsx:118` against `CheckInScreen.tsx:56,171`. "Spot" misreads for a hunter on the move or at a stand. The design skill says one action keeps one name.
- *Improvement:* rename the row "Change mode" with the detail "Stand, spot, area or on the move". Use one exported constant shared by both screens.

**M3. No unread indicator for chat.**
- There's no `tabBarBadge` anywhere. A party text while you're on the Map tab is invisible.
- *Improvement:* show an unread count on the Chat tab with the `alert` token (SPEC reserves red for "unread badge"), counted per conversation in `chatStore`, cleared when the conversation is shown. Pair it with S1's quiet notification.

**M4. "Out now" rows can't be tapped.**
- `MapBottomSheet.tsx:191-203` has no `onPress`.
- *Improvement:* tapping a row flies the map to that hunter (as the nearest-stand row does) and offers "Message Dale" in the DM.

**M5. A member sees "Invite members" on the web and gets a generic error.**
- `Roster.tsx:123-133` isn't gated on role. `getClubChannelSet` is admin-only, so the result is "Could not make the invite. Try again."
- *Improvement:* hide the button for non-admins and show the line "Only club admins can invite members." Check Billing the same way.

**M6. The map never warns that the area on screen isn't saved for offline use.**
- *Improvement:* when the view center isn't inside any finished pack or the club pack, and zoom is ≥ 12, show a one-line footer hint "Not saved for no-signal use" with a "Save this area" button that opens the existing `DownloadAreaSheet`. Use the same rule as `isOfflineReady` in `LayersSheet`, kept in one shared helper.

**M7. Join club screen.**
- The title is a generic "Join club", although the link carries the club name (`packages/mesh/src/codec/channelUrl.ts:158-161,195`).
- `join()` has no error state.
- *Improvement:* title "Join Oak Ridge Hunt Club". Show a warning alert with "Try again" on failure.

**M8. Bluetooth permission journey.**
- Tapping "Not now" or denying leaves the pair screen unchanged, because the `denied` readiness isn't shown (`PairRadioScreen.tsx:133-137`).
- On iOS the explain dialog repeats every app session (`permissions/bluetooth.ts`: `isGranted` is undefined on iOS, and `grantedThisSession` resets).
- iPhone users read Android wording ("Android may call this 'Nearby devices'…", `bluetooth.ts:23`).
- *Improvement:* add an Alert for `denied` with "Open Settings".
  - On iOS, check `BleManager.checkState() !== Unauthorized` before explaining.
  - Write the copy per platform: one `PermissionCopy` per OS, from the same object.

**M9. Missing settings: location sharing, text size, red-light night mode, Advanced radio settings.**
- SPEC Screens 4, Milestone 3 and Accessibility. The site brief already doubts night mode.
- *Improvement:* see WP7. Advanced (radio name, firmware, region, preset, channels shown read-only, "Forget and re-pair") sits behind a row titled "Advanced radio settings" at the bottom of Your radio, so members never see channel words outside it.
- Red-light mode is a third theme (`themes` in `@huntclub/design`), built from tokens and checked by the contrast test.

**M10. Web copy disagrees with the app.**
- The web says members download the club pack "under Map packs" (`MapPacks.tsx:285`). The app has no such screen: the pack downloads on sync and shows as "Club map" in Layers → Saved on this phone.
- *Improvement:* "Members' phones download it the next time they open the app with signal. It shows under Layers → Saved on this phone." Put it in shared copy next to `CLUB_MAP_TITLE`.

### Low

**L1. The Direct list shows every node the radio ever heard, as hex ids for unnamed nodes.**
- `ChatScreen.tsx:117-123`; names fall back to `!a1b2c3`.
- In a free party, strangers on the mesh appear as people to message (O6).
- *Improvement:* list party or club members first. Put "Other radios nearby" in a folded group, labelled by name or "Unnamed radio".

**L2. The club QR on the web is small, can't be printed, and made invites aren't listed again.**
- `Roster.tsx` (w-40). Clubs replace a paper sign-in sheet, and a QR on the clubhouse wall is the natural use.
- *Improvement:* add "Show full screen" (QR at 320 px or more on white) and "Print for the clubhouse" (a print stylesheet with the club name, the QR, "Scan with your phone camera to join" and the expiry). List active invites using `listInvites`.

**L3. An admin's club that hasn't synced hides "Edit club map" with no note.**
- `ClubSection.tsx:127,132`. #205 makes it rare.
- *Improvement:* when `!synced` show "Update club info to load the club map." with the sync row highlighted.

**L4. The web invite dialog says "its radio channel".**
- `Roster.tsx` dialog description, admin-facing. It's borderline against "members never see channels".
- *Improvement:* "It adds them to the club and sets up their radio."

Checked and fine:
- No legal shooting hours anywhere.
- Ask for a Hand is gold, never red, and 911 appears only in `SAFETY_NOTE`.
- Free users never call the backend: `ClubProvider.sync` returns early when not signed in (`club/ClubProvider.tsx:219`). Weather goes to NWS, not our backend.
- Tap targets are 48 px (`sizes.minTapTarget`), and the text floor is 13 with body 16 (`packages/design/src/ui.ts:169-208`).
- Stands are optional in check-in.

---

## 3. Work packages

Each package is PR-sized. Packages are grouped so their files don't overlap where possible. **Branch overlap** names the in-progress branch a package must wait for.

### WP1: Safety alerts and chat unread outside the app (S1, M3)
- **Files:** new `app/src/safety/notify.ts`; `app/src/safety/SafetyLayer.tsx`; `app/src/safety/wording.ts` (notification wording, from one source); `app/src/permissions/notifications.ts` (Android channel setup); `app/src/chat/chatStore.ts` (unread counts); `app/src/navigation/tabs.ts` and `app/src/app/(tabs)/_layout.tsx` (badge); `app/app.config.ts` (notification plugin config, if needed).
- **Acceptance tests:**
  - With the jest fake for `expo-notifications`, an incoming HelpRequest while `AppState` is `background` schedules exactly one notification whose title contains the sender and "asked for a hand", never "SOS", "Emergency" or "911".
  - The same goes for an overdue alert and "Still out?".
  - A restored alert (#184) does not notify twice.
  - The Chat tab badge shows 2 after two party texts, and clears when the Party segment is shown.
  - The badge uses the `alert` token.
  - Device check: iOS locked phone and Android Doze both notify.
- **Branch overlap:** none (`party-tab-scan` touches only `navigation/__tests__/tabTitles.test.tsx`; keep the edit there trivial).
- **Owner:** O5 (sound and iOS time-sensitive).

### WP2: Party on the Club tab: start, members, leave (H2)
- **Files:** `app/src/party/PartyQr.tsx` → `app/src/party/PartySection.tsx`; `app/src/party/copy.ts`; `app/src/party/usePartyView.ts`; `app/src/app/(tabs)/party.tsx`; `app/src/party/usePartyScan.tsx` ("Leave and join this one").
- **Acceptance tests:**
  - With no party: the Club tab shows Start a party, and Scan, and creating a party shows the QR.
  - In a party of 2: one member row with name, heard time and battery.
  - Leave party needs a slide; afterwards `PartyService.current` is null, the radio is reprovisioned to Solo (fake transport asserts the channel write), and the QR group returns to the Start state.
  - Scanning while in a party offers "Leave and join this one".
  - No copy contains "channel" or "key".
- **Branch overlap:** **`party-tab-scan`** (`party/copy.ts`, `(tabs)/party.tsx`, `usePartyScan.tsx`). Start after it merges.

### WP3: No dead ends without a radio or a party (H4, S2, M8)
- **Files:** new `app/src/radio/ui/NeedsRadio.tsx`; `app/src/checkin/CheckInScreen.tsx`; `app/src/safety/components/AskForHandSheet.tsx`; `app/src/chat/ChatScreen.tsx`; `app/src/radio/ui/PairRadioScreen.tsx`; `app/src/permissions/bluetooth.ts`; `app/src/radio/copy.ts`; Solo provisioning (if O2 is approved): `app/src/radio/RadioServices.ts` plus `packages/core/src/partyService.ts` (`ensurePrivate()`, reusing `reprovision`).
- **Acceptance tests:**
  - With no radio, each of Check In, Ask for a Hand and Chat renders a "Pair your radio" button that pushes `/pair-radio`.
  - With a radio but no party or club, Check In shows the party gate, not the slider.
  - Ask for a Hand shows "Nobody is in your party yet…" plus `SAFETY_NOTE`, with no red tokens (style test).
  - The Bluetooth `denied` state renders an Alert with Open Settings.
  - The iOS permission explainer isn't shown when the state is already authorized (fake BleManager).
  - Copy snapshot per platform.
- **Branch overlap:** `club-signin-sync` (#205) touches `RadioServices.ts`, so rebase after #205. Keep the Solo change in `partyService.ts` if possible.

### WP4: Map tab opens on you, with honest field hints (H3, M2, M4, M6, mesh row → radio)
- **Files:** `app/src/map/MapScreen.tsx`; `app/src/map/useYourLocation.ts`; `app/src/map/components/MapBottomSheet.tsx`; `app/src/map/components/MapPill.tsx`; `app/src/map/offline.ts` (the shared "is this view saved" helper); `app/src/checkin/CheckInScreen.tsx`. Only the shared `CHANGE_MODE` constant moves; coordinate with WP3 or put it in `checkin/modes.ts`.
- **Acceptance tests:**
  - With permission granted and no property, the camera flies to the first fix. With a saved area and no fix, it opens on that area. It never prompts for permission on mount.
  - The You marker renders without tapping Find me.
  - The sheet row reads "Change mode" and matches the Check In screen constant.
  - Tapping an Out now row calls `flyTo` on that hunter.
  - With the view outside every pack, the footer shows "Not saved for no-signal use" with "Save this area", which opens `DownloadAreaSheet`.
  - The pill card's mesh row with no radio has "Pair your radio".
  - Coverage budget test (`mapChrome`) still ≤ 25% at rest.
- **Branch overlap:** none (`club-map-move-delete` touches `packages/design/src/mapChrome.ts`; don't change mapChrome here, or rebase after).

### WP5: Club tab signposts: invite, web admin, members, search, board (H1, H5, M7, L3)
- **Files:** `app/src/club/ClubSection.tsx`; `app/src/club/copy.ts`; `app/src/club/JoinClubScreen.tsx`; new `app/src/club/MembersScreen.tsx` with route `app/src/app/members.tsx`; `app/src/board/BoardScreen.tsx` (exit and sign-in); new route entry row; `packages/shared` web URL constant (reuse `WEB_DOMAINS`).
- **Acceptance tests:**
  - An admin sees "Invite hunters" and "Open club admin on the web". A member sees neither.
  - "Members" lists the synced roster, and search filters stands, areas and members offline.
  - "Use as clubhouse board" navigates to `/board`. Exit needs a long press and returns to the Club tab. The locked board has Sign in.
  - The Join screen title includes the club name from the link, and a rejected join shows a warning with Try again.
  - An admin whose club hasn't synced sees "Update club info to load the club map."
- **Branch overlap:** **`party-tab-scan`** (`club/copy.ts`, `JoinClubScreen.tsx`) and **`club-signin-sync`** (`ClubSection.tsx`). Start after both merge.
- **Owner:** O3 (Club QR in the app), O4 (board entry and exit).

### WP6: Web admin invites and copy (M5, M10, L2, L4)
- **Files:** `web/src/pages/Roster.tsx`; `packages/shared/src/needsYou.ts` (a new "Invite your first hunters" to-do when the roster has 1 member and no live invite, action `roster`); `web/src/pages/MapPacks.tsx`; a print stylesheet under `web/src` (tokens only).
- **Acceptance tests:**
  - A member doesn't see Invite members and sees "Only club admins can invite members."
  - An admin with a 1-person roster sees the new Needs you item linking to `#/roster`.
  - "Show full screen" renders the QR at 320 px or more.
  - The print view has the club name, QR and expiry (Playwright at 390 px and 1280 px).
  - Active invites are listed from `listInvites`.
  - MapPacks copy matches the shared app wording.
  - The CSP check passes.
- **Branch overlap:** none (`club-map-move-delete` touches `MyClub.tsx` and `shellClub.ts`, which this package must not edit; Needs you actions already route through `ACTION_PAGES`).

### WP7: Settings: Advanced radio, red-light, text size, location sharing (M9)
- **Files:** `app/src/settings/` (new `AdvancedRadioScreen.tsx`, `NightModeSection.tsx`); route `app/src/app/advanced.tsx`; `packages/design/src/theme.ts` (red-light theme tokens plus the contrast test); `app/src/theme/`; `app/src/app/(tabs)/party.tsx` (one row).
- **Acceptance tests:**
  - Advanced shows region, preset and channel names read-only, and is the only screen whose copy contains "channel" (copy-scan test over `app/src/**/copy.ts`).
  - The red-light theme passes the contrast test at 4.5:1 and 3:1, and the Map tab renders in it.
  - Text size choice scales `uiText` up to 200% with map labels never under 13 px.
  - The location-sharing setting is described exactly as SPEC privacy says.
- **Branch overlap:** **`party-tab-scan`** (one line in `(tabs)/party.tsx`). Start after it merges.
- **Owner:** O7 (sharing toggle semantics).

### WP8: Web roster management, guest passes, key reset, grace minutes (H6)
- **Files:** `packages/club-data/src/*` (role update, `removeMember` exposure, key reset with `keyVersion`, `overdueGraceMinutes` update, with authz rules in `authz.ts` and DynamoDB Local tests); `infra` Lambda routes; `web/src/api/types.ts` and its client; `web/src/pages/Roster.tsx`; new `web/src/pages/ClubSettings.tsx` plus a `routes.tsx` entry; the app's `club/sync.ts` (pick up the new key version, then prompt "Scan the new Club QR code" for members).
- **Acceptance tests:**
  - Authz: only an active admin can change a role, remove a member, create a guest invite or reset the key. A member removing themselves is allowed.
  - A guest invite expires and the member is dropped by TTL.
  - Key reset bumps `keyVersion`, and a phone that syncs gets the new channel set (fake transport sees one channel write).
  - Changing the grace minutes changes "Overdue alert at sunset + N min" on My club and in the app's overdue note.
  - Playwright on phone-width Roster.
- **Branch overlap:** touches `Roster.tsx` (WP6), so run after WP6. `web/src/api/admin.ts` is touched by `club-signin-sync`, so rebase after #205.
- **Owner:** none needed beyond the open member-limit decision (SPEC Open decision 2) for guest counting.

Suggested order, with at most 2 workers at a time:
1. WP1 and WP4 (no overlap).
2. WP6 and WP3 (WP3 after #205).
3. After `party-tab-scan` merges: WP2, then WP5 and WP7.
4. WP8 last.

---

## 4. Needs an owner decision or a SPEC change (don't build without the owner)

- **O1.** Should Ask for a Hand and the map's Layers and Find me buttons get visible word labels?
  - SPEC rule 6 says every control has one. The redesign made them icon-only (`docs/design/decisions.md:62` flagged it but never decided).
  - The choice is a label under the icon (costs peek height and map coverage) or keeping icon-only.
- **O2.** When a free hunter has no party, should the app put a private "Solo" channel on their radio automatically? The alternative is to block check-in until they start or join a party.
  - Either way, the radio's existing (likely public) channel stops carrying their location (S2).
  - This changes radio behaviour and should be checked on a stock radio.
- **O3.** Should the app show the Club QR code to admins? SPEC Screens 4 and Clubs step 3 say the app generates it; today it is web-only. Also, which device creates the club key? SPEC says the admin's phone; the implementation reads it from the API on the web.
- **O4.** Board mode entry and exit:
  - Who can turn a device into the board (any club member, or admins only)?
  - Should leaving it need a PIN or a long press?
  - Should it be offered only on tablets?
- **O5.** Notification style for an incoming Ask for a Hand:
  - Sound: default, or a custom non-siren tone?
  - iOS time-sensitive or critical interruption? Critical alerts need an Apple entitlement and could read as 911-like.
  - Do chat texts notify at all?
- **O6.** Should the Direct chat list show radios that aren't in your party or club? This is a privacy question: strangers on the mesh are listed today.
- **O7.** What does the SPEC "location sharing" setting mean beyond "only while checked in"? For example, "Share only my stand, not my live position". It touches the protocol and the position-precision settings.
- **O8.** Can admin-only web copy say "radio channel" or "radio key"? The CLAUDE.md rule is for members; reset-key wording needs it.
- Still open from STATUS (not new): the `HelpResolved` message, switching radios mid-hunt, D1–D5, and member limits (SPEC Open decision 2, needed for guest passes in WP8).
