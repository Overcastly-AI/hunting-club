# Overcastly art direction (for the art agent)

Living doc. The coordinator updates priorities here; check main before each batch.

Product: **Overcastly** (renamed from Hunt Club Mesh on Dec 11). It's an off-grid hunting club app: phones pair over Bluetooth to small Meshtastic LoRa radios. Members share a live club map, stand check-in and chat, and get overdue alerts with no cell service. Free for hunters; clubs pay for the club plan. The first market is Alabama. iPhone first.

## Ground rules (from the repo rules and the launch, legal and UI leads)
- **Truthful.** AI art is for mood and brand only: landscapes, textures, hero backgrounds, abstract radio/mesh motifs. Never make:
  - fake app screenshots or fake UI (the screenshots come from the real app)
  - fake "field photos from pilot clubs", testimonials, people presented as real users, or user counts
  - anything shown as a real result, such as range or a real place
- **Safety tone.** Nothing that looks like an emergency, SOS or 911 scene. "Ask for a Hand" is a call to the party, not an emergency service.
- **No legal shooting hours.** No clocks or text implying shooting times; sunrise and sunset only.
- **Hunting realism.** Blaze orange where hunters are shown. Safe firearm handling: muzzle up or away and finger off the trigger, or better, no firearms in frame. Tree stands with a harness. Southern hardwoods, pines, creek bottoms, food plots, deer camp at dawn and dusk. No dead animals in hero art.
- **Brand.** Design owns the final brand (wordmark, icon, colors, fonts). The repo font rule is Archivo, so don't bake fonts into images; leave text space and let the page render the text. Avoid flat near-black-and-orange; Design wants depth, photography and personality (benchmarks: onX Hunt, AllTrails, Strava).
- **Delivery.** Deliver on a branch named `art/<asset-id>` (for example `art/ART-1`) with files under `design/brand/` (icon, wordmark) or `site/public/media/` (site images and video), plus a `PROMPTS.md` next to them listing source prompt, model, and commercial-use license for each file. Do not open a PR or edit app/web/site code; the coordinator reviews and a worker wires assets in after Design picks a direction.
- **Cost.** Our standing limit is no spending beyond free tiers. Any credit spend is the owner's call.

## Requests, in priority order
| # | Asset | For | Spec | Due / blocked by |
|---|---|---|---|---|
| ART-1 | **App icon concepts** (3 to 5 directions) | Design brand order, item 1 | 1024x1024 PNG, no transparency, no text. Must read at 60pt and 29pt. Light, dark and tinted variants (iOS 18), plus an Android adaptive icon (foreground and background layers, 432x432 safe zone). | First. Design picks the direction. |
| ART-2 | **Wordmark exploration** "Overcastly" | Design brand order, item 1 | Vector (SVG) preferred; one version that works on dark and one on light. | With ART-1 |
| ART-3 | **Site home hero background** | Launch S2 (due Dec 22) | 2400x1400 and 1200x1600 (mobile crop). A landscape mood at dawn or dusk: overcast sky over Southern hardwoods or a creek bottom, room for the headline on the left. WebP/AVIF under 300 KB, plus a JPG fallback. | Dec 18 so S2 can use it |
| ART-4 | **Section backgrounds** for /clubs, /features and /download | Launch S2, S4 | Same style as ART-3. 3 to 4 images: a deer camp gate at first light, a ladder stand edge-on in pines, a radio on a pack strap (a generic LoRa radio with no brand logo), a food plot at dusk. | Dec 22 |
| ART-5 | **Open Graph share images** | Launch B3 and B5 | 1200x630 template background for each page (home, clubs, features, pricing, download, the SEO pages), with space for the page title (the page renders the text). Under 200 KB. | Dec 23 (B3) |
| ART-6 | **App sign-in and onboarding imagery** | Design P0 "sign-in is a blank screen" | 1290x2796 portrait art for sign-in, plus 3 onboarding panels (pair a radio, join your club, check in). Dark-first, with room for the controls at the bottom. | After the rename PR |
| ART-7 | **Mesh / radio explainer illustration** | Launch S2 "What is Meshtastic?" and the /radios page S5 | Simple diagram-like art: radios relaying a message across ridges with no cell tower. SVG or PNG at 1600x900. | Dec 22 |
| ART-8 | **Hero motion loop** (optional, mood only) | Launch S10 (Feb 5) | 8 to 12 seconds of seamless ambient video (fog drifting through timber at dawn). MP4/WebM under 2 MB, with a poster image and no audio. Not the product demo: the real app screen recording comes from the app. | Feb 5 |
| ART-9 | **App Store background plates** | App Store screenshots (March) | 1290x2796 backgrounds to frame REAL app screenshots, plus caption space. Real screenshots get composited on top later. | Jan |

## Not for AI (must be real)
- App screenshots, the TestFlight and App Store screenshots, and the app preview video: real captures from the app.
- The S10 field photos from pilot clubs: real, with consent.
- The founder photo or bio (S6): only owner-approved material.
