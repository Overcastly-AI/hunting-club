import { LOGO_ATTR, logoMarkSvg } from '@huntclub/design/logo';
import { APP_NAME } from '@huntclub/shared/app';
import { cn } from '@huntclub/ui/lib/utils';

/**
 * The bare mark (Design's header spec: no plate), from the small master, its lines in the text
 * color of the theme it sits on. Generated markup from the logo source, never user input.
 */
const MARK = { __html: logoMarkSvg({ variant: 'small', bare: true }) };

/** The logo mark. Decorative: the app name is always written beside it. */
export function LogoMark(props: { className?: string }) {
  return (
    <span
      {...{ [LOGO_ATTR]: 'mark' }}
      aria-hidden="true"
      className={props.className}
      dangerouslySetInnerHTML={MARK}
    />
  );
}

/**
 * The header lockup: the bare mark and the wordmark as live Archivo text, sized and spaced by the
 * generated lockup CSS (@huntclub/design LOGO_LOCKUP).
 */
export function Lockup(props: { className?: string }) {
  return (
    <span {...{ [LOGO_ATTR]: 'lockup' }} className={cn(props.className)}>
      <LogoMark />
      <span>{APP_NAME}</span>
    </span>
  );
}
