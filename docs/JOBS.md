# Jobs

The UI Director's jobs: what each person comes to do, where they start, the labelled controls that lead in, and how many clicks (taps in the app) it may take. **This table is the source of truth.** A new feature adds its job row here and its test in the same PR.

- **Budget** is clicks to start / clicks to finish. A click is a press on a button, link, tab or menu item, or on the map; typing and choosing in a form (a text field, radio button or select) is input, not a click. "Start" is the clicks until the job's entry control or form is on screen; "finish" counts every click, the start's included, to the job done (or to the confirm step, for destructive and billing jobs). `W 1, P 2, A 2 / 4` gives each surface its own start.
- **Surfaces:** W the web admin at 1280 x 800, P the web admin at 375 x 667, A the phone app. P01 and P02 are the public site at both widths; X01 covers the web admin and the public site at both widths, and the app.
- **Tests:** the web end-to-end tests are in `e2e/` (Playwright, one spec per job, named after its ID); every app job has a row in the app's entry-point test (React Native Testing Library, within 2 taps of the landing tab). The tests read the budgets from this table (`parseJobs` in `packages/shared/src/jobs.ts`), and `packages/shared/src/__tests__/jobs.test.ts` checks that every test listed here exists.
- **X jobs** are checks across every screen rather than one control: X01 (the rename to Overcastly, owner decision 2026-12-11) holds the former name to zero hits. Its app case renders each tab and the onboarding and permission words.
- A job that does not pass yet keeps its row and has a `test.fixme` (web) or `it.failing` (app) naming the job and why.

