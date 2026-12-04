// The sample property's aerial map pack (@huntclub/shared/sample samplePack). The sign-in page
// draws it, dimmed, under the sample property, read exactly as My club reads a club's own pack
// (basemap.ts): same-origin range requests for packs/sample/<id>.pmtiles on the web bucket,
// nothing in the CSP to loosen. The archive is committed at sample-pack/<key>
// (scripts/sample-pack.ts builds it with the real map-pack builder from USGS) and infra's Web
// stack deploys it with the site. The dev-only demo lists the same pack for its club, the
// screenshot script (scripts/shoot.ts) serves it, and the app's screenshot mode saves it on the
// phone as the sample club's map pack.
import { SAMPLE_PACK_BASEMAP, samplePack } from '@huntclub/shared/sample';

/** What the map-pack builder is asked to build for it. */
export function samplePackBuild(owner: string) {
  const pack = samplePack(owner);
  return {
    clubId: owner,
    packId: pack.id,
    basemap: SAMPLE_PACK_BASEMAP,
    bounds: pack.bounds,
    minZoom: pack.minZoom,
    maxZoom: pack.maxZoom,
  };
}
