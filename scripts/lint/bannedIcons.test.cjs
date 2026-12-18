// The banned-icon rule (bannedIcons.cjs) as the repo's own ESLint config applies it: every React
// workspace rejects a wave, arc, signal bar or antenna icon from lucide, under any of its export
// names, and still takes the icons that replaced them.
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { ESLint, Linter } = require('eslint');
const { BANNED_ICON_FAMILIES, BANNED_ICONS, LUCIDE_PACKAGES } = require('./bannedIcons.cjs');

const ROOT = path.join(__dirname, '..', '..');
const SCREENS = ['app/src/x.tsx', 'web/src/x.tsx', 'packages/ui/src/x.tsx', 'site/src/x.tsx'];

/** The no-restricted-imports setting the repo's config gives a file. */
async function iconRule(file) {
  const eslint = new ESLint({ cwd: ROOT });
  const config = await eslint.calculateConfigForFile(path.join(ROOT, file));
  return config.rules['no-restricted-imports'];
}

/** The rule's messages for one import line. */
function lint(rule, line) {
  return new Linter({ configType: 'flat' })
    .verify(line, [{ rules: { 'no-restricted-imports': rule } }])
    .map((problem) => problem.message);
}

const imports = (pkg, names) => `import { ${names.join(', ')} } from '${pkg}';`;

test('every React workspace bans the icons', async () => {
  for (const file of SCREENS) {
    const rule = await iconRule(file);
    assert.ok(rule, `${file} has no banned-icon rule`);
    assert.equal(lint(rule, imports('lucide-react-native', ['Radio'])).length, 1, file);
  }
});

test('each banned icon is rejected bare, as <Name>Icon and as Lucide<Name>, from both packages', async () => {
  const rule = await iconRule('app/src/x.tsx');
  const names = [...BANNED_ICON_FAMILIES, 'RadioTower', 'WifiOff', 'SignalHigh', ...BANNED_ICONS];
  for (const pkg of LUCIDE_PACKAGES) {
    for (const name of names) {
      for (const exported of [name, `${name}Icon`, `Lucide${name}`]) {
        assert.equal(lint(rule, imports(pkg, [exported])).length, 1, `${exported} from ${pkg}`);
      }
    }
  }
});

test('the icons that replaced them, and look-alike names, still import', async () => {
  const rule = await iconRule('app/src/x.tsx');
  const allowed = ['Bluetooth', 'Search', 'SearchX', 'Link2', 'Unlink', 'MapPin', 'MapPinOff'];
  const lookAlikes = ['Castle', 'Radius', 'Signature', 'CloudOff', 'Waypoints', 'Volume'];
  for (const pkg of LUCIDE_PACKAGES) {
    assert.deepEqual(lint(rule, imports(pkg, [...allowed, ...lookAlikes])), [], pkg);
  }
});

test('a deep import, which would hide an icon from the rule, is rejected', async () => {
  const rule = await iconRule('app/src/x.tsx');
  const line = "import Radio from 'lucide-react-native/dist/esm/icons/radio';";
  assert.equal(lint(rule, line).length, 1);
});
