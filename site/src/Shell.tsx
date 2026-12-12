import { breakpoints, FAVICON_ICO, FAVICON_SVG, logoMarkSvg } from '@huntclub/design';
import { APP_NAME, SAFETY_NOTE, VIEWPORT_META } from '@huntclub/shared';
import { Button, buttonVariants } from '@huntclub/ui/components/button';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@huntclub/ui/components/sheet';
import { focusRing, touchHit } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Menu as MenuIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { LinkButton, Wrap } from './layout';
import { WaitlistForm } from './forms/SiteForms';
import { MENU_LABEL, MENU_SHEET_ID, MENU_TOGGLE_ATTR } from './menu/menu';
import { jsonLd } from './structuredData';
import {
  canonicalUrl,
  FOOTER_GROUPS,
  GET_THE_APP,
  NAV_LINKS,
  JOIN_PAGE,
  OG_IMAGE,
  PAGE_PATHS,
  SIGN_IN,
  THEME_COLOR,
} from './routes';

/** Meshtastic's trademark notice: required wherever the name is used. */
export const MESHTASTIC_ATTRIBUTION = `Meshtastic® is a registered trademark of Meshtastic LLC. ${APP_NAME} is not affiliated with or endorsed by the Meshtastic project.`;

export interface PageAssets {
  /** The fingerprinted Archivo WOFF2 (preloaded; the stylesheet's @font-face). */
  readonly fontUrl: string;
  /**
   * The one stylesheet, a content-hashed file (no inline styles under the CSP): the font's
   * @font-face and the UI kit's Tailwind CSS (src/ui.css), its theme generated from
   * @huntclub/design.
   */
  readonly cssUrl: string;
  /** The home page's bookmark forward (HASH_FORWARD_SCRIPT) as a content-hashed file. */
  readonly forwardScriptUrl: string;
  /** The phone header menu's script (src/menu/main.ts), a self-hosted module on every page. */
  readonly menuScriptUrl: string;
  /** The forms' script (src/forms/main.ts): the footer's beta list form is on every page. */
  readonly formsScriptUrl: string;
}

/** What a page's head says about it (from the route registry). */
export interface PageMeta {
  readonly title: string;
  readonly description: string;
  /** The page's path: og:url, and the canonical URL unless noindex. No path: noindex. */
  readonly path?: string;
  /** Kept out of search results (no canonical), but still previewed when shared (/join). */
  readonly noindex?: boolean;
  /** The Open Graph card's path (ogImagePath): a large preview when shared. */
  readonly ogImage?: string;
  /** schema.org JSON-LD for the page (structuredData.ts). */
  readonly structuredData?: readonly object[];
  /**
   * A self-hosted classic script that runs before the page renders (the home page's
   * bookmark forward). Never inline: the CSP allows this origin's script files only.
   */
  readonly blockingScriptSrc?: string;
  /** A self-hosted module script (/join's), loaded after the page is parsed. */
  readonly scriptSrc?: string;
  /** Send no Referer from this page (/join: its URL holds an invite). */
  readonly noReferrer?: boolean;
}

/** A whole page: head from the registry, then header, main content and footer. */
export function Document(props: { meta: PageMeta; assets: PageAssets; children: ReactNode }) {
  const { meta, assets } = props;
  const url = meta.path === undefined ? undefined : canonicalUrl(meta.path);
  const indexed = url !== undefined && !meta.noindex;
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content={VIEWPORT_META} />
        {meta.noReferrer ? <meta name="referrer" content="no-referrer" /> : null}
        <title>{meta.title}</title>
        <meta name="description" content={meta.description} />
        {indexed ? <link rel="canonical" href={url} /> : <meta name="robots" content="noindex" />}
        {url ? (
          <>
            <meta property="og:type" content="website" />
            <meta property="og:site_name" content={APP_NAME} />
            <meta property="og:title" content={meta.title} />
            <meta property="og:description" content={meta.description} />
            <meta property="og:url" content={url} />
            {meta.ogImage ? (
              <>
                <meta property="og:image" content={canonicalUrl(meta.ogImage)} />
                <meta property="og:image:type" content="image/png" />
                <meta property="og:image:width" content={String(OG_IMAGE.width)} />
                <meta property="og:image:height" content={String(OG_IMAGE.height)} />
                <meta property="og:image:alt" content={meta.title} />
              </>
            ) : null}
            <meta name="twitter:card" content={meta.ogImage ? 'summary_large_image' : 'summary'} />
          </>
        ) : null}
        <meta name="theme-color" content={THEME_COLOR.dark} media="(prefers-color-scheme: dark)" />
        <meta
          name="theme-color"
          content={THEME_COLOR.light}
          media="(prefers-color-scheme: light)"
        />
        <link rel="icon" href={`/${FAVICON_ICO.file}`} sizes="48x48" />
        <link rel="icon" type="image/svg+xml" href={`/${FAVICON_SVG}`} />
        <link rel="preload" as="font" type="font/woff2" href={assets.fontUrl} crossOrigin="" />
        <link rel="stylesheet" href={assets.cssUrl} />
        {meta.blockingScriptSrc ? <script src={meta.blockingScriptSrc} /> : null}
        <script type="module" src={assets.menuScriptUrl} />
        {meta.path === JOIN_PAGE.path ? null : <script type="module" src={assets.formsScriptUrl} />}
        {meta.scriptSrc ? <script type="module" src={meta.scriptSrc} /> : null}
        {(meta.structuredData ?? []).map((data, i) => (
          <script
            key={i}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: jsonLd(data) }}
          />
        ))}
      </head>
      {/* The iPhone's notch and home indicator (viewport-fit=cover): the page keeps clear of them. */}
      <body className="pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        <a
          href="#main"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:z-50',
          )}
        >
          Skip to content
        </a>
        <Header current={meta.path} />
        <MenuSheet />
        <main id="main">{props.children}</main>
        <Footer current={meta.path} />
      </body>
    </html>
  );
}

