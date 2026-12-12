import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@huntclub/ui/components/sheet';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { Cta } from './layout';
import { MENU_LABEL, MENU_SHEET_ID } from './menu/menu';
import { NAV_LINKS, SIGN_IN } from './routes';

/** A row of the menu sheet: 48 tall, so the rows touch and never overlap on touch. */
const MENU_ROW = cn(
  'flex min-h-hit items-center rounded-md px-2 text-body font-medium hover:bg-accent',
  focusRing,
);

/**
 * The phone menu: the kit's Sheet from the top, drawn closed (the script opens it). Every link,
 * Sign in, then the one orange button.
 */
export function MenuSheet() {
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
