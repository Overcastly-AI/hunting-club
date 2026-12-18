# App Store privacy label (suggested answers)

Legal baseline M3, 2026-12-12. These are the answers to give in App Store Connect (App Privacy). The
iOS privacy manifest declares the same data types: `IOS_PRIVACY_MANIFEST` in `app/app.config.ts`.
Keep the two the same, and keep both true to the Privacy Policy (`packages/shared/src/copy/legalPrivacy.ts`).
The Google Play Data safety answers are in [PLAY_DATA_SAFETY.md](PLAY_DATA_SAFETY.md) and must agree with these.

Free hunters (no club) have no account, and nothing about them is stored on our servers. Everything
below is for club members, except crash data and location sent for the weather forecast.

**Tracking: No.** Nothing is used to track people across other companies' apps or websites, and
nothing is shared with data brokers or for advertising.

| Category | Data type | Linked to the user | Purpose | Where it comes from |
|---|---|---|---|---|
| Contact Info | Email Address | Yes | App Functionality | Club sign-in (Amazon Cognito) |
| Contact Info | Name | Yes | App Functionality | The display name and initials a member shows the club (synced since #389) |
| Identifiers | User ID | Yes | App Functionality | The Cognito user ID on the member, harvest and club records |
| Location | Precise Location | Yes | App Functionality | A harvest shared with the club is uploaded with its spot (pin and stand), or only its zone under Zone only (`app/src/harvest/clubUpload.ts`); the weather request also sends the position rounded to 4 decimal places to the US National Weather Service |
| User Content | Other User Content | Yes | App Functionality | Club setup an admin makes (properties, zones, stands, notes) and shared harvests |
| Purchases | Purchase History | Yes | App Functionality | The club's plan, status and paid-through date (Stripe, on the web; no in-app purchases) |
| Diagnostics | Crash Data | No | App Functionality | Crash reports to Sentry, with no user, account or location (`app/src/crash`). Once the crash reporter has started, native crash reports name one fixed user, the same on every phone (`CRASH_REPORT_USER`), so the native SDK adds no install ID; a native crash in the first moments of launch, before that, may still carry Sentry's random per-install ID (open: `PLAY_DATA_SAFETY.md` TO CONFIRM 2) |
| Usage Data | Product Interaction | Yes | Analytics | Club usage counts: `club_active_day` and the account and club lifecycle events (`packages/club-data/src/productEvents.ts`), keyed by the club ID and a keyed hash of the user ID, kept 400 days, deleted with the account |

Not collected: messages, check-ins and live location (they go radio to radio over the mesh, never to
our servers), contacts, photos (the camera only scans QR codes), browsing history, health,
financial info (Stripe collects card details on its own page), sensitive info.

## Notes

- Precise Location: a harvest a signed-in member shares with the club (plan on) is uploaded to the
  club service with its spot, and the forecast request sends a precise position to a third party.
- Usage Data > Product Interaction: for signed-in club members only, the club service records
  which days members use the app with the club (`club_active_day`) and key club actions (club
  created, invites, joins, first property and stand, map packs, checkout started). Each event
  carries the club ID and a keyed hash of the Cognito user ID (HMAC under a key in SSM), never an
  email, name, position or message; DynamoDB TTL deletes it 400 days after it happened, and Delete
  account deletes all of the account's events at once. Linked: the hash is per account. Purpose:
  Analytics (product metrics, `docs/METRICS.md`), not App Functionality: the app works the same
  without them. Free hunters never call the club service, so nothing is recorded for them.
- Required-reason APIs in the manifest are the ones our dependencies declare in their own
  `PrivacyInfo.xcprivacy` files: UserDefaults CA92.1 and file timestamp C617.1 (React Native,
  expo-constants, expo-notifications, expo-application), system boot time 35F9.1 (React Native),
  disk space E174.1 (expo-file-system).
