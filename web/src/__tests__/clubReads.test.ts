import { CLUB_READS_KEPT_MS, forgetClubReads, keepingReads } from '../api/clubReads';
import { adminApi } from '../api/admin';
import { fakeClubClient, OTHER_CLUBS, otherClub, sampleData } from '../testing/fakeClubApi';

/** The sample club's client with every call counted, kept by keepingReads on a clock we move. */
function kept() {
  const data = sampleData();
  const network = fakeClubClient(data);
  const clock = { now: 1_000 };
  const { client, forget } = keepingReads(network, () => clock.now);
  const clubId = data.club!.id;
  return { data, network, client, forget, clock, clubId };
}

describe('keepingReads (job X04: each thing asked for once)', () => {
  it('answers the same read from one request, while it is under way and after', async () => {
    const { network, client, clubId } = kept();
    const getClub = vi.spyOn(network, 'getClub');
    const [a, b] = await Promise.all([client.getClub(clubId), client.getClub(clubId)]);
    expect(await client.getClub(clubId)).toBe(a);
    expect(b).toBe(a);
    expect(getClub).toHaveBeenCalledTimes(1);
  });

  it('asks again once the answer is older than CLUB_READS_KEPT_MS', async () => {
    const { network, client, clock, clubId } = kept();
    const listMembers = vi.spyOn(network, 'listMembers');
    await client.listMembers(clubId);
    clock.now += CLUB_READS_KEPT_MS - 1;
    await client.listMembers(clubId);
    expect(listMembers).toHaveBeenCalledTimes(1);
    clock.now += 1;
    await client.listMembers(clubId);
    expect(listMembers).toHaveBeenCalledTimes(2);
  });

  it('keeps each club apart: the club id is part of the key', async () => {
    const { network, client, clubId } = kept();
    const listStands = vi.spyOn(network, 'listStands');
    await client.listStands(clubId);
    await client.listStands(OTHER_CLUBS[0].id);
    expect(listStands).toHaveBeenCalledTimes(2);
  });
});

describe('keepingReads: what drops what it kept', () => {
  it('drops everything kept after any change, whether it went through or not', async () => {
    const { network, client, clubId } = kept();
    const listStands = vi.spyOn(network, 'listStands');
    await client.listStands(clubId);
    await client.deleteStand(clubId, 'no-such-stand').catch(() => undefined);
    await client.listStands(clubId);
    expect(listStands).toHaveBeenCalledTimes(2);
  });

  it('never keeps a refusal, nor the club key', async () => {
    const { network, client, clubId } = kept();
    const getSubscription = vi
      .spyOn(network, 'getSubscription')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(client.getSubscription(clubId)).rejects.toThrow('Failed to fetch');
    await client.getSubscription(clubId);
    expect(getSubscription).toHaveBeenCalledTimes(2);
    const getClubSecret = vi.spyOn(network, 'getClubSecret');
    await client.getClubSecret(clubId);
    await client.getClubSecret(clubId);
    expect(getClubSecret).toHaveBeenCalledTimes(2);
  });

  it('forgets on forget() and forgetClubReads() (a page reload)', async () => {
    const { network, client, forget, clubId } = kept();
    const getClub = vi.spyOn(network, 'getClub');
    await client.getClub(clubId);
    forget();
    await client.getClub(clubId);
    forgetClubReads();
    await client.getClub(clubId);
    expect(getClub).toHaveBeenCalledTimes(3);
  });
});

describe('the admin API keeps what it read for the next page', () => {
  it('asks for the plan once for the plan, the trial and the checkout time', async () => {
    const network = fakeClubClient(sampleData());
    const getSubscription = vi.spyOn(network, 'getSubscription');
    const api = adminApi(network);
    await api.getSubscription();
    await api.getTrialAvailable();
    await api.getCheckoutStartedAt();
    expect(getSubscription).toHaveBeenCalledTimes(1);
  });

  it('asks afresh after a club switch', async () => {
    const data = sampleData();
    data.otherClubs = [otherClub(0, 'admin', true, Date.now())];
    const network = fakeClubClient(data);
    const listMyClubs = vi.spyOn(network, 'listMyClubs');
    const api = adminApi(network);
    await api.listMyClubs();
    await api.getClub();
    expect(listMyClubs).toHaveBeenCalledTimes(1);
    await api.selectClub(data.club!.id);
    await api.listMyClubs();
    expect(listMyClubs).toHaveBeenCalledTimes(2);
  });
});
