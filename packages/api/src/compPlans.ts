/**
 * Complimentary club plans (product order item 9) across two Lambdas. The club API may never
 * write a billing partition (its IAM denies it), so an operator's grant goes to the comp-plans
 * Lambda, which may: the club API checks the caller is an operator (club-data authz) and invokes
 * it synchronously with the verified account and the request; the Lambda checks again and grants
 * (club-data grantCompPlan). EventBridge also runs it hourly to end the grants whose last day has
 * passed (club-data endCompPlans). Nothing here logs an id, a name or a date.
 */
import {
  ClubDataError,
  type ClubData,
  isClubDataError,
  SERVICE,
  userActor,
} from '@huntclub/club-data';
import {
  CLUB_API_ERRORS,
  type CompPlan,
  type CompPlanGrant,
  CompPlanGrantSchema,
  CompPlanSchema,
  userIdSchema,
} from '@huntclub/shared';
import { z } from 'zod';
import { log } from './log';

/** What the club API sends the comp-plans Lambda: an operator's grant (who, and the request). */
export const CompPlanInvokeSchema = z.strictObject({
  grant: z.strictObject({ userId: userIdSchema, request: CompPlanGrantSchema }),
});
export type CompPlanInvoke = z.infer<typeof CompPlanInvokeSchema>;

/** The Lambda's answer to a grant: the plan, or club-data's refusal (its code and words). */
const CompPlanAnswerSchema = z.union([
  z.strictObject({ plan: CompPlanSchema }),
  z.strictObject({ error: z.strictObject({ code: z.enum(CLUB_API_ERRORS), message: z.string() }) }),
]);
type CompPlanAnswer = z.infer<typeof CompPlanAnswerSchema>;

/** EventBridge's schedule (an events.Rule's Scheduled Event). */
const ScheduledEventSchema = z.object({ source: z.literal('aws.events') });

/** The comp-plans Lambda's work: club-data's grant and sweep. */
export interface CompPlansDeps {
  data: Pick<ClubData, 'grantCompPlan' | 'endCompPlans'>;
}

/**
 * The comp-plans Lambda: an operator's grant from the club API (answered with the plan or the
 * refusal), or the hourly schedule (ends the grants whose last day passed). Anything else is
 * refused (thrown: it is neither caller).
 */
export function createCompPlans(deps: CompPlansDeps) {
  return async (event: unknown): Promise<CompPlanAnswer | { ended: number }> => {
    const invoke = CompPlanInvokeSchema.safeParse(event);
    if (invoke.success) {
      const { userId, request } = invoke.data.grant;
      try {
        return { plan: await deps.data.grantCompPlan(userActor(userId), request) };
      } catch (error) {
        if (!isClubDataError(error)) throw error;
        log.info('comp-plans', { action: 'grant', code: error.code });
        return { error: { code: error.code, message: error.message } };
      }
    }
    if (!ScheduledEventSchema.safeParse(event).success) {
      throw new Error('comp-plans: neither a grant nor the schedule');
    }
    const ended = await deps.data.endCompPlans(SERVICE);
    log.info('comp-plans', { action: 'sweep', ended });
    return { ended };
  };
}

/**
 * The club API's grant (ClubApiDeps.grantCompPlan): `invoke` sends the payload to the comp-plans
 * Lambda and gives back its answer (clients.ts compPlansInvoker); a refusal comes back as the
 * same ClubDataError, so the caller gets the same status.
 */
export function compPlanGranter(
  invoke: (payload: CompPlanInvoke) => Promise<unknown>,
): (userId: string, request: CompPlanGrant) => Promise<CompPlan> {
  return async (userId, request) => {
    const answer = CompPlanAnswerSchema.parse(await invoke({ grant: { userId, request } }));
    if ('error' in answer) throw new ClubDataError(answer.error.code, answer.error.message);
    return answer.plan;
  };
}
