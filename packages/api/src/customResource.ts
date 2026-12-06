// A CloudFormation custom resource answered by one of our own scheduled Lambdas, so a deploy can
// run the Lambda once and wait for it without a second (CDK provider) Lambda. No AWS types
// dependency: only the fields we read. Never logs the event (its ResponseURL is a signed URL).

export interface CustomResourceEvent {
  readonly RequestType: 'Create' | 'Update' | 'Delete';
  /** Pre-signed S3 URL that takes the one answer. */
  readonly ResponseURL: string;
  readonly StackId: string;
  readonly RequestId: string;
  readonly LogicalResourceId: string;
  /** Absent on Create. */
  readonly PhysicalResourceId?: string;
}

/** Whether a Lambda event is CloudFormation's (rather than, say, an EventBridge schedule's). */
export function isCustomResourceEvent(event: unknown): event is CustomResourceEvent {
  const e = event as Partial<Record<keyof CustomResourceEvent, unknown>> | null;
  return (
    typeof e === 'object' &&
    e !== null &&
    ['Create', 'Update', 'Delete'].includes(e.RequestType as string) &&
    typeof e.ResponseURL === 'string' &&
    typeof e.StackId === 'string' &&
    typeof e.RequestId === 'string' &&
    typeof e.LogicalResourceId === 'string'
  );
}

export interface CustomResourceDeps {
  /** Runs on Create and Update; a throw fails the deploy with its message. */
  run: () => Promise<unknown>;
  /** The resource's fixed id (the same on every update, so nothing is ever replaced). */
  physicalResourceId: string;
  /** PUTs the answer to the ResponseURL. */
  send: (url: string, body: string) => Promise<{ status: number }>;
}

/**
 * Runs the work for a Create or Update (a Delete has nothing to undo) and always answers
 * CloudFormation, which otherwise waits out the resource's service timeout.
 */
export async function answerCustomResource(
  event: CustomResourceEvent,
  deps: CustomResourceDeps,
): Promise<'SUCCESS' | 'FAILED'> {
  let reason: string | undefined;
  if (event.RequestType !== 'Delete') {
    try {
      await deps.run();
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }
  }
  const status = reason === undefined ? 'SUCCESS' : 'FAILED';
  const answer = {
    Status: status,
    ...(reason === undefined ? {} : { Reason: reason }),
    PhysicalResourceId: event.PhysicalResourceId ?? deps.physicalResourceId,
    StackId: event.StackId,
    RequestId: event.RequestId,
    LogicalResourceId: event.LogicalResourceId,
  };
  const res = await deps.send(event.ResponseURL, JSON.stringify(answer));
  if (res.status !== 200) throw new Error(`CloudFormation answer failed (${res.status})`);
  return status;
}
