# Redesign: departures and owner decisions

Companion to `docs/design/redesign-spec.md`. The UI Director's order (Dec 2) is followed except
where listed. Each departure is either an owner rule in CLAUDE.md, which wins until the owner
changes it, or a design call with its reason.

## Departures from the UI Director's order

| # | Director's order | This spec | Why |
|---|---|---|---|
| 1 | Touch hit area 44 x 44 | **48 x 48** | CLAUDE.md "Min tap target 48px" (owner rule). The drawn boxes are the director's sizes (40 / Check In 48 / desktop 36); only the invisible hit area is 48. Joined map icon cells are 40 wide x 48 tall so neighbouring hit areas do not overlap. |
| 2 | Inter or Geist, not Archivo | **Archivo**, normal width, 400/500/600, headings -0.02em, tabular numbers | CLAUDE.md "Font: Archivo" (owner rule). The poster look came from the width axis and 750-800 weights, both dropped. See D1. |
| 3 | Body 14 desktop, 15 phone | **16 phone; 16 desktop** (14 only with D2) | CLAUDE.md "body 16px+". Labels, buttons and nav stay 14 on desktop, so density still drops sharply (controls 48-52 to 36). |
| 4 | Captions, table heads, badges, tab labels 11-12; map labels 12-13 | **13 everywhere is the floor** | CLAUDE.md "min map text 13px". One floor for all text is simpler to test than a map-only floor, and Archivo at 13 still reads as small, quiet metadata. Tab labels are 13 in a 56 bar. |
| 5 | Hunter initials 12/600 | 13/600 in a **32** marker (not 30) | Map text floor 13; two initials need 32 to keep 4 px of air. |
| 6 | Tab bar active: 2 px primary indicator | 2 px **foreground** indicator | One orange thing per view: on the Map tab, Check In and you are already orange. |
| 7 | Desktop side panel 400 | **360** | 40 px more map at 1280 (670 wide); panel content fits (3 stat cells of 109). |
| 8 | Light `--input` #8A938E, `--muted-foreground` #566059, `--ring` #C2540A, background #FAFAF9 | `#7A847F`, `#424D48`, `#B84D0A`, `#F6F7F5` | Director's values fail the existing tests: #8A938E is 2.67:1 on his `--accent` #ECECE8 (needs 3); #566059 is 5.5:1 to 6.5:1, short of the daylight 7:1 body rule. #C2540A passes; #B84D0A is the same hue nudged for margin on our hover surface. #F6F7F5 is a hair greener so the white card reads without a grey wash. |
| 9 | Dark `--border` rgba(255,255,255,.09) | opaque `#252B28` | Theme values must be `#RRGGBB` for the contrast tooling and React Native; same look on a card. |
| 10 | Light primary edge not specified (today: ink outline) | 1 px **#C4540C** deeper orange edge (4.5:1 on white) | Keeps the 3:1 edge rule without the heavy black outline around orange. |
| 11 | Switch "on" state not specified (shadcn: primary) | **foreground** track, card knob | Keeps orange off settings; matches the existing inverted rule (plate on text). |
| 12 | Pill shows "club or status dot plus next time" | Desktop and web phone: dot, "3 out", sunset; app: dot, club name, sunset | The web already names the club in the sidebar or the peek; the pill is the conditions trigger the director asked for. |
| 13 | "One orange thing per view" | The selected stand on the Stands page joins the one primary button | Both are allowed orange uses by rule; selection sync is the point of that page. If the owner wants strict one, the header button becomes outline while a row is selected. |
| 14 | Inputs 40 on phone | **44** on phone | 16 px text with 24 line height plus 10 padding each side; still under the 48 hit area. |

Nothing here changes mesh, offline, outbox, auth, billing or business logic, and the geometry
modules (placeMapLabels, sheetLayout, openMapInsets, standGroups, coverage budgets) stay.

## Owner decisions needed

**D1. Font: keep Archivo (recommended) or move to Inter.**
Side by side: `docs/design/mockups/shots/font-archivo-vs-inter.png`. At normal width and 600,
Archivo is close to Inter in colour and spacing, with a slightly squarer, more rugged figure set
that suits readouts ("7:03 AM", "240 yd") and a hunting brand. Inter is a little more even at 13 px
and more neutral (it is the default SaaS face, which is part of what the owner is trying to get
away from). Recommendation: **keep Archivo**; the rejected look came from the condensed width and
heavy weights, not the family. No new font file is needed (the app needs three static cuts made
from the existing variable file).

**D2. Desktop admin body: 16 (current rule) or 14.**
Side by side: `docs/design/mockups/shots/admin-body-16-vs-14-dark.png` (same Stands content: 16/24
rows 44 vs 14/20 rows 40). 14 is the Linear density and fits about 10% more rows; 16 reads better
for older club admins on laptops. Recommendation: **approve 14 for the desktop admin only (>= 1024,
fine pointer)**, keep 16 on phones, the app and the public site. The spec is written for 16 and
`.body-14` is a one-variable switch.

**D3. Hit area 44 (director) or 48 (owner rule).**
Recommendation: **keep 48**. It costs nothing visible (boxes are 36-40) and suits gloved hands.
Only the joined map icon group shows it (cells 48 tall).

**D4. Text floor 13 everywhere.**
The director wanted 11-12 for tab labels, captions and badges. Recommendation: **keep 13** as a
single floor (it extends the owner's 13 px map rule to all text); confirm.

**D5. Strict one-orange rule on the Stands page** (departure 13). Recommendation: allow the
selected stand alongside the header's primary button.

## Not decisions, but flagged

- The hero and bento use real USGS orthoimagery (public domain) and real UI captures from the
  screenshot jobs; no simulated terrain.
- The app's Ask for a Hand stays an outline icon button with a gold hand beside Check In, and its
  flow is a sheet with hold-to-send; nothing red, no "SOS".
