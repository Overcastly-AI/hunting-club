import { PartyError, PartyFullError } from '@huntclub/core';
import { ChannelUrlError } from '@huntclub/mesh';

import { radioCopy } from '../../radio/copy';
import { partyCopy } from '../copy';
import { joinErrorText, startErrorText } from '../joinError';

describe('joinErrorText', () => {
  it('words each way joining can fail', () => {
    expect(joinErrorText(new PartyFullError(3))).toBe(partyCopy.scan.full(3));
    expect(joinErrorText(new ChannelUrlError('bad'))).toBe(partyCopy.scan.notACode);
    expect(joinErrorText(new PartyError('already-in-party', 'no'))).toBe(
      partyCopy.scan.alreadyInParty,
    );
    expect(joinErrorText(new PartyError('radio-rejected', 'no'))).toBe(partyCopy.scan.failed);
    expect(joinErrorText(new Error('other'))).toBe(partyCopy.scan.failed);
  });

  it('says to scan the Club QR code when the club is not on the radio yet (audit R7)', () => {
    const noClubKey = new PartyError('club-channels-missing', 'no');
    expect(joinErrorText(noClubKey)).toBe(partyCopy.clubCodeFirst);
    expect(startErrorText(noClubKey)).toBe(partyCopy.clubCodeFirst);
    expect(startErrorText(new PartyError('radio-rejected', 'no'))).toBe(partyCopy.step.failed);
  });

  it('sends a radio with no region to Advanced radio settings, in the radio status’s words', () => {
    const noRegion = new PartyError('region-unset', 'no');
    expect(joinErrorText(noRegion)).toBe(radioCopy.setup.needsSetting);
    expect(startErrorText(noRegion)).toBe(radioCopy.setup.needsSetting);
    expect(radioCopy.setup.needsSetting).toMatch(/Advanced radio settings/);
  });
});
