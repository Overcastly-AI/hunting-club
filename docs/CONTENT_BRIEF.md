# Site content brief: field photography and backlog content (2026-12-12)

For the coordinator and the site worker. **docs/ART_DIRECTION.md (PR #393) is the authority for
artwork and wins over this file**; docs/STATUS.md decisions win too. Other sources:
docs/SITE_BRIEF.md (sections 4 to 10), CLAUDE.md, docs/QUALITY_BAR.md. Nothing here changes a
product rule. The product is now **Overcastly** (renamed from Hunt Club Mesh on Dec 11): use that
name in all new copy below.

Per ART_DIRECTION: these are mood art for review, not wired in. The coordinator reviews; a worker
wires assets in only after Design picks a direction (section 4 is the plan for that step).

Owner decisions this content follows (STATUS 2026-12-12): production domain overcastly.com (no
DNS yet); support address hello@overcastly.com (`SUPPORT_EMAIL`, nowhere else); public copy says
**iPhone only for now**, with one "Android is coming later." line on /download.

## 1. What exists and what is missing

The site ships real app and admin captures (`site/scripts/images.py` -> `site/src/img/` ->
`site/src/images.ts`) and the dawn-scene hero. Still open from SITE_BRIEF:

| Backlog item (SITE_BRIEF) | State | This brief |
|---|---|---|
| 2 to 3 supporting photos (radio on a pack strap, solar repeater on a post, board on a wall, stand or blind) | none | 10 generated stand-ins, section 3 |
| /radios "What radio do I need?" (Phase 2, best search entry point) | no page | outline and copy, section 5 |
| Phone <-> radio <-> radio <-> phone diagram (SVG) | none | spec, section 6 |
| Short demo video, captions, no autoplay (Phase 3) | none | storyboard, section 7 |
| "Invite your club" printable flyer with a QR to /get (Phase 3) | none | copy, section 8 |
| /about (Phase 2) | TBD | do not invent a team or a story; owner copy only |

## 2. Art direction: ground truth at sunrise

- Documentary field photography, not stock: overcast mornings and evenings in late-season Southern
  hardwoods and pine, frost, fog in the bottoms, muted browns, slate and frost grey, fine grain.
- **Blaze orange is the only saturated colour, and it is only ever on the hunter.** This repeats
  the product's own rule: in the app, orange means you and the main action.
- No faces (no model releases, and no generated person may read as a customer or a testimonial).
  No firearms. No logos, brand names or readable text. No phone screens with invented UI: real
  captures show the product, photos show the place.
- **Radios must look like real Meshtastic hardware:** a small text and position device (matchbox
  to card size), a small e-ink or OLED screen, one or two buttons, a screw-on stub or whip
  antenna, USB-C, a lanyard loop. **Never a speaker grille or a push-to-talk button**: a
  walkie-talkie look promises voice calls the product does not make. Generic shapes only; never
  copy one maker's case or logo.
- Hardware references (the Meshtastic docs; not committed, third-party images):
  https://meshtastic.org/docs/hardware/devices/ (device drawings served from
  https://flasher.meshtastic.org/img/devices/<id>.svg, e.g. t-echo, thinknode_m1,
  tracker-t1000-e, rak4631_case, wio_tracker_l1_case, station-g3) and the T1000-E page
  https://meshtastic.org/docs/hardware/devices/seeed-studio/sensecap/card-tracker/.

## 3. The photos

The visual design brief (palette sampled from the photos with contrast ratios, type, the topo O icon, photography rules, the image map) is published as a page for the owner and Design: https://claude.ai/artifact/3fo9ehR33RzuhJaatqFLJv (private until the owner shares it). Key contrast result: white text on the overcast sky is 2.13:1 and fails, so the light hero uses dark ink (#121416, 8.67:1) or a scrim.

Delivered per ART_DIRECTION, one branch per asset, each folder with its own PROMPTS.md (prompt,
model, Higgsfield job id, commercial-use terms):

| Branch | Folder | Contents |
|---|---|---|
| `art/ART-1` | `design/brand/icon-concepts/` | 4 icon concepts, 1024 px PNG. **Owner's pick (2026-12-12): contour-o** (topo rings forming an O, the orange dot as "you"; the most legible shape at 29pt). Design owns the final brand. Next: a clean vector version, then the light, dark and tinted variants and the Android adaptive layers. The other three are kept for reference. Ridge-relay and canopy-mesh lose their mesh lines when small. Light, dark and tinted variants and the Android adaptive layers come after Design picks one. |
| `art/ART-3` | `site/public/media/art-3/` | Home hero: creek bottom at dawn, 2400x1400 and 1200x1600, each WebP and AVIF under 300 KB plus JPG; calm left (desktop) and top (mobile) for the headline. The sky is light: white text needs a scrim token, or use the light-section text tokens. Also `ridge-blue-hour` (21:9, too short for the spec). |
| `art/ART-4` | `site/public/media/art-4/` | The 11 photos in the table below. |
| `art/ART-5` | `site/public/media/art-5/` | Open Graph backgrounds 1200x630: `og-background-creek` (from the hero) and `og-background-ridge`; text space on the left. |
| `art/ART-8` | `site/public/media/art-8/` | Hero fog loop from the ART-3 still (MAGI-2): 10 s ping-pong, 1600x900, no audio, MP4 945 KB and WebM 781 KB, poster. Muted, looped, never autoplayed under reduced motion, with a pause control. |

