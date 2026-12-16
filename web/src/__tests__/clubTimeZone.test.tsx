// The club's time zone in Club settings: an admin picks it (saved at once), a club without one
// says whose clock its days follow until then, and members read it.
import { CLUB_SETTINGS } from '@huntclub/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { SAMPLE_TIME_ZONE } from '../testing/clock';
import { asMember, sampleData } from '../testing/fakeClubApi';
import { SETTINGS } from '../testing/clubSettings';
import { timeZoneLabel } from '../pages/timeZones';

const words = CLUB_SETTINGS.timeZone;
const picker = () => screen.findByLabelText<HTMLSelectElement>(words.label);

describe("Club settings: the club's time zone", () => {
  it('an admin picks it, saved at once; until then days follow this computer', async () => {
    const data = sampleData();
    await renderSignedIn(data, SETTINGS);
    const select = await picker();
    expect(select.value).toBe('');
    expect(screen.getByText(/Not set yet\. Days follow this computer's time zone/)).toBeTruthy();
    // Named as an admin knows it, grouped by region.
    const chicago = [...select.options].find((o) => o.value === SAMPLE_TIME_ZONE)!;
    expect(chicago.textContent).toBe('Chicago (Central Time)');
    expect((chicago.parentElement as HTMLOptGroupElement).label).toBe('America');
    fireEvent.change(select, { target: { value: SAMPLE_TIME_ZONE } });
    await waitFor(() => expect(data.club?.timeZone).toBe(SAMPLE_TIME_ZONE));
    expect(await screen.findByText(words.saved(timeZoneLabel(SAMPLE_TIME_ZONE)))).toBeTruthy();
    await waitFor(async () => expect((await picker()).value).toBe(SAMPLE_TIME_ZONE));
    expect(screen.queryByText(/Not set yet/)).toBeNull();
  });

  it('members read it, never a picker', async () => {
    const data = asMember(sampleData());
    data.club = { ...data.club!, timeZone: SAMPLE_TIME_ZONE };
    await renderSignedIn(data, SETTINGS);
    expect(await screen.findByText(/^Chicago \(Central Time\)\./)).toBeTruthy();
    expect(screen.queryByLabelText(words.label)).toBeNull();
  });
});
