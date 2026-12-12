import {
  ClubApiRequestError,
  type CompPlan,
  CompPlanGrantSchema,
  compPlanDays,
  requestFailedMessage,
} from '@huntclub/shared';
import { Input } from '@huntclub/ui/components/input';
import { CalendarCheck, Handshake } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { ClubApi } from '../api/types';
import { BusyButton } from '../components/BusyButton';
import { EmptyState } from '../components/EmptyState';
import { FormError } from '../components/FormError';
import { formActions, formColumn, formNote } from '../components/formText';
import { LabelledField, useFirstInvalidFocus } from '../components/LabelledField';
import { Loadable } from '../components/Loadable';
import { QUERIES } from '../components/queryCache';
import { useToast } from '../components/Toasts';
import { useAsync } from '../components/useAsync';
import { useBusyAction } from '../components/useBusyAction';
import { formatDate } from '../format';
import { LOG_ENTRY } from '../shell/layout';
import { PILOT_COPY } from './operatorCopy';

/**
 * The Operator area's pilot clubs (product order item 9): each club on a complimentary club plan,
 * the soonest to end first, and the form that gives one (POST /operator/comp-plans). The club
 * API refuses both to anyone but an operator (403), whatever the page does.
 */
export function PilotClubs(props: { api: ClubApi }) {
  const headingId = useId();
  const state = useAsync(() => props.api.listCompPlans(), [props.api], {
    cache: QUERIES.compPlans,
    accountWide: true,
    what: 'the pilot clubs',
  });
  return (
    <section aria-labelledby={headingId} className="mt-10 grid gap-1">
      <h2 id={headingId} className="m-0 text-title">
        {PILOT_COPY.title}
      </h2>
      <p className={formNote}>{PILOT_COPY.note}</p>
      <Loadable state={state} skeleton="table">
        {(plans) => <PilotList plans={plans} />}
      </Loadable>
      <GrantForm api={props.api} />
    </section>
  );
}

function PilotList(props: { plans: readonly CompPlan[] }) {
  if (props.plans.length === 0)
    return (
      <EmptyState
        icon={Handshake}
        title={PILOT_COPY.emptyTitle}
        titleAs="h3"
        placement="page"
        className="mt-4"
      >
        {PILOT_COPY.empty}
      </EmptyState>
    );
  return (
    <ol aria-label={PILOT_COPY.listLabel} className="m-0 mt-2 list-none divide-y divide-border p-0">
      {props.plans.map((plan) => (
        <li key={plan.clubId} className={LOG_ENTRY}>
          <p className="m-0 grid text-label text-muted-foreground">
            {PILOT_COPY.lastDay}
            <time dateTime={plan.paidThrough} className="font-semibold text-foreground">
              {formatDate(plan.paidThrough)}
            </time>
          </p>
          <div className="grid min-w-0 gap-1">
            <h3 className="m-0 text-title">{plan.clubName ?? PILOT_COPY.clubGone}</h3>
            <p className="m-0 text-label break-all text-muted-foreground tabular-nums">
              {plan.clubId}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

type Problem = { clubId?: string; until?: string; failed?: string };

/** What a refused grant says: the club API's code in the form's own words, never its message. */
function refusal(error: unknown): Problem {
  if (error instanceof ClubApiRequestError) {
    if (error.code === 'not_found') return { clubId: PILOT_COPY.notFound };
    if (error.code === 'conflict') return { clubId: PILOT_COPY.paying };
    if (error.code === 'invalid') return { until: PILOT_COPY.badDay };
  }
  return { failed: requestFailedMessage(PILOT_COPY.failed, error) };
}

/** The grant form's state: what is typed, whether it is sending, and what is refused. */
function useGrant(api: ClubApi) {
  const toast = useToast();
  const { ref, focusFirstInvalid } = useFirstInvalidFocus();
  const [clubId, setClubId] = useState('');
  const [until, setUntil] = useState('');
  const { busy, failed, setFailed: setProblem, run } = useBusyAction<Problem>();
  const days = compPlanDays(Date.now());

  /** Checked here as the club API checks them, so a refusal names the field to fix. */
  const check = () => {
    const request = CompPlanGrantSchema.safeParse({ clubId: clubId.trim(), until });
    const dayOk = until >= days.min && until <= days.max;
    if (request.success && dayOk) return request.data;
    setProblem({
      ...(CompPlanGrantSchema.shape.clubId.safeParse(clubId.trim()).success
        ? {}
        : { clubId: PILOT_COPY.badId }),
      ...(dayOk ? {} : { until: PILOT_COPY.badDay }),
    });
    focusFirstInvalid();
    return null;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const request = check();
    if (!request) return;
    await run(
      async () => {
        const plan = await api.grantCompPlan(request);
        const day = formatDate(plan.paidThrough);
        toast({ tone: 'success', title: PILOT_COPY.given(plan.clubName ?? plan.clubId, day) });
        setClubId('');
        setUntil('');
      },
      (error) => {
        focusFirstInvalid();
        return refusal(error);
      },
    );
  };
  const problem = failed ?? {};
  return { ref, clubId, setClubId, until, setUntil, busy, problem, days, submit };
}

/** Give a club a pilot plan: its ID and its last day. */
function GrantForm(props: { api: ClubApi }) {
  const headingId = useId();
  const form = useGrant(props.api);
  return (
    <form
      ref={form.ref}
      aria-labelledby={headingId}
      className={`${formColumn} mt-8`}
      onSubmit={(e) => void form.submit(e)}
      noValidate
    >
      <h3 id={headingId} className="m-0 text-title">
        {PILOT_COPY.formTitle}
      </h3>
      <p className={formNote}>{PILOT_COPY.formNote}</p>
      <GrantFields form={form} />
      <div className={formActions}>
        <BusyButton
          type="submit"
          busy={form.busy}
          busyLabel={PILOT_COPY.giving}
          icon={<CalendarCheck aria-hidden />}
        >
          {PILOT_COPY.give}
        </BusyButton>
      </div>
      <FormError>{form.problem.failed}</FormError>
    </form>
  );
}

/** The club's ID and the plan's last day (a date picker held to the days a grant may end). */
function GrantFields(props: { form: ReturnType<typeof useGrant> }) {
  const { form } = props;
  return (
    <>
      <LabelledField
        label={PILOT_COPY.clubId}
        hint={PILOT_COPY.clubIdHint}
        error={form.problem.clubId}
      >
        {(a11y) => (
          <Input
            {...a11y}
            required
            autoComplete="off"
            spellCheck={false}
            value={form.clubId}
            onChange={(e) => form.setClubId(e.target.value)}
          />
        )}
      </LabelledField>
      <LabelledField
        label={PILOT_COPY.until}
        hint={PILOT_COPY.untilHint}
        error={form.problem.until}
      >
        {(a11y) => (
          <Input
            {...a11y}
            type="date"
            required
            min={form.days.min}
            max={form.days.max}
            value={form.until}
            onChange={(e) => form.setUntil(e.target.value)}
          />
        )}
      </LabelledField>
    </>
  );
}
