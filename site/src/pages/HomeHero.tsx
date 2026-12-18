// The home page's hero (launch order S2): the pitch over the USGS aerial of the example
// property, and the app's real map at peek in a phone. Its words: homeCopy.ts HERO.
import { WHICH_RADIO } from '../faq';
import { HERO_AERIAL, SHOTS } from '../images';
import { Actions, Cta, LinkButton, Picture, TextLink, Wrap } from '../layout';
import { SEE_CLUBS } from '../links';
import { HERO } from './homeCopy';

/** The example property from the air, behind the hero (decorative). */
function Aerial() {
  return (
    <picture>
      <source type="image/avif" srcSet={HERO_AERIAL.avif} />
      <img
        src={HERO_AERIAL.webp}
        width={HERO_AERIAL.width}
        height={HERO_AERIAL.height}
        alt=""
        decoding="async"
        className="absolute inset-x-0 bottom-0 h-[27.5rem] w-full object-cover object-[58%_46%] lg:top-0 lg:h-full"
      />
    </picture>
  );
}

/** The hero's pitch: the headline, the lede, the two actions and the proof points. */
function HeroPitch() {
  return (
    <div className="grid max-w-section gap-5 lg:gap-6">
      <h1 className="text-display text-balance">{HERO.h1}</h1>
      <p className="max-w-dialog text-lede text-muted-foreground">{HERO.lede}</p>
      <Actions>
        <Cta to="beta" className="h-11 px-5" />
        <LinkButton link={SEE_CLUBS} variant="outline" className="h-11 px-5" />
      </Actions>
      <p className="max-w-dialog text-muted-foreground">
        {HERO.note} <TextLink href={WHICH_RADIO.href}>{WHICH_RADIO.label}</TextLink>
      </p>
    </div>
  );
}

/** The app's real map at peek, in a phone frame. */
function HeroPhone() {
  return (
    <div className="relative mt-10 h-[25rem] lg:absolute lg:top-16 lg:right-6 lg:mt-0 lg:h-auto min-[75rem]:right-24">
      <figure className="mx-auto h-[37.875rem] w-70 rounded-t-device border border-hud-border bg-card p-2 shadow-lg lg:h-[43.25rem] lg:w-80 lg:rounded-device">
        <Picture
          shot={SHOTS.heroApp}
          priority
          className="size-full rounded-[calc(var(--radius-device)-var(--spacing)*2)] object-cover object-top"
        />
      </figure>
    </div>
  );
}

/**
 * The hero: the pitch on the left of the aerial, a scrim fading it in from the page, and the
 * app's real map at peek in a phone frame on the right. On a phone the pitch comes first and
 * the phone rises from an aerial strip, cropped by the hero's bottom edge.
 */
export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-border lg:h-[46.5rem]">
      <Aerial />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[27.5rem] bg-linear-to-b from-background from-0% to-background/0 to-45% lg:hidden"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 hidden bg-linear-to-r from-background from-38% via-background/70 via-55% to-background/10 lg:block"
      />
      <Wrap className="relative pt-8 lg:flex lg:h-full lg:items-center lg:pt-0">
        <HeroPitch />
        <HeroPhone />
      </Wrap>
    </section>
  );
}
