import { z } from 'zod';

/** EventBridge's schedule (an events.Rule's Scheduled Event): the comp-plans sweep, the metrics. */
const ScheduledEventSchema = z.object({ source: z.literal('aws.events') });

/** Whether a Lambda's event is its EventBridge schedule. */
export const isScheduledEvent = (event: unknown): boolean =>
  ScheduledEventSchema.safeParse(event).success;
