import { Alert, AlertDescription, AlertTitle } from '@huntclub/ui/components/alert';
import { CircleCheck } from 'lucide-react';
import type { ClubApi } from '../api/types';
import { LineShape } from '../components/shapes';
import { useAsync } from '../components/useAsync';
import { startPlanStep } from '../pages/Billing';
import { pageHref } from '../shell/routes';

/**
 * Said once a club is made: its next step on Billing, in Billing's words (startPlanStep). No free
 * trial is promised to an account that used its own (trialAvailable), nor before the answer comes
 * (its line's place is held meanwhile).
 */
export function ClubCreated(props: { api: ClubApi }) {
  const trial = useAsync(() => props.api.getTrialAvailable(), [props.api], {
    what: 'the free trial',
  });
  return (
    <Alert variant="success">
      <CircleCheck aria-hidden />
      <AlertTitle>Club created</AlertTitle>
      <AlertDescription>
        {trial.status === 'loading' ? (
          // The line's place while the answer comes, so the Alert never grows under it.
          <LineShape className="w-64" />
        ) : (
          <p className="m-0">
            {startPlanStep(trial.status === 'ready' && trial.value)} on{' '}
            <a className="font-medium text-current underline" href={pageHref('billing')}>
              Billing
            </a>
            .
          </p>
        )}
      </AlertDescription>
    </Alert>
  );
}
