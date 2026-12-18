// /radios: the radio buying guide (launch order S5). What every hunter's radio needs, the four
// hunter radios side by side and one by one, the hunter beta form halfway down, the club's optional
// relay on high ground, setup in three steps and the beta list at the end. Every radio's facts come
// from radios.ts; retailers are plain text.
import type { ReactNode } from 'react';
import { CompareTable } from '../compare';
import { SignUpBand } from '../forms/SignUpBand';
import { BETA_LIST_LEDE } from '../forms/WaitlistForm';
import { Band, Cta, LinkButton, PageHead, SectionHead, Steps, Ticks } from '../layout';
import { headingId, MarginBand } from '../MarginBand';
import {
  approxPrice,
  HUNTER_RADIOS,
  type HunterRadio,
  PRICES_CHECKED,
  RADIO_REQUIREMENTS,
  RADIO_SETUP,
  RADIOS_H1,
  RADIOS_SECTIONS,
  type RadioModel,
  RELAY_RADIO,
} from '../radios';
import { RADIOS_SIGN_UPS } from '../signUps';

/** The callout every hunter reads before buying: firmware, band and GPS. */
function Needs() {
  return (
    <Band id={RADIOS_SECTIONS.needs}>
      <div className="grid max-w-section gap-4 border-l-4 border-primary pl-5 sm:pl-6">
        <h2 id={headingId(RADIOS_SECTIONS.needs)} className="text-headline text-balance">
          {RADIO_REQUIREMENTS.title}
        </h2>
        <Ticks items={RADIO_REQUIREMENTS.items} className="text-lede" />
        <p className="text-muted-foreground">{RADIO_REQUIREMENTS.skip}</p>
      </div>
    </Band>
  );
}

/** The four hunter radios in one table: stacked into a short list per radio on a phone. */
function Compare() {
  return (
    <Band id={RADIOS_SECTIONS.compare}>
      <SectionHead
        id={headingId(RADIOS_SECTIONS.compare)}
        title="The hunter radios side by side"
        lede={`Every one has built-in GPS. Prices ${PRICES_CHECKED}.`}
      />
      <CompareTable
        labelledBy={headingId(RADIOS_SECTIONS.compare)}
        first="Radio"
        columns={['Price', 'Screen', 'Antenna', 'Best for']}
        groups={[
          {
            rows: HUNTER_RADIOS.map((radio) => ({
              feature: radio.name,
              values: [approxPrice(radio), radio.screen ?? 'no', radio.antenna, radio.bestFor],
            })),
          },
        ]}
        stack
        className="mt-8"
      />
    </Band>
  );
}

/** A radio's name, kind and price, the facts beside them on a desktop. */
function RadioEntry(props: { radio: RadioModel; children: ReactNode }) {
  const { radio } = props;
  return (
    <li
      id={radio.id}
      className="grid scroll-mt-24 gap-4 border-b border-border py-6 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8"
    >
      <div className="grid content-start gap-1">
        <h3 className="text-title text-balance">{radio.name}</h3>
        <p className="text-muted-foreground first-letter:uppercase">{radio.kind}</p>
        <p className="mt-2 text-headline tabular-nums">{approxPrice(radio)}</p>
        {props.children}
      </div>
      <div className="grid content-start gap-3">
        <Ticks items={radio.specs} />
        <p>
          <span className="font-semibold">Best for:</span> {radio.bestFor}
        </p>
      </div>
    </li>
  );
}

/** Where a hunter radio's price was seen, and when. */
function Seen(props: { radio: HunterRadio }) {
  return (
    <p className="text-muted-foreground">
      {props.radio.seen.map((s) => `${s.store} ${s.price}`).join(', ')}. Prices {PRICES_CHECKED}.
    </p>
  );
}

function HunterRadios() {
  return (
    <MarginBand
      id={RADIOS_SECTIONS.hunters}
      title="A radio for each hunter"
      lede="Each pairs with the hunter’s phone over Bluetooth and shares where they are with the party or club."
    >
      <ul className="border-t border-border">
        {HUNTER_RADIOS.map((radio) => (
          <RadioEntry key={radio.id} radio={radio}>
            <Seen radio={radio} />
          </RadioEntry>
        ))}
      </ul>
    </MarginBand>
  );
}

/** The club's optional relay: one entry, its two solar choices. */
function Relay() {
  return (
    <MarginBand
      id={RADIOS_SECTIONS.relay}
      title="A relay on high ground"
      lede="Optional, for clubs. Radios pass messages along for each other; one up high carries them across hollows."
    >
      <ul className="border-t border-border">
        <RadioEntry radio={RELAY_RADIO}>
          <ul className="grid gap-1 text-muted-foreground">
            {RELAY_RADIO.options.map((option) => (
              <li key={option.name}>
                {option.name} {approxPrice(option)}
              </li>
            ))}
            <li>Prices {PRICES_CHECKED}.</li>
          </ul>
        </RadioEntry>
      </ul>
    </MarginBand>
  );
}

export function Radios() {
  return (
    <>
      <PageHead
        title={RADIOS_H1}
        lede="Every hunter carries a small Meshtastic radio with GPS. These are the ones that suit the woods, what each costs and what each is best for."
      >
        <Cta to="beta" />
        <LinkButton
          link={{ label: 'Compare the radios', href: `#${RADIOS_SECTIONS.compare}` }}
          variant="outline"
        />
      </PageHead>

      <Needs />
      <Compare />
      <HunterRadios />

      <SignUpBand
        id={RADIOS_SECTIONS.beta}
        {...RADIOS_SIGN_UPS.middle}
        source="radios"
        lede={BETA_LIST_LEDE}
      />

      <Relay />

      <Band id={RADIOS_SECTIONS.setup}>
        <SectionHead id={headingId(RADIOS_SECTIONS.setup)} title="Set up in three steps" />
        <Steps steps={RADIO_SETUP} />
      </Band>

      <SignUpBand
        id={RADIOS_SECTIONS.list}
        {...RADIOS_SIGN_UPS.bottom}
        source="radios"
        lede={BETA_LIST_LEDE}
      />
    </>
  );
}