Photos: 2048 px on the long edge, JPEG q86. Generated with Higgsfield (GPT Image 2.6) on
2026-12-12. **They are stand-ins**: SITE_BRIEF asks for real photography. Ship them only once the
owner says generated photos are OK on the public site (section 9) and Design has picked a
direction. Swap in field-test photos under the same names when they exist.

Captions must never present the hunters as real users or
pilot clubs (ART_DIRECTION ground rules).

| Name | Ratio | Slot (page, section) | Alt text | Caption (optional) | Notes |
|---|---|---|---|---|---|
| radio-in-hand | 4:5 | /radios hero; /download "What you need" | A gloved hand holds a small radio with a short antenna and a green light, beside an oak at sunset. | A radio about the size of a matchbox. Each hunter carries one. | The most accurate radio. Lead with it. |
| radio-strap | 4:5 | Home "Set up in a few minutes", step 1 (pair your radio) | A gloved hand clips a small radio to a backpack strap on a frosty morning. | Clip it on and forget it. | Regenerated against the hardware references: screen, stub antenna, lanyard. |
| repeater-ridge | 3:2 | /radios "Cover the whole property"; /pricing "What you need" | A small solar panel and radio box on a fence post above a foggy creek bottom at sunrise. | An optional radio on high ground helps cover a property. | Never add a range number. |
| clubhouse-wall | 4:3 | /clubs hero or "Retire the paper sign-in sheet"; Home clubs teaser | A clubhouse wall with a tablet showing the club map beside an old paper sign-in sheet on a clipboard. | The board replaces the clipboard. | Composite the real board capture (`feature-board-dark`) onto the tablet screen (nearly front-on; Pillow, already on the machine). The antlers can stay. |
| party-tailgate | 3:2 | Home free/club split (Free card) or /features #chat | Three hunters at a truck tailgate before sunrise, pulling on gloves and packs. | A free party is up to 3 people. | Exactly three people: matches `FREE_PARTY_MAX_MEMBERS`. Radio on the tailgate is tiny. |
| on-the-move | 16:9 | /features #check-in ("On the move"); stands-optional message | A hunter in an orange cap walks a foggy logging road away from the camera. | No stand needed. Check in on the move. | Carries the "stands are optional" rule. |
| stand-dusk | 4:5 | /clubs "What a club gets" (stands); /features #club-board | An empty ladder stand on an oak at dusk with an orange cap on the rail. | Every stand, open or taken, on one map. | |
| ground-blind | 4:5 | /features #check-in ("At a spot") | A view from inside a ground blind over a frosty field, an orange cap in the foreground. | | Regenerated; the radio is still boxy, so mood only (keep it small in the crop). |
| stand-pines | 4:5 | /clubs stands; /features #club-board | An empty ladder stand on a pine at dusk, with a safety lifeline up the tree and a harness on the seat. | | Edge-on, harness and lifeline per ART_DIRECTION. |
| camp-gate | 3:2 | /clubs hero option; /download | An open steel gate across a red clay road into the pines at sunrise. | | Blank sign on purpose: no baked-in text. |
| kit-flatlay | 3:2 | /download "What you need"; flyer | A radio, a phone face down, a cable, a paper map, gloves and an orange cap on a tailgate. | What you need: a phone and a radio. | Regenerated against the references; phone face down on purpose. |
| ridge-blue-hour (art-3) | 21:9 | Final CTA band background | (decorative, alt="") | | Empty sky upper left for text. Text over it needs a scrim token; check contrast with `contrastRatio`. |

Captions and alt text must not say "first light", "last light" or anything about shooting hours
(the rules-audit test refuses those words); say sunrise or sunset.

## 4. How to wire them in (worker task)

- One source per fact (QUALITY_BAR section 1): extend `site/scripts/images.py` with a PHOTOS table
  (name, source in docs/design/photos, crop, output widths) next to APP. It writes WebP plus AVIF
  at 390/780/1200/1600 wide (SITE_BRIEF section 6) and the sizes into `images.json`. Do not
  hand-type sizes.
- Photos have one look, not dark and daylight: add a `Photo` type beside `Shot` in
  `site/src/images.ts`, and keep alt text and captions in one table there (or in `features.ts`
  where a feature already owns the copy), never inline in pages.
