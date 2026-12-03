import { logoMarkSvg } from '@huntclub/design';

/** The logo mark as an image source (a data: URL, which the CSP's img-src allows). */
const LOGO_SRC = `data:image/svg+xml,${encodeURIComponent(logoMarkSvg())}`;

/** The logo mark's size beside the app's name (redesign spec 6.3). */
export const LOGO_SIZE = 24;

/** The logo mark. Decorative: the app name is always written beside it. */
export function LogoMark(props: { size?: number; className?: string }) {
  const size = props.size ?? LOGO_SIZE;
  return <img className={props.className} src={LOGO_SRC} alt="" width={size} height={size} />;
}