| ID | Role | Job | Start | Entry | Budget | Surfaces | API | Tests |
|---|---|---|---|---|---|---|---|---|
| A01 | Admin | Sign up (new account) | Public site | "Set up your club", then "Sign in" (email code) | 2 / 4 | W P | Cognito | [A01](../e2e/web/A01-sign-up.spec.ts) |
| A02 | Admin | Create a club | First sign-in, no club | My club form, "Create club" (app: a "Start a club" row) | 0 / 3 | W P A | POST /clubs | [A02](../e2e/web/A02-create-club.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A03 | Admin | Edit club details (name, region, overdue time) | My club | "Club settings" in the nav, or "Edit club" | W 1, P 2, A 2 / 4 | W P A | PATCH /clubs/{id} | [A03](../e2e/web/A03-edit-club-details.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A04 | Admin | Set or edit the property line | My club | "Edit property line" / "Add or edit on the map" | 1 / 6 | W P A | PATCH /clubs/{id} | [A04](../e2e/web/A04-property-line.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A05 | Admin | Add a stand | My club | "Stands and zones", then "Add stand" | 2 / 5 | W P A | POST stands | [A05](../e2e/web/A05-add-stand.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A06 | Admin | Edit or delete a stand | My club | "Stands and zones", then the stand's row | 2 / 4 | W P A | PATCH, DELETE stands | [A06](../e2e/web/A06-edit-stand.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A07 | Admin | Draw, edit or delete a zone | My club | "Draw zone" | 2 / 6 | W P A | POST, PATCH, DELETE zones | [A07](../e2e/web/A07-draw-zone.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A08 | Admin | Invite members (QR or link, member or guest) | My club | "Roster" (Members), then "Invite members" | 2 / 4 | W P A | POST invites | [A08](../e2e/web/A08-invite-members.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A09 | Admin | Remove a member | My club | "Roster", then the member row's menu, "Remove from club" | 2 / 4 | W P A | DELETE members | [A09](../e2e/web/A09-remove-member.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A10 | Admin | Change a member's role or guest pass | My club | "Roster", then the member row's menu, "Change role" | 2 / 4 | W P A | PATCH members | [A10](../e2e/web/A10-change-role.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A11 | Admin | Revoke an unused invite | My club | "Roster", Active invites row, "Revoke" | 2 / 3 | W P | DELETE invites | [A11](../e2e/web/A11-revoke-invite.spec.ts) |
| A12 | Admin | Reset the club key | My club | "Club settings", Danger zone, "Reset club key" | 2 / 4 | W P A | PUT club secret | [A12](../e2e/web/A12-reset-club-key.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A13 | Admin | Show the Club QR code | My club | "Club settings" or "Roster", "Club QR code" | 2 / 3 | W P A | — | [A13](../e2e/web/A13-club-qr-code.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A14 | Admin | Change location sharing | My club | "Club settings", "Location sharing" | 2 / 3 | W P | PATCH /clubs/{id} | [A14](../e2e/web/A14-location-sharing.spec.ts) |
| A15 | Admin | View harvests | My club | "Harvests" | 1 / 2 | W P | GET harvests | [A15](../e2e/web/A15-view-harvests.spec.ts) |
| A16 | Admin | Export harvests to CSV | My club | "Harvests", then "Export CSV" | 2 / 2 | W P | GET harvests | [A16](../e2e/web/A16-export-harvests.spec.ts) |
| A17 | Admin | Manage billing or the plan | My club | "Billing", then "Manage subscription" | 2 / 3 | W P | Stripe portal | [A17](../e2e/web/A17-manage-billing.spec.ts) |
| A18 | Admin | Build a map pack | My club | "Map packs", then "Build map pack" | 2 / 4 | W P | POST map packs | [A18](../e2e/web/A18-build-map-pack.spec.ts) |
| A19 | Admin | Switch clubs or create another club | Any page | Club switcher, then "Create another club" | 2 / 3 | W P A | POST /clubs | [A19](../e2e/web/A19-switch-clubs.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A20 | Any | Sign out | Any page | Account menu / More, then "Sign out" | 2 / 2 | W P A | Cognito | [A20](../e2e/web/A20-sign-out.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A21 | Admin, member | Leave the club (member) or delete the club (admin) | My club | "Club settings", "Leave club" / "Delete club" | 2 / 4 | W P A | DELETE members, DELETE /clubs/{id} | [A21](../e2e/web/A21-leave-or-delete-club.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| A22 | Any | Edit my name and initials after onboarding | Any page | Account menu "Your name" / Club tab "Your name" | 2 / 3 | W P A | PATCH my profile | [A22](../e2e/web/A22-edit-my-name.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H01 | Hunter | Join a club with an invite link or Club QR code | Club tab (web: the /join landing) | Club tab "Scan a QR code" / the join link | 2 / 4 | A | POST join | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H02 | Hunter | Check in at a stand, or check out | Map tab | "Check in" | 1 / 3 | A | Mesh | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H03 | Hunter | Log a harvest and share it with the club | Map or Club tab | "Log a harvest" | 2 / 6 | A | Mesh; the web Harvests page | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H04 | Hunter | Party: start, join, leave; chat | Chat or Club tab | "Start a party", the Chat tab | 1 / 4 | A | Mesh | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H05 | Hunter | Download offline maps or map packs | Club tab or Map layers | "Map packs" / "Download" | 2 / 3 | A | Map packs | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H06 | Hunter | Ask for a Hand | Map tab | "Ask for a Hand" | 1 / 2 | A | Mesh | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H07 | Any | Account settings: theme, text size, radio, sign in or out | Club tab | Rows on the Club tab | 1 / 2 | A | — | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| H08 | Any | Notifications: allow them and understand alerts | Club tab, or the first alert | "Notifications are off" row with its Settings link | 2 / 3 | A | — | [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
| P01 | Visitor | Join the beta list | Public site /download | The beta list form: inline errors, focus to the first error | — | W P | Site forms | [P01](../e2e/site/P01-join-beta-list.spec.ts) |
| P02 | Visitor | Send a contact message | Public site /contact | The contact form: inline errors, focus to the first error | — | W P | Site forms | [P02](../e2e/site/P02-contact.spec.ts) |
| X01 | Any | No "Hunt Club Mesh" visible anywhere: every screen, page, title, meta tag, Open Graph and JSON-LD says Overcastly | Any page or screen | — (nothing to click: checked on arrival) | 0 / 0 | W P A | — | [X01](../e2e/web/X01-no-former-name.spec.ts), [site](../e2e/site/X01-no-former-name.spec.ts), [app](../app/src/navigation/__tests__/jobEntryPoints.test.tsx) |
