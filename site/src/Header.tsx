import { breakpoints, LOGO_ATTR, logoMarkSvg } from '@huntclub/design';
import { APP_NAME } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { focusRing, touchHit } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Menu as MenuIcon } from 'lucide-react';
import { Cta, LinkButton, Wrap } from './layout';
import { MENU_LABEL, MENU_SHEET_ID, MENU_TOGGLE_ATTR } from './menu/menu';
import { NAV_LINKS, SIGN_IN } from './links';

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

/** The sticky site header: the brand, the links (desktop) or the menu button (phones). */
export function Header(props: { current: string | undefined }) {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/85 backdrop-blur-md">
      <Wrap className="flex h-full items-center gap-6">
        {/* 48 tall in the 56 header (UI review 2026-12-17: the link itself, not only its hit). */}
        <a
          href="/"
          {...{ [LOGO_ATTR]: 'lockup' }}
          className={cn('min-h-hit shrink-0', touchHit, focusRing)}
        >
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
