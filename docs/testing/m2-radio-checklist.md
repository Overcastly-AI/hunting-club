# Milestone 2: real-radio test checklist

For the owner, with two phones (ideally one iPhone and one Android) and two Meshtastic radios. Agents have no hardware, so everything below is untested on real radios.

## Before you start

- [ ] Install a development build on both phones (`eas build --profile development`, or `npx expo run:ios` / `npx expo run:android` on a dev machine). Expo Go can't load the Bluetooth module.
- [ ] Both radios run Meshtastic firmware 2.6 or newer, are charged, and share the same primary channel and region (for now, set them up once with the official Meshtastic app, then close that app completely: one phone per radio at a time).
- [ ] Note each radio's firmware version and whether it has a screen.

## 1. Pairing (each phone)

- [ ] Open the app, go to **Party** → **Pair your radio** → **Find radios**.
- [ ] Android 12+: the "Nearby devices" prompt appears with a plain reason. Android 11 or older: a location prompt appears instead. iPhone: the Bluetooth prompt shows our wording.
- [ ] Your radio appears in the list by name, with a word signal label (Strong / Good / Weak). Moving it farther away changes the label after **Search again**.
- [ ] Tap the radio. The phone asks for a PIN:
  - [ ] Radio with a screen: the PIN shown on the radio's screen works.
  - [ ] Radio without a screen: `123456` works.
- [ ] Status shows "Connected to your radio" with the radio's name, battery and software version.
- [ ] A wrong PIN shows "Could not connect. Check the PIN and try again." and does not loop.
- [ ] Close and reopen the app: it reconnects to the same radio on its own, without asking for the PIN again.

## 2. Texting with no cell service (the Milestone 2 acceptance test)

- [ ] Put both phones in airplane mode, then turn Bluetooth back on (airplane mode turns it off on some phones).
- [ ] On phone A, open the **Chat** tab (Party), type a message and tap **Send**.
- [ ] Phone B's Chat tab shows the message with the sender's name, their stand, spot or area (or "On the move") and the time.
- [ ] Phone A's line under the message changes from "Sending…" to "Delivered to 1 of 1" once phone B's receipt arrives. Write down how long it took.
- [ ] Reply from phone B with a quick reply ("Seeing deer"); phone A receives it.
- [ ] The counter under the text field counts down from 200 and Send is disabled past the limit.
- [ ] Try one message with an emoji or accented letters (é, ñ).

## 3. Reconnect after walking out of range

- [ ] With both phones texting, walk phone A away from its radio until the status shows "Radio out of reach. Reconnecting…". Note the distance.
- [ ] Walk back. The link comes back on its own within about 30 seconds, without the PIN, and texting works again.
- [ ] Turn the radio off and on: the app reconnects by itself.
- [ ] Turn the phone's Bluetooth off and on: the app reconnects quickly.
- [ ] Messages sent by phone B while A was disconnected: note whether they arrive after A reconnects.

## 4. Forget and re-pair

- [ ] In the phone's Bluetooth settings, forget/unpair the radio (leave the app's pairing in place). Return to the app: it should show "Your phone and radio need to pair again" with **Open Bluetooth settings**. Note how long it takes and what the app showed.
- [ ] **Forget this radio** in the app, then **Find radios** and pair again with the PIN: works.
- [ ] Android: if you ever see repeated connection failures (GATT 133), note whether the app recovered by itself or showed the re-pair hint.
- [ ] Open the official Meshtastic app while ours is connected: confirm only one app can hold the radio; note what our app shows, and that it reconnects when the official app is closed.
- [ ] Android 8 to 11 only: switch the phone's Location off and tap Find radios: the app says "Turn on Location to find radios" with Open Location settings, instead of finding nothing.

## 5. Background link

**Android**

