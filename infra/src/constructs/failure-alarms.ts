import { Duration } from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';
import type { NodeLambda } from './node-lambda';

/**
 * A failure alarm (SEC-007): any unhandled error or throttle in a 5-minute period. Each alarm
 * reads two metrics; CloudWatch's free tier covers 10 alarm metrics a month (past it, $0.10 per
 * metric a month).
 */
export const FAILURE_ALARM = {
  period: Duration.minutes(5),
  threshold: 1,
} as const;

export interface FailureAlarmsProps {
  /** Shown as the notification's sender. */
  readonly displayName: string;
  /** Subscribed to the topic when set (the address confirms the subscription by email). */
  readonly email?: string;
}

/** An SNS topic (TLS only, free) and the failure alarms that notify it. */
export class FailureAlarms extends Construct {
  readonly topic: sns.Topic;

  constructor(scope: Construct, id: string, props: FailureAlarmsProps) {
    super(scope, id);
    this.topic = new sns.Topic(this, 'Topic', { displayName: props.displayName, enforceSSL: true });
    if (props.email) this.topic.addSubscription(new subscriptions.EmailSubscription(props.email));
  }

  /** Alarms (in the function's own scope) when it fails or is throttled. */
  watch(fn: NodeLambda, name: string): cloudwatch.Alarm {
    const metric = { period: FAILURE_ALARM.period, statistic: cloudwatch.Stats.SUM };
    const alarm = new cloudwatch.Alarm(fn, 'FailureAlarm', {
      alarmDescription: `${name}: unhandled errors or throttles (SEC-007)`,
      metric: new cloudwatch.MathExpression({
        expression: 'errors + throttles',
        label: 'Errors and throttles',
        period: FAILURE_ALARM.period,
        usingMetrics: {
          errors: fn.function.metricErrors(metric),
          throttles: fn.function.metricThrottles(metric),
        },
      }),
      threshold: FAILURE_ALARM.threshold,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    alarm.addAlarmAction(new cloudwatchActions.SnsAction(this.topic));
    return alarm;
  }
}