/** The mark, transparent, painted with the theme (it shows in both). */
const MARK = { __html: logoMarkSvg({ background: 'none' }) };

/** The header's links: 14/500 muted in 32 tall, the current page on `--accent`. */
const NAV_LINK = cn(
  'inline-flex h-8 items-center rounded-md px-2.5 text-label text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground',
  touchHit,
  focusRing,
);

/** The phone header's widths: the menu button instead of the links (Tailwind's `lg` below). */
export const MENU_MEDIA = `(max-width: ${breakpoints.desktop - 1}px)`;

function Header(props: { current: string | undefined }) {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/85 backdrop-blur-md">
      <Wrap className="flex h-full items-center gap-6">
        <a
          href="/"
          className={cn(
            'flex shrink-0 items-center gap-2.5 text-brand [&_circle]:fill-foreground [&_circle:first-of-type]:fill-primary [&_g]:stroke-muted-foreground [&_svg]:size-6',
            touchHit,
            focusRing,
          )}
        >
          <span aria-hidden="true" dangerouslySetInnerHTML={MARK} />
          {APP_NAME}
        </a>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={NAV_LINK}
              aria-current={link.href === props.current ? 'page' : undefined}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <LinkButton link={SIGN_IN} variant="ghost" size="sm" />
          <LinkButton link={GET_THE_APP} size="sm" />
        </div>
        {/*
          Phones and tablets: the brand and this one button. The menu script (./menu, a
          self-hosted file on every page) opens the sheet; the footer repeats every link.
          The hero's orange button is above the fold there, so the header has none.
        */}
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto lg:hidden"
          aria-label={MENU_LABEL}
          aria-haspopup="dialog"
          aria-expanded="false"
          aria-controls={MENU_SHEET_ID}
          {...{ [MENU_TOGGLE_ATTR]: MENU_MEDIA }}
        >
          <MenuIcon aria-hidden="true" />
        </Button>
      </Wrap>
    </header>
  );
}

/** A row of the menu sheet: 48 tall, so the rows touch and never overlap on touch. */
const MENU_ROW = cn(
  'flex min-h-hit items-center rounded-md px-2 text-body font-medium hover:bg-accent',
  focusRing,
);

/**
 * The phone menu: the kit's Sheet from the top, drawn closed (the script opens it). Every link,
 * Sign in, then the one orange button.
 */
function MenuSheet() {
  return (
    <Sheet defaultOpen>
      <SheetContent id={MENU_SHEET_ID} side="top" closeLabel="Close menu" data-state="closed">
        <SheetHeader className="pb-0">
          <SheetTitle>{MENU_LABEL}</SheetTitle>
        </SheetHeader>
        <nav aria-label="Main menu" className="px-2">
          <ul>
            {[...NAV_LINKS, SIGN_IN].map((link) => (
              <li key={link.href}>
                <a href={link.href} className={MENU_ROW}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <SheetFooter className="pt-0">
          <LinkButton link={GET_THE_APP} className="w-full" />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** A footer link: 14 on a desktop (16 on touch), 48 tall rows on touch. */
const FOOTER_LINK = cn(
  'inline-flex min-h-8 items-center text-foreground hover:underline touch:min-h-hit',
  touchHit,
  focusRing,
);

/**
 * Pages without the footer's form: the download page has the whole form, and the /join invite
 * page loads only its own script (its URL holds an invite).
 */
const NO_FOOTER_FORM: readonly string[] = [PAGE_PATHS.download, JOIN_PAGE.path];

/**
 * The footer's short beta list form: the email and the box. Not on the download page, which has
 * the whole form.
 */
function FooterSignUp() {
  return (
    <section aria-labelledby="footer-beta" className="grid max-w-2xl gap-3 text-foreground">
      <div className="grid gap-1">
        <h2 id="footer-beta" className="text-title">
          Beta news by email
        </h2>
        <p className="text-muted-foreground">
          We'll email you when the beta opens and when the app is in the App Store.
        </p>
      </div>
      <WaitlistForm variant="short" />
    </section>
  );
}

function Footer(props: { current: string | undefined }) {
  return (
    <footer className="text-label text-muted-foreground">
      <Wrap className="grid gap-8 pt-8 pb-12">
        {props.current !== undefined && NO_FOOTER_FORM.includes(props.current) ? null : (
          <FooterSignUp />
        )}
        <nav aria-label="Footer" className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          {FOOTER_GROUPS.map((group) => (
            <div key={group.heading}>
              <h2 className="text-section-head text-muted-foreground">{group.heading}</h2>
              <ul aria-label={group.heading} className="mt-2">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} className={FOOTER_LINK}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="grid max-w-[72ch] gap-2 text-small">
          <p>{SAFETY_NOTE}</p>
          <p>{MESHTASTIC_ATTRIBUTION}</p>
        </div>
      </Wrap>
    </footer>
  );
}
