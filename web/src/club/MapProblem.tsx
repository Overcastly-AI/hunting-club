import { StaleNotice } from '../components/Loadable';

/**
 * What went wrong loading the club, over the map (never instead of it), with Try again: the
 * last good club stays on the map under it.
 */
export function MapProblem(props: { state: { problem?: string; reload: () => void } }) {
  return <StaleNotice state={props.state} className="shadow-md" />;
}
