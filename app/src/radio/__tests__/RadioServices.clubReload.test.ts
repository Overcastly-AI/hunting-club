// RadioServices when the club reloads on the same radio link (setClub): the services live on.
import { MINUTE_MS, type Placement } from '@huntclub/core';
import { HOME, T0, fixedSun, onAir, party } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode, generatePartyChannelSet } from '@huntclub/mesh';
import { collect, connectedMesh, seededRandom, tick } from '@huntclub/mesh/testing';

import {
  clubChannelOf,
  radioServicesHooks,
  testClub,
  testServices,
  trackServices,
} from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import { DEFAULT_SERVICES_OPTIONS, clubLinkKey, type RadioClub } from '../radioServicesOptions';

radioServicesHooks();

const DERIVED = 0x8000_0abc;
const offline = testClub({
  stands: [{ meshId: DERIVED, name: 'Field Blind', position: { lat: 40, lon: -90 } }],
});
/** A sync that changed nothing: the same club, read again into new objects. */
const reread = (info: RadioClub): RadioClub => ({ ...info, stands: [...info.stands] });

async function reloaded(checkIn: Placement, renumbered: RadioClub['renumbered']) {
  const { s, air } = await testServices(offline);
  s.checkIns.checkIn(checkIn);
  const changed = s.setClub({ club: testClub({ ...(renumbered ? { renumbered } : {}) }) });
  await tick(1000);
  return { s, changed, sent: onAir(air, AppMessageType.CheckIn) };
}
const atBlind = { mode: CheckInMode.Stand, standId: DERIVED } as const;

