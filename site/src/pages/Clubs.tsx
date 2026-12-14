// /clubs: the page that sells the club plan (launch order S4). The clubhouse board on a wall
// tablet leads, then before and after, the questions a club asks at dawn, the real captures of
// stands, roster and harvests, the club's early access form halfway down and again at the end,
// and the one price. Only what the app does today (docs/SPEC.md "Free vs Club").
import { CLUB_PRICING, whileClubBillingOpen } from '@huntclub/shared';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { SIGN_UP_FORMS } from '../clubs';
import { CLUB_FAQ } from '../faq';
import { WaitlistForm } from '../forms/WaitlistForm';
import { SHOTS } from '../images';
import {
  Actions,
  Band,
  Cta,
  LinkButton,
  Picture,
  Questions,
  Rows,
  SectionHead,
  SHOT_FRAME,
  Steps,
} from '../layout';
import {
  BEFORE_AFTER,
  EARLY_ACCESS,
  FEATURES,
  H1,
  LEDE,
  ONE_PRICE_LINE,
  QUESTIONS,
  SEE_PRICING,
  SHOWCASE,
  STEPS,
} from './clubsCopy';

/** The clubhouse board in a wall tablet's bezel: the page's one memorable picture. */
function WallTablet() {
  return (
    <figure className="mt-10 max-w-wide rounded-board border border-hud-border bg-card p-2.5 shadow-lg sm:mt-12 sm:rounded-[calc(var(--radius-board)+var(--spacing)*2)] sm:p-4">
      <Picture
        shot={SHOTS.featureBoard}
        priority
        className="h-auto w-full rounded-[calc(var(--radius-board)-var(--spacing)*2)]"
      />
    </figure>
  );
}

/**
 * The early access form for clubs, "Club admin or president" already chosen, under a heading that
 * is the form's own name.
 */
function ClubSignUp(props: { place: string; label: string; lede: ReactNode }) {
  return (
    <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
      <SectionHead title={props.label} lede={props.lede} />
      <WaitlistForm variant="full" role="club_admin" place={props.place} label={props.label} />
    </Band>
  );
}

/** The headline and the board on the clubhouse wall, under the two ways in. */
function ClubsHero() {
  return (
    <Band>
      <div className="grid max-w-head gap-4">
        <h1 className="text-display text-balance">{H1}</h1>
        <p className="max-w-measure text-lede text-muted-foreground">{LEDE}</p>
        <Actions className="mt-2">
          <Cta to="club" />
          <LinkButton link={SEE_PRICING} variant="outline" />
        </Actions>
      </div>
      <WallTablet />
      <p className="mt-4 max-w-measure text-muted-foreground">
        The clubhouse board on a tablet on the clubhouse wall: who is out now and where, since when,
        the open stands, sunrise and sunset. Members check in on their phones, and the board updates
        as they do.
      </p>
    </Band>
  );
}

/** Before and after: the paper sheet, then the board. */
function BeforeAfter() {
  return (
    <Band>
      <SectionHead title="Before and after" />
      <dl className="mt-8 grid border-t border-border lg:grid-cols-2">
        {BEFORE_AFTER.map((item, i) => (
          <div
            key={item.label}
            className={cn(
              'grid gap-2 py-6',
              i === 0 ? 'border-b border-border lg:border-r lg:border-b-0 lg:pr-12' : 'lg:pl-12',
            )}
          >
            <dt className={cn('text-title', i === 0 && 'text-muted-foreground')}>{item.label}</dt>
            <dd className={cn('text-lede', i === 0 && 'text-muted-foreground')}>{item.text}</dd>
          </div>
        ))}
      </dl>
    </Band>
  );
}

/** The one price, monthly too, and the ways in again. */
function OnePrice() {
  return (
    <Band>
      <div className="grid max-w-section gap-4">
        <SectionHead title={ONE_PRICE_LINE} />
        <p>
          Or pay monthly: {CLUB_PRICING.intervals.month.price}. Every member, guest and admin is
          covered by the club’s plan, and hunters outside a club use the app free.
        </p>
        <p className="text-small text-muted-foreground">
          {whileClubBillingOpen(CLUB_PRICING.terms)}
        </p>
        <Actions>
          <Cta to="club" variant="solid" />
          <LinkButton link={SEE_PRICING} variant="outline" />
        </Actions>
      </div>
    </Band>
  );
}

/** The questions clubs ask, answered (faq.ts). */
function ClubFaq() {
  return (
    <Band>
      <div className="max-w-table">
        <h2 className="mb-4 text-headline">Questions clubs ask</h2>
        <Questions items={CLUB_FAQ} />
      </div>
    </Band>
  );
}

export function Clubs() {
  return (
    <>
      <ClubsHero />

      <BeforeAfter />

      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead
          title="The questions every club asks at dawn"
          lede="The app answers them on one shared map, over the radio."
        />
        <Rows rows={QUESTIONS} />
      </Band>

      {SHOWCASE.slice(0, 1).map((item) => (
        <ShowcaseBand key={item.id} item={item} flip={false} />
      ))}

      <ClubSignUp {...SIGN_UP_FORMS.middle} lede={EARLY_ACCESS} />

      {SHOWCASE.slice(1).map((item, i) => (
        <ShowcaseBand key={item.id} item={item} flip={i % 2 === 0} />
      ))}

      <Band>
        <SectionHead title="Set up in three steps" />
        <Steps steps={STEPS} />
      </Band>

      <Band>
        <SectionHead title="Everything else a club gets" />
        <Rows rows={FEATURES} columns className="mt-8" />
      </Band>

      <OnePrice />

      <ClubFaq />

      <ClubSignUp
        {...SIGN_UP_FORMS.bottom}
        lede="Leave the email of the club’s admin or president. We'll write when the beta opens and when the app is in the App Store."
      />
    </>
  );
}

/** A capture beside its words; `flip` puts the capture first on a wide screen. */
function ShowcaseBand(props: { item: (typeof SHOWCASE)[number]; flip: boolean }) {
  const { item, flip } = props;
  return (
    <Band id={item.id} wrapClassName="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
      <div className={cn('grid max-w-section gap-4', flip && 'lg:order-2')}>
        <h2 className="text-headline text-balance">{item.title}</h2>
        {item.text.map((line) => (
          <p key={line} className="text-muted-foreground">
            {line}
          </p>
        ))}
      </div>
      <div className={cn(SHOT_FRAME, item.shot.phone && 'max-w-phone justify-self-center')}>
        <Picture shot={item.shot} className="h-auto w-full" />
      </div>
    </Band>
  );
}
