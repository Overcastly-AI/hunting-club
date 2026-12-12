# ART-8 media provenance (docs/ART_DIRECTION.md, delivery rule)

Hero motion loop, mood only (not the product demo). Generated 2026-12-12 with Higgsfield, model
`magi_2` (MAGI-2, 1080p, 5 s, audio off), job d73d9da7-c0f0-4c39-9a71-0f55110df05a, from the
ART-3 hero still as its first frame (job 76615e07-9160-4187-82cc-b2e19fed070c), on the owner's
paid Higgsfield plan (basic). 12.5 credits.

Made into a seamless loop locally with ffmpeg: the clip played forwards then reversed (10.3 s),
scaled to 1600x900, no audio track.

| File | Size | Encoding |
|---|---|---|
| art8-fog-loop.mp4 | 945 KB | H.264 High, CRF 30, faststart |
| art8-fog-loop.webm | 781 KB | VP9, CRF 44 |
| art8-fog-poster.jpg | 215 KB | first frame, 1600x900 |

Use: `<video muted loop playsinline poster>` with the WebM then MP4 source; never autoplay under
prefers-reduced-motion (show the poster), and keep a visible pause control, per docs/SITE_BRIEF.md
(the dawn-scene hero rules) and WCAG 2.2.2.

**Commercial-use license:** Higgsfield's Terms of Use (sections 4.4 and 5;
https://higgsfield.ai/terms) and its help centre say Higgsfield claims no ownership of outputs and
puts no commercial-use restriction on them; outputs may not be used to train other AI models.
Checked 2026-12-12; re-check before launch.

## Prompt

**art8-fog-loop**
> Locked-off tripod shot, absolutely no camera movement, no zoom, no pan. Low fog drifts very slowly from right to left through the hardwood creek bottom at dawn; the creek surface moves gently; a few leaves stir slightly on the branches. The light and sky stay constant. Calm, quiet, natural motion only. No people, no animals, no birds, no text, no new objects.
