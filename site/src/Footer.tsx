// The site's footer: the short beta list form, the link columns, the safety note and the
// Meshtastic trademark notice. On every page (Shell.tsx).
import { APP_NAME, SAFETY_NOTE } from '@huntclub/shared';
import { FORM_SOURCES } from '@huntclub/shared/siteForms';
import { focusRing, touchHit } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { WaitlistForm } from './forms/WaitlistForm';
import { Wrap } from './layout';
import { JOIN_PAGE, PAGE_PATHS } from './routes';
import { FOOTER_GROUPS } from './links';

/** Meshtastic's trademark notice: required wherever the name is used. */
export const MESHTASTIC_ATTRIBUTION = `Meshtastic® is a registered trademark of Meshtastic LLC. ${APP_NAME} is not affiliated with or endorsed by the Meshtastic project.`;

/**
 * A footer link: 14 on a desktop (16 on touch), 48 tall rows on touch, and at least 48 wide there
 * ("FAQ", UI review 2026-12-17), the word where it was at the box's left.
 */
const FOOTER_LINK = cn(
  'inline-flex min-h-8 items-center text-foreground hover:underline touch:min-h-hit touch:min-w-hit',
  touchHit,
  focusRing,
);

/**
 * Pages without the footer's form, so no page has more than two: the home, download, clubs, radios
 * and about pages have the whole form (home, clubs, radios and about end with it), and the /join
 * invite page loads only its own script (its URL holds an invite).
 */
export const NO_FOOTER_FORM: readonly string[] = [
  PAGE_PATHS.home,
  PAGE_PATHS.download,
  PAGE_PATHS.clubs,
  PAGE_PATHS.radios,
  PAGE_PATHS.about,
  JOIN_PAGE.path,
];

/**
 * The page a footer form counts for: one of FORM_SOURCES (on /features and /pricing, with the
 * page's own form halfway down), or none on the pages without a form of their own.
 */
export const footerFormSource = (path: string | undefined) =>
  FORM_SOURCES.find((source) => PAGE_PATHS[source] === path);

/** The footer's short beta list form: the email and the box (not on NO_FOOTER_FORM's pages). */
function FooterSignUp(props: { current: string | undefined }) {
  return (
    <section
      aria-labelledby="footer-beta"
      className="grid max-w-section gap-3 text-foreground lg:col-span-5"
    >
      <div className="grid gap-1">
        <h2 id="footer-beta" className="text-title">
          Beta news by email
        </h2>
        <p className="text-muted-foreground">
          We'll email you when the beta opens and when the app is in the App Store.
        </p>
      </div>
      <WaitlistForm variant="short" source={footerFormSource(props.current)} />
    </section>
  );
}

export function Footer(props: { current: string | undefined }) {
  const form = !(props.current !== undefined && NO_FOOTER_FORM.includes(props.current));
  return (
    <footer className="text-label text-muted-foreground">
      {/* On a desktop the beta form and the link columns share the row (5 and 7 of 12). */}
      <Wrap className="grid gap-8 pt-8 pb-12 lg:grid-cols-12 lg:gap-x-12">
        {form ? <FooterSignUp current={props.current} /> : null}
        <nav
          aria-label="Footer"
          className={cn(
            'grid grid-cols-2 gap-6 sm:grid-cols-4',
            form ? 'lg:col-span-7' : 'lg:col-span-12',
          )}
        >
          {FOOTER_GROUPS.map((group) => (
            <div key={group.heading}>
              {/* A column's name, not a heading (order S3): the list carries it for screen readers. */}
              <p aria-hidden="true" className="text-section-head text-muted-foreground">
                {group.heading}
              </p>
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
        <div className="grid max-w-prose gap-2 text-small lg:col-span-12">
          <p>{SAFETY_NOTE}</p>
          <p>{MESHTASTIC_ATTRIBUTION}</p>
        </div>
      </Wrap>
    </footer>
  );
}