- [ ] From pairing, or from opening the app with a remembered radio, a persistent notification "Radio link on" appears (before the link is up, while the app is on screen). Android 13+: the app asked for notification permission first (saying no is allowed; the link should still work).
- [ ] Turn the radio off, open the app, lock the phone, then turn the radio on: the link comes up with the phone locked, and a text from phone B arrives as a notification.
- [ ] Android 14+: revoke Nearby devices in Settings, open the app: no crash and no notification; allow it again and return to the app: the notification appears.
- [ ] Both: with a radio paired, turn Bluetooth (iPhone) or Nearby devices (Android) off for Hunt Club in Settings and open the app: the map's pill shows a warning mark, its card says "Bluetooth is off for Hunt Club" with Open Settings (never "Reconnecting…"). Allow it in Settings and come back: the radio links by itself.
- [ ] Lock the phone for 10 minutes. Send a text from phone B. Unlock phone A: the text is there, and the link never dropped.
- [ ] Screen off, timers: check in, lock the phone and leave it in a pocket for 20 minutes. Phone B sees your position keep updating, and a direct message to phone B sent with phone B out of range just before locking shows "Delivered" on unlock once phone B is back in range (the send queue, retries and location sharing kept running with the screen off).
- [ ] Screen off, overdue: in the field test's overdue run (docs/testing/field-test-plan.md, section 5), the overdue hunter's phone stays locked from sunset: "Still out?" arrives at sunset plus 30 minutes, and the others' overdue alert about 10 minutes later.
- [ ] Screen off, out of range: with the link up, lock the phone, walk the radio out of range (or turn it off) for 5 minutes, bring it back (or turn it on) and leave the phone locked: within a minute phone B's text arrives as a notification, without unlocking.
- [ ] Swipe the app away from recent apps: note whether the notification and the link stay up.
- [ ] **Forget this radio** removes the notification.
- [ ] Repeat with battery saver on.
- [ ] Onboarding shows "Screen off" with Allow in background: the app explains, then Android's own dialog asks to stop optimising battery for Hunt Club. Allow: the row reads Allowed. Deny: the app offers Settings (Battery, Unrestricted).
- [ ] With a radio paired and battery optimisation still on (Settings → Apps → Hunt Club → Battery → Optimised), the map's pill shows a warning mark and its card says "Battery saving may cut your radio link"; Allow in background fixes it and the warning goes on return.

**iPhone**

- [ ] Lock the phone for 10 minutes. Send a text from phone B. Unlock: the text is there.
- [ ] Put the app in the background (home screen), walk out of range and back: note whether it reconnected while in the background.
- [ ] Screen off, timers: check in, lock the phone and leave it in a pocket for 20 minutes. Phone B sees your position keep updating, and a direct message to phone B sent with phone B out of range just before locking shows "Delivered" on unlock once phone B is back in range.
- [ ] Screen off, out of range: with the link up, lock the phone, walk the radio out of range (or turn it off) for 5 minutes, bring it back (or turn it on) and leave the phone locked: within a minute phone B's text arrives as a notification, without unlocking.
- [ ] Force-quit the app (swipe up): expected to lose the link until reopened (iOS rule). Confirm it reconnects on reopening.

**Both: alerts off**

- [ ] Turn notifications off for Hunt Club in Settings and open the app: the map's pill shows a warning mark, and its card says "Alerts won’t reach a locked phone" with Open Settings. Turn them on and come back: the warning goes.
- [ ] iPhone: in Settings → Notifications → Hunt Club choose Deliver Quietly (or let a quiet trial start): the warning says alerts arrive quietly, and Allow alerts shows the app's explanation, then iOS's own prompt.

## Before publishing to Google Play (Android 14+)

- [ ] In Play Console → App content → **Foreground service permissions**, declare the `connectedDevice` type (`FOREGROUND_SERVICE_CONNECTED_DEVICE`). Use case: keeps the Bluetooth link to the user's LoRa radio open in the background so texts and Ask for a Hand alerts arrive with no cell service. Google asks for a short video showing the "Radio link on" notification while the app is in the background.
- [ ] Without this declaration, Play rejects the release; the service itself already declares the type in the app manifest.

## Report back

For each failed box, note the phone model and OS version, radio model and firmware, and what the screen said. Include rough distances for range tests.
