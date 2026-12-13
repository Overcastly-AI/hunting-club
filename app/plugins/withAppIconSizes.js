// The app icon at every size the phone draws it, each from its own master (Design's logo spec,
// 2026-12-11): 87 px and below from the 3-contour small master, larger from the 4-contour one,
// never the 1024 px image scaled down. The sizes and files come from app.config.ts, which reads
// them from @huntclub/design (logo.ts: IOS_ICON_SLOTS, ANDROID_SMALL_FOREGROUNDS); the PNGs are
// rendered into assets/ by `npm run icons -w @huntclub/design`, and a design test keeps them in sync.
//
// iOS: after Expo writes AppIcon.appiconset (the 1024 px icon), one image per iPhone and iPad slot
// is added to it ("All Sizes" in Xcode).
// Android: the adaptive icon's foreground at the densities whose launcher icon is 87 px or less
// is replaced with the small master's; the others keep Expo's, from the 4-contour master.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

/**
 * @param {import('expo/config').ExpoConfig} config
 * @param {{
 *   ios: { dir: string, slots: { points: number, scale: number, file: string }[] },
 *   android: { dir: string, foregrounds: { density: string, file: string }[] },
 * }} props
 */
function withAppIconSizes(config, props) {
  return withAndroidForegrounds(withIosIconSizes(config, props.ios), props.android);
}

/**
 * iOS: one image per iPhone and iPad slot added to Expo's AppIcon.appiconset.
 * @param {import('expo/config').ExpoConfig} config
 * @param {{ dir: string, slots: { points: number, scale: number, file: string }[] }} ios
 */
function withIosIconSizes(config, ios) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const { projectRoot, platformProjectRoot, projectName } = cfg.modRequest;
      const set = path.join(
        platformProjectRoot,
        projectName,
        'Images.xcassets',
        'AppIcon.appiconset',
      );
      const contentsFile = path.join(set, 'Contents.json');
      const contents = JSON.parse(fs.readFileSync(contentsFile, 'utf8'));
      for (const file of new Set(ios.slots.map((s) => s.file)))
        fs.copyFileSync(path.join(projectRoot, 'assets', ios.dir, file), path.join(set, file));
      const sized = ios.slots.map(({ points, scale, file }) => ({
        filename: file,
        idiom: 'universal',
        platform: 'ios',
        scale: `${scale}x`,
        size: `${points}x${points}`,
      }));
      // Expo's 1024 px entry (no scale) stays: the App Store icon.
      contents.images = [...sized, ...contents.images.filter((image) => !image.scale)];
      fs.writeFileSync(contentsFile, `${JSON.stringify(contents, null, 2)}\n`);
      return cfg;
    },
  ]);
}

/**
 * Android: the small master's adaptive icon foreground at the densities that draw it 87 px or less.
 * @param {import('expo/config').ExpoConfig} config
 * @param {{ dir: string, foregrounds: { density: string, file: string }[] }} android
 */
function withAndroidForegrounds(config, android) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const { projectRoot, platformProjectRoot } = cfg.modRequest;
      const res = path.join(platformProjectRoot, 'app', 'src', 'main', 'res');
      for (const { density, file } of android.foregrounds) {
        const dir = path.join(res, `mipmap-${density}`);
        // Expo writes .webp, and one resource name may have only one file.
        for (const ext of ['webp', 'png'])
          fs.rmSync(path.join(dir, `ic_launcher_foreground.${ext}`), { force: true });
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(
          path.join(projectRoot, 'assets', android.dir, file),
          path.join(dir, 'ic_launcher_foreground.png'),
        );
      }
      return cfg;
    },
  ]);
}

module.exports = withAppIconSizes;
