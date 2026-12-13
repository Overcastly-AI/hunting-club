import { SCREENSHOT_FRAME, SCREENSHOT_TABLET_FRAME } from '../../src/screenshot/passes';
import { avdFrameKeys, setIniKeys } from '../avdConfig';

describe('setIniKeys', () => {
  it('replaces keys in place, adds missing ones and keeps the rest', () => {
    const ini = 'hw.lcd.width=320\nhw.ramSize=2048\nhw.lcd.height=640\n';
    expect(
      setIniKeys(ini, { 'hw.lcd.width': '1170', 'hw.lcd.height': '2532', 'skin.name': 'x' }),
    ).toBe('hw.lcd.width=1170\nhw.ramSize=2048\nhw.lcd.height=2532\nskin.name=x\n');
  });

  it('is idempotent (run before every launch on the cached AVD)', () => {
    const keys = avdFrameKeys(SCREENSHOT_FRAME);
    const once = setIniKeys('avd.ini.encoding=UTF-8\n', keys);
    expect(setIniKeys(once, keys)).toBe(once);
  });
});

describe('avdFrameKeys', () => {
  it("makes the frame the AVD's own display", () => {
    expect(avdFrameKeys(SCREENSHOT_FRAME)).toMatchObject({
      'hw.lcd.width': '1170',
      'hw.lcd.height': '2532',
      'hw.lcd.density': '480',
      'skin.name': '1170x2532',
    });
  });

  it("makes the board tablet's frame its AVD's display, landscape as it stands", () => {
    expect(avdFrameKeys(SCREENSHOT_TABLET_FRAME)).toMatchObject({
      'hw.lcd.width': '1920',
      'hw.lcd.height': '1200',
      'hw.lcd.density': '240',
    });
  });
});
