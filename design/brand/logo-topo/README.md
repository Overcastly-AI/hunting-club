# Overcastly logo: topo contours with three radios (candidate, pending review)

Status: **not approved.** The owner approved this set for design team review only. Do not wire it into the app, the site or
the store listing until the design team and Jaycob sign off.

## The idea
Five contour lines make one hill. On the upper right they bunch together like a steep slope. The three dots are the
party's radios: orange is you, at the steep edge, and the two light dots are the rest of your party at other elevations.
It evolves the current three-node mark (packages/design/src/logo.ts) and the topo concept the owner liked
(Higgsfield concept `icon-contour-o` on branch `art/ART-1`).

## Files
| File | Use |
|---|---|
| overcastly-icon-1024.png | App icon master, square. iOS and Android round the corners themselves. |
| overcastly-icon.svg | Vector master of the icon. |
| apple-touch-icon-180.png | Home-screen bookmark icon for the site. |
| favicon.ico (16, 32, 48), favicon-16/32/48.png | Site favicons. |
| overcastly-favicon.svg | 32px and up: three contours, heavier line. |
| overcastly-favicon-16.svg | 16px: two contours and the orange radio only. |
| lockup-light.png, lockup-dark.png | Header lockups (transparent background). Preview only: in code, set the wordmark as live Archivo text next to the icon. |
| preview-full-set.png | Everything in context: home screens at 60pt and 29pt, tabs, lockups. |
| source/topo.py | Generator. `python3 source/topo.py` rewrites the three SVGs. |

## Notes for review
- At 29pt the five lines start to blur together; at 16px only the cut-down favicon reads.
- Colours are placeholders close to the brand: slate `#4A4E50`, contour `#D8D9D4`, accent `#FF7A1F`. Map them to
  `packages/design` tokens before any use; no hard-coded colours in app or site code.
- Lockups use Archivo 800, stretch 82%.