- Lazy-load everything below the hero with width and height set; the dawn-scene headline stays
  the LCP. Hold the Lighthouse budgets (home page under 600 KB in total).
- Images: 20px radius and 16:10 or 4:5 crops per SITE_BRIEF; theme tokens only for scrims and
  borders.
- No new dependency (Pillow and Playwright are already there). Files of 300 lines or fewer,
  components of 50 or fewer (QUALITY_BAR section 3).
- `site/public/` is copied verbatim into the deployed site, so the 2048 px JPEGs and PROMPTS.md in
  `site/public/media/art-*/` ship to dev as they are once merged (unreferenced). Once a direction is
  picked, process them through images.py and decide whether the sources stay there (ART_DIRECTION's
  delivery path) or move out of the bundle.

## 5. /radios: "What radio do I need?" (Phase 2)

Route: add to `site/src/routes.ts` (the one registry: nav, footer, sitemap, OG). Indexed.
Target query: "Meshtastic for hunters", "what radio for hunting app".

- Title: "What radio do I need? | Overcastly". Meta: "Overcastly works with small
  Meshtastic radios with GPS. What to look for, what it costs you in setup (nothing), and how to
  cover a property."
- H1 "What radio do I need?" Lead: "One small radio for each hunter. It clips to your pack, talks
  to your phone over Bluetooth, and passes texts and positions to the other radios. The app sets
  it up for you."
- "What to look for" (a list, words only): Runs stock Meshtastic firmware. Has GPS (so it can
  share where you are when you check in). Has Bluetooth. Fits a pocket or a strap. Charges by
  USB-C. Optional: a small screen to read texts without your phone.
- "What you do not need": no settings, no channels, no license for the radio in normal use
  (verify the licensing line with the owner before shipping; drop it if unsure), no cell service,
  no account for a free party.
- "Cover the whole property" (repeater-ridge photo): "A radio left on high ground, with a small
  solar panel, passes messages along for everyone in range. It is optional." No miles, no range
  numbers until the field test.
- "Which models?": owner decision (SITE_BRIEF open questions: kits, prices, affiliate links). Until
  then link out to the official device list (https://meshtastic.org/docs/hardware/devices/) with
  "sold separately" and no named model recommendations.
- Footer attribution as on every page; "works with Meshtastic radios" only in compatibility lines.
- FAQ links: "Do I need a radio?" and "Which radio?" in `site/src/faq.ts` should link here.

## 6. Diagram: how a message travels

One inline SVG, theme tokens only, word labels, no emoji, reusable on /radios, /features and the
flyer: Phone (yours) -- Bluetooth -- Radio -- radio waves -- Radio (on high ground, optional,
dashed) -- radio waves -- Radio -- Bluetooth -- Phone (your party). A strip below reads "No cell
towers. No internet." The orange accent marks only "yours" (the product rule for orange). Put the
geometry in packages/design if the app's onboarding will use it too (DRY).

## 7. Demo video storyboard (Phase 3; 30 s, captions burned in and in a VTT, no autoplay)

Built from real screen recordings plus the photos; poster frame = clubhouse-wall.

1. (0-4 s) on-the-move, slow push. Caption: "No cell service out here."
2. (4-8 s) radio-strap. "A small radio on your pack."
3. (8-14 s) real capture: check in On the move, the pin on the map. "Check in. Your party sees
   you on the map."
4. (14-19 s) real capture: chat quick reply. "Send a text, radio to radio."
5. (19-24 s) clubhouse-wall with the real board composited. "Clubs see every stand on one board."
6. (24-30 s) ridge-blue-hour with the logo. "Overcastly. Free for parties of up to 3."

No Ask for a Hand shot styled as an emergency; no siren sound, no red flash.

## 8. "Invite your club" flyer (Phase 3; letter size, prints in black and white)

- Headline: "Our club checks in on the radio now."
- Three steps: 1 Get the free app (iPhone). 2 Scan the club's QR at the clubhouse. 3 Clip your
  radio on and check in.
- QR to `/get?utm_source=flyer&utm_medium=print&utm_campaign=<season>` (SITE_BRIEF section 8)
  with the address printed beside it.
- Footer: support address, the Meshtastic attribution line, and the SAFETY_NOTE wording exactly.
- Photo: kit-flatlay, which survives grayscale printing.

## 9. Open questions for the owner

1. Hunters in mood art (faceless, never captioned as users): OK under ART_DIRECTION, or
   landscapes and gear only? Generated photography on the public site: allowed as stand-ins until field-test photos exist,
   or keep them out of production? (They show no faces, products or customers.)
2. Radio models: recommend named models, sell kits, or link to the official list only?
3. The radio licensing line on /radios: keep or drop?