/** The core services and the views that carry no club data: kept, the same objects, on a reload. */
const KEPT_ON_RELOAD = [
  'checkIns',
  'board',
  'help',
  'overdue',
  'receipts',
  'delivery',
  'sharer',
  'party',
  'safetyRadio',
  'chatRadio',
  'harvestRadio',
] as const;

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it('announces our check-in again, once, under the id the club gave the stand', async () => {
    const { s, sent } = await reloaded(atBlind, { stands: new Map([[DERIVED, 3]]) });
    expect(sent.map((m) => m.standId)).toEqual([DERIVED, 3]);
    expect(s.checkIns.current?.placement).toEqual({ mode: CheckInMode.Stand, standId: 3 });
  });

  it('keeps the check-in, sending nothing, when its id did not change', async () => {
    const { s, sent } = await reloaded(atBlind, undefined);
    expect(sent).toHaveLength(1);
    expect(s.checkIns.current?.placement).toEqual(atBlind);
    expect(s.checkIns.sharingLocation).toBe(true);
  });

  it('sends nothing when we are checked in at another place', async () => {
    const elsewhere = { mode: CheckInMode.Stand, standId: 1 } as const;
    const { s, sent } = await reloaded(elsewhere, { stands: new Map([[DERIVED, 3]]) });
    expect(sent).toHaveLength(1);
    expect(s.checkIns.current?.placement).toEqual(elsewhere);
  });
});

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it('keeps every service, an Ask for a Hand and what the board heard; new views say so', async () => {
    const { phones } = await party({ size: 2, clubModes: true });
    const [me, other] = phones;
    const s = new RadioServices(me!.client, { ...DEFAULT_SERVICES_OPTIONS, club: offline });
    trackServices(s);
    for (const p of phones) p.receipts.stop();
    other!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1 });
    const asked = s.help.ask();
    await tick(1000);
    expect(s.board.get(other!.client.myNodeNum)).toBeDefined();
    const before = { ...s };
    const changes: unknown[] = [];
    s.on('change', () => changes.push(true));

    const moved = testClub({
      graceMinutes: 90,
      stands: [{ meshId: 2, name: 'Ridge Ladder', position: { lat: 41, lon: -91 } }],
    });
    expect(s.setClub({ club: moved })).toBe(true);
    await tick(1000);

    // The core services and the views that don't carry club data are the same objects.
    for (const key of KEPT_ON_RELOAD) {
      expect(s[key]).toBe(before[key]);
    }
    expect(s.help.current).toMatchObject({ id: asked.id, status: 'sending' });
    expect(s.board.get(other!.client.myNodeNum)).toMatchObject({ standId: 1 });
    // The club's views are new, with its new stands and grace time.
    expect(changes).toHaveLength(1);
    expect(s.checkInRadio).not.toBe(before.checkInRadio);
    expect(s.checkInRadio).toMatchObject({ graceMinutes: 90, club: { stands: moved.stands } });
    expect(s.boardRadio).toMatchObject({ graceMinutes: 90, stands: moved.stands });
    expect(s.mapRadio.stands).toEqual(moved.stands);
    // The same club again: nothing new.
    expect(s.setClub({ club: moved })).toBe(false);
    expect(changes).toHaveLength(1);
  });
});

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it('keeps a "Still out?" prompt waiting, and its alert, through a reload', async () => {
    jest.setSystemTime(T0);
    const { phones, air } = await party({ size: 2 });
    const s = new RadioServices(phones[0]!.client, {
      ...DEFAULT_SERVICES_OPTIONS,
      club: offline,
      sun: fixedSun(),
    });
    trackServices(s);
    for (const p of phones) p.receipts.stop();
    const prompts = collect(s.overdue, 'selfPrompt');
    const cleared = collect(s.overdue, 'selfPromptCleared');
    s.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    // fixedSun: sunset 23:00 UTC; the club's 45 minutes' grace.
    const deadline = Date.UTC(2026, 10, 26, 23, 45);
    await tick(deadline + MINUTE_MS - Date.now());
    expect(prompts).toHaveLength(1);

    s.setClub({ club: reread(offline) });
    expect(cleared).toEqual([]);
    expect(s.overdue.selfDeadline).toBe(prompts[0]!.overdueAt);
    // Unanswered: the alert still goes out when the prompt's time is up.
    await tick(prompts[0]!.alertAt - Date.now() + MINUTE_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
  });

  it('puts a reset club key on the radio; a reload of the same key writes nothing', async () => {
    const { clients, radios } = await connectedMesh([
      { nodeNum: 0x1234, channels: offline.channelSet!.settings },
    ]);
    const provision = jest.spyOn(clients[0], 'provision');
    const s = new RadioServices(clients[0], { ...DEFAULT_SERVICES_OPTIONS, club: offline });
    trackServices(s);
    expect(await clubChannelOf(s)).toBe('already');
    const reset = generatePartyChannelSet({ random: seededRandom(0x5e7), name: 'Club' });
    s.setClub({ club: { ...offline, channelSet: reset } });
    expect(await clubChannelOf(s)).toBe('applied');
    expect(radios[0].channels[0]!.settings!.psk).toEqual(reset.settings[0]!.psk);
    // The same key read again by the next sync: nothing to put on the radio.
    s.setClub({ club: { ...offline, channelSet: { ...reset } } });
    await clubChannelOf(s);
    expect(provision).toHaveBeenCalledTimes(1);
  });
});

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it.each([
    ['another club', testClub({ clubId: '00000000-0000-4000-8000-0000000000b1' })],
    ['no club', undefined],
    ["the club's channels gone from this phone", testClub({ channelSet: undefined })],
  ])('leaves %s to new services (changes nothing)', async (_, next) => {
    const { s } = await testServices(offline);
    const view = s.checkInRadio;
    expect(s.setClub(next ? { club: next } : {})).toBe(false);
    expect(s.checkInRadio).toBe(view);
    expect(clubLinkKey(next)).not.toBe(clubLinkKey(offline));
  });

  it('changes nothing once disposed', async () => {
    const { s } = await testServices(offline);
    s.dispose();
    expect(s.setClub({ club: reread(offline) })).toBe(false);
  });
});
