import { breakpoints, FAVICON_LINKS, LOGO_ATTR, logoMarkSvg } from '@huntclub/design';
import { APP_NAME, VIEWPORT_META } from '@huntclub/shared';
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
import { Cta, LinkButton, Wrap } from './layout';
import { Footer } from './Footer';
import { MENU_LABEL, MENU_SHEET_ID, MENU_TOGGLE_ATTR } from './menu/menu';
import { jsonLd } from './structuredData';
import {
  canonicalUrl,
  NAV_LINKS,
  JOIN_PAGE,
  OG_IMAGE,
  OG_LOCALE,
  SIGN_IN,
  THEME_COLOR,
} from './routes';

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
  /** The visit count's script (src/analytics/main.ts), on every page and /join. */
  readonly pageViewScriptUrl: string;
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
  /** The preview's title, when it is not the page's <title> (/join: the card's own headline). */
  readonly ogTitle?: string;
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
  const ogTitle = meta.ogTitle ?? meta.title;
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
            <meta property="og:locale" content={OG_LOCALE} />
            <meta property="og:title" content={ogTitle} />
            <meta property="og:description" content={meta.description} />
            <meta property="og:url" content={url} />
            {meta.ogImage ? (
              <>
                <meta property="og:image" content={canonicalUrl(meta.ogImage)} />
                <meta property="og:image:type" content="image/png" />
                <meta property="og:image:width" content={String(OG_IMAGE.width)} />
                <meta property="og:image:height" content={String(OG_IMAGE.height)} />
                <meta property="og:image:alt" content={ogTitle} />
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
        {FAVICON_LINKS.map((link) => (
          <link key={`${link.rel}${link.href}`} {...link} />
        ))}
        <link rel="preload" as="font" type="font/woff2" href={assets.fontUrl} crossOrigin="" />
        <link rel="stylesheet" href={assets.cssUrl} />
        {meta.blockingScriptSrc ? <script src={meta.blockingScriptSrc} /> : null}
        <script type="module" src={assets.menuScriptUrl} />
        {meta.path === JOIN_PAGE.path ? null : <script type="module" src={assets.formsScriptUrl} />}
        <script type="module" src={assets.pageViewScriptUrl} />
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

/** The bare mark (no plate), its lines in the theme's text color: it shows in both themes. */
const MARK = { __html: logoMarkSvg({ variant: 'small', bare: true }) };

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
        <a href="/" {...{ [LOGO_ATTR]: 'lockup' }} className={cn('shrink-0', touchHit, focusRing)}>
          <span {...{ [LOGO_ATTR]: 'mark' }} aria-hidden="true" dangerouslySetInnerHTML={MARK} />
          <span>{APP_NAME}</span>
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
          <Cta to="beta" size="sm" />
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
          {/* The dialog's name, not a heading: the page's first heading is its H1 (order S3). */}
          <SheetTitle asChild>
            <p>{MENU_LABEL}</p>
          </SheetTitle>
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
          <Cta to="beta" className="w-full" />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
