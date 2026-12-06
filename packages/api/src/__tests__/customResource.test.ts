import {
  answerCustomResource,
  isCustomResourceEvent,
  type CustomResourceEvent,
} from '../customResource';

const EVENT: CustomResourceEvent = {
  RequestType: 'Create',
  ResponseURL: 'https://answers.test/signed',
  StackId: 'stack',
  RequestId: 'request',
  LogicalResourceId: 'Copy',
};

function answer(event: CustomResourceEvent, run: () => Promise<unknown>, status = 200) {
  const send = jest.fn(async (_url: string, _body: string) => ({ status }));
  const result = answerCustomResource(event, { run, physicalResourceId: 'copy', send });
  return { result, send, body: async () => JSON.parse(send.mock.calls[0]![1]) as unknown };
}

describe('isCustomResourceEvent', () => {
  it('tells a deploy from a schedule', () => {
    expect(isCustomResourceEvent(EVENT)).toBe(true);
    expect(isCustomResourceEvent({ 'detail-type': 'Scheduled Event', source: 'aws.events' })).toBe(
      false,
    );
    expect(isCustomResourceEvent({ ...EVENT, RequestType: 'Other' })).toBe(false);
    expect(isCustomResourceEvent(null)).toBe(false);
  });
});

describe('answerCustomResource', () => {
  it.each(['Create', 'Update'] as const)(
    'runs the work on %s and answers SUCCESS',
    async (type) => {
      const run = jest.fn(async () => undefined);
      const event = {
        ...EVENT,
        RequestType: type,
        PhysicalResourceId: type === 'Update' ? 'old' : undefined,
      };
      const { result, send, body } = answer(event, run);
      expect(await result).toBe('SUCCESS');
      expect(run).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]![0]).toBe(EVENT.ResponseURL);
      expect(await body()).toEqual({
        Status: 'SUCCESS',
        PhysicalResourceId: type === 'Update' ? 'old' : 'copy',
        StackId: 'stack',
        RequestId: 'request',
        LogicalResourceId: 'Copy',
      });
    },
  );

  it('answers FAILED with the reason when the work throws', async () => {
    const { result, body } = answer(EVENT, async () => {
      throw new Error('upstream 503');
    });
    expect(await result).toBe('FAILED');
    expect(await body()).toMatchObject({ Status: 'FAILED', Reason: 'upstream 503' });
  });

  it('does nothing on Delete but answer', async () => {
    const run = jest.fn(async () => undefined);
    const { result } = answer({ ...EVENT, RequestType: 'Delete', PhysicalResourceId: 'copy' }, run);
    expect(await result).toBe('SUCCESS');
    expect(run).not.toHaveBeenCalled();
  });

  it('throws when CloudFormation does not take the answer', async () => {
    await expect(answer(EVENT, async () => undefined, 403).result).rejects.toThrow('(403)');
  });
});
