// The first paint's stylesheet is the part of the app's that its markup uses (css-subset.ts).
import { classesIn, subsetCss } from '../../css-subset';

const keep = (css: string, ...classes: string[]) => subsetCss(css, new Set(classes)).css;

describe('the first paint stylesheet subset', () => {
  it('keeps a rule only when the markup has every class its selector names', () => {
    expect(keep('.a{color:red}.b{color:blue}.a.b{margin:0}.a .c{padding:0}', 'a')).toBe(
      '.a{color:red}',
    );
    // One selector in a list that can match keeps the rule.
    expect(keep('.x,.a{color:red}', 'a')).toBe('.x,.a{color:red}');
  });

  it('reads escaped class names as the class attribute holds them', () => {
    const css =
      '.docked\\:grid-cols-\\[minmax\\(0\\,1fr\\)_auto\\]{x:1}.h-\\[1em\\]{y:1}.\\[\\&_svg\\]\\:size-12 svg{z:1}.\\32 xl\\:p-0{w:1}';
    expect(
      keep(css, 'docked:grid-cols-[minmax(0,1fr)_auto]', 'h-[1em]', '[&_svg]:size-12', '2xl:p-0'),
    ).toBe(css);
    expect(keep(css)).toBe('');
  });

  it('is lenient inside brackets: :not, :is, :where and attribute values never drop a rule', () => {
    const css =
      '.a:not(.missing){x:1}.a:is(:where(.group)[data-x=".y"] *){y:1}[data-slot=card]{z:1}';
    expect(keep(css, 'a')).toBe(css);
  });

  it('keeps element rules, tokens, statements, @font-face, @keyframes and @property whole', () => {
    const css =
      '/*! licence */@layer theme, base;:root{--x:1}*,:after{box-sizing:border-box}@font-face{font-family:A}@keyframes pulse{50%{opacity:.5}}@property --tw-x{syntax:"*";inherits:false}';
    expect(keep(css)).toBe(css);
  });

  it('filters inside @layer, @media and @supports, dropping a group left empty', () => {
    const css =
      '@layer utilities{.a{x:1}.b{y:1}@media (width<=1023px){.a:after{content:"{"}.b{z:1}}@supports (display:grid){.b{w:1}}}';
    expect(keep(css, 'a')).toBe(
      '@layer utilities{.a{x:1}@media (width<=1023px){.a:after{content:"{"}}}',
    );
  });

  it('says when the markup uses the whole stylesheet', () => {
    const tokens = '@layer base{:root{--x:1}@media (prefers-color-scheme:light){:root{--x:2}}}';
    expect(subsetCss(tokens, new Set()).whole).toBe(true);
    expect(subsetCss(`${tokens}.a{x:1}`, new Set()).whole).toBe(false);
    expect(subsetCss(`${tokens}.a{x:1}`, new Set(['a'])).whole).toBe(true);
  });

  it("finds every class in React's static markup, entities decoded", () => {
    expect([
      ...classesIn('<div class="flex [&amp;_svg]:size-12"><span class=" a  b "></span></div>'),
    ]).toEqual(['flex', '[&_svg]:size-12', 'a', 'b']);
  });
});
