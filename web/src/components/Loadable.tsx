import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Button } from '@huntclub/ui/components/button';
import { CircleAlert, CloudOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { PAGE_COLUMN } from '../shell/layout';
import { edgeLayout, Loading, type LoadingLayout } from './Loading';
import { AdminsOnly, NoClub, NoClubAccess } from './NoClub';
import { isLoading, type AsyncResult, type AsyncState } from './useAsync';

/** What Loadable reads of a query: its state, and Try again. */
type Loaded<T> = AsyncState<T> & Pick<AsyncResult<T>, 'reload'>;

/** Said while a reload failed for lack of a connection and the last good data stays up. */
export const STALE_NOTICE = 'No connection to the club service. Showing what was last loaded.';

/**
 * Renders loading and error states the same way on every page. `noClub` replaces the
 * standard "Create your club first" for a page that has something to show before a club.
 * `padded`: on a page where the map is the page, the states get the page's column.
 * `skeleton`: the placeholder's layout while loading, matching the page (default `page`);
 * a map page's placeholder runs edge to edge, never padded. Loaded content shown while it loads again
 * behind (a cached value, a reload) is aria-busy until the fresh value lands.
 */
export function Loadable<T>(props: {
  state: Loaded<T>;
  children: (value: T) => ReactNode;
  noClub?: ReactNode;
  padded?: boolean;
  skeleton?: LoadingLayout;
  /** False: the page says a failed reload itself (My club, over its map). */
  staleNotice?: boolean;
}) {
  const { state } = props;
  const pad = (node: ReactNode) =>
    props.padded ? <div className={PAGE_COLUMN}>{node}</div> : node;
  if (state.status === 'loading') {
    const loading = <Loading layout={props.skeleton} />;
    return edgeLayout(props.skeleton) ? loading : pad(loading);
  }
  if (state.status === 'noClub') return pad(props.noClub ?? <NoClub />);
  if (state.status === 'noAccess') return pad(<NoClubAccess onStart={state.reload} />);
  if (state.status === 'adminOnly') return pad(<AdminsOnly />);
  if (state.status === 'error') {
    return pad(
      <Alert variant="destructive" role="alert" className="mt-6">
        <CircleAlert aria-hidden />
        <AlertDescription>
          <p className="m-0">{state.message}</p>
          <Button variant="outline" size="sm" onClick={state.reload}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>,
    );
  }
  // A box of its own only for aria-busy: `contents` leaves the page's layout as it was.
  return (
    <div data-slot="loaded" className="contents" aria-busy={isLoading(state) || undefined}>
      {state.stale && props.staleNotice !== false ? (
        <StaleNotice state={state} className="mb-4" />
      ) : null}
      {props.children(state.value)}
    </div>
  );
}

/**
 * Said over what was last loaded while a reload failed: no connection (it comes back by itself),
 * or what went wrong, with Try again.
 */
export function StaleNotice(props: {
  state: Pick<Extract<AsyncState<unknown>, { status: 'ready' }>, 'problem'> & {
    reload: () => void;
  };
  className?: string;
}) {
  const { problem } = props.state;
  return (
    <Alert variant="warning" {...(problem ? { role: 'alert' } : {})} className={props.className}>
      {problem ? <CircleAlert aria-hidden /> : <CloudOff aria-hidden />}
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{problem ? `Showing what was last loaded. ${problem}` : STALE_NOTICE}</span>
        {problem ? (
          <Button variant="outline" size="sm" onClick={props.state.reload}>
            Try again
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
