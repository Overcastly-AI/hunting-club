// The comp-plans Lambda and the club API's side of it (product order item 9), with no database:
// a grant runs as the operator who asked and its refusal comes back as the same error; the
// schedule ends the grants that are due; anything else is refused. DynamoDB Local runs the rest
// (compPlans.db.test.ts).
import { ClubDataError, SERVICE, userActor } from '@huntclub/club-data';
import { compPlanGranter, createCompPlans } from '../compPlans';

const CLUB = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-0000000000aa';
const REQUEST = { clubId: CLUB, until: '2027-05-31' };
const PLAN = { clubId: CLUB, clubName: 'Pilot Lodge', paidThrough: '2027-05-31T23:59:59.999Z' };

const data = {
  grantCompPlan: jest.fn(async () => PLAN),
  endCompPlans: jest.fn(async () => 2),
};
const lambda = createCompPlans({ data });
const granter = compPlanGranter((payload) => lambda(payload));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

describe('the comp-plans Lambda', () => {
  it('grants as the operator the club API names, and answers the plan', async () => {
    expect(await granter(OWNER, REQUEST)).toEqual(PLAN);
    expect(data.grantCompPlan).toHaveBeenCalledWith(userActor(OWNER), REQUEST);
  });

  it("gives back club-data's refusal as the same error", async () => {
    data.grantCompPlan.mockRejectedValueOnce(new ClubDataError('forbidden'));
    await expect(granter(OWNER, REQUEST)).rejects.toMatchObject({
      name: 'ClubDataError',
      code: 'forbidden',
    });
    data.grantCompPlan.mockRejectedValueOnce(new Error('DynamoDB is down'));
    await expect(granter(OWNER, REQUEST)).rejects.toThrow('DynamoDB is down');
  });

  it('ends the grants that are due on its schedule, as the service', async () => {
    expect(await lambda({ source: 'aws.events', 'detail-type': 'Scheduled Event' })).toEqual({
      ended: 2,
    });
    expect(data.endCompPlans).toHaveBeenCalledWith(SERVICE);
  });

  it('refuses anything else, and an answer that is not one', async () => {
    await expect(lambda({ grant: { userId: OWNER, request: { clubId: CLUB } } })).rejects.toThrow();
    await expect(lambda({ source: 'aws.s3' })).rejects.toThrow();
    await expect(compPlanGranter(async () => ({ ok: true }))(OWNER, REQUEST)).rejects.toThrow();
    expect(data.grantCompPlan).not.toHaveBeenCalled();
  });
});
