// The first paint's stylesheet is the part of the app's that its markup uses (css-subset.ts).
import { renameClasses, shortClassNames, markupOf, subsetCss } from '../../css-subset';

/** What `css` keeps for `html`, `<html>` carrying `roots`. */
const keep = (css: string, html: string, roots: string[] = []) =>
  subsetCss([css], markupOf(html, roots)).css[0];

describe('the first paint stylesheet subset: what it keeps', () => {
  it('keeps a rule only when the markup has every class, element and attribute it names', () => {
    const html = '<div class="a" data-slot="card"><span class="b"></span></div>';
    expect(
      keep(
        '.a{color:red}.c{color:blue}.a.c{margin:0}.a .b{padding:0}p.a{x:1}span.b{y:1}[data-slot=card]{z:1}[data-slot=row]{w:1}[data-hot]{v:1}',
        html,
      ),
    ).toBe('.a{color:red}.a .b{padding:0}span.b{y:1}[data-slot=card]{z:1}');
    // One selector in a list that can match keeps the rule, with only the selectors that can.
    expect(keep('.x,.a, span{color:red}', html)).toBe('.a,span{color:red}');
    // A list naming a vendor pseudo stays whole: a browser without it drops the rule.
    expect(keep('.x,.a::-webkit-inner-spin-button,.a{h:1}', html)).toBe(
      '.x,.a::-webkit-inner-spin-button,.a{h:1}',
    );
  });

  it('reads escaped class names as the class attribute holds them', () => {
    const css =
      '.docked\\:grid-cols-\\[minmax\\(0\\,1fr\\)_auto\\]{x:1}.h-\\[1em\\]{y:1}.\\[\\&_svg\\]\\:size-12 svg{z:1}.\\32 xl\\:p-0{w:1}';
    const html =
      '<div class="docked:grid-cols-[minmax(0,1fr)_auto] h-[1em] [&amp;_svg]:size-12 2xl:p-0"><svg></svg></div>';
    expect(keep(css, html)).toBe(css);
    expect(keep(css, '<div></div>')).toBe('');
  });

  it('asks :is, :where and :has for one of their selectors, and never drops a rule for :not', () => {
    const html = '<div class="group a" data-state="open"><i class="b"></i></div>';
    const kept = '.a:not(.missing){x:1}:is(:where(.group)[data-state=open] .b){y:1}.a:has(.b){z:1}';
    expect(
      keep(
        `${kept}:is(:where(.peer)[data-state=open]~.b){w:1}:is(:where(.group)[data-state=closed] .b){v:1}.a:has(.c){u:1}`,
        html,
      ),
    ).toBe(kept);
  });
});

describe('the first paint stylesheet subset: states, attributes and tokens', () => {
  it('drops interaction states and the pseudo-elements of controls it never draws', () => {
    const html = '<button class="a"></button>';
    expect(
      keep(
        '.a{x:1}.a:hover{x:2}.a:focus-visible{x:3}.a:disabled{x:4}::placeholder{x:5}.a:after{x:6}',
        html,
      ),
    ).toBe('.a{x:1}.a:after{x:6}');
    expect(keep('.a:disabled{x:4}', '<button class="a" disabled=""></button>')).toBe(
      '.a:disabled{x:4}',
    );
  });

  it('takes any value of an attribute a script puts on <html>', () => {
    const css = '[data-theme=light]{--x:1}html[data-first-paint=club] .a{y:var(--x)}';
    expect(keep(css, '<i class="a"></i>', ['data-theme', 'data-first-paint'])).toBe(css);
    expect(keep(css, '<i class="a"></i>')).toBe('');
  });

  it('keeps only the tokens, @property and @keyframes a kept rule reads, following tokens that read tokens', () => {
    const css =
      ':root{--used:var(--deep);--deep:1px;--unused:2px}@property --tw-x{syntax:"*"}@property --tw-y{syntax:"*"}@keyframes pulse{50%{opacity:.5}}@keyframes spin{to{rotate:1turn}}.a{margin:var(--used);--tw-x:0;translate:var(--tw-x);animation:var(--animate)}:root{--animate:pulse 2s}';
    expect(keep(css, '<i class="a"></i>')).toBe(
      ':root{--used:var(--deep);--deep:1px}@property --tw-x{syntax:"*"}@keyframes pulse{50%{opacity:.5}}.a{margin:var(--used);--tw-x:0;translate:var(--tw-x);animation:var(--animate)}:root{--animate:pulse 2s}',
    );
  });

  it('reads the sheets together: a token one defines stays when a rule in another reads it', () => {
    const { css } = subsetCss(
      ['.a{color:var(--canvas)}', ':root{--canvas:#000;--other:#fff}'],
      markupOf('<i class="a"></i>'),
    );
    expect(css).toEqual(['.a{color:var(--canvas)}', ':root{--canvas:#000}']);
  });

  it('drops what never changes a still picture: motion, the pointer, focus outlines, print', () => {
    expect(
      keep(
        '.a{display:flex;transition-property:color;transition-duration:var(--d);cursor:pointer;outline-style:none;color:red}:root{--d:1s}@media print{.a{x:1}}',
        '<i class="a"></i>',
      ),
    ).toBe('.a{display:flex;color:red}');
  });
});

describe('the first paint stylesheet subset: at-rules and markup', () => {
  it('keeps @font-face and statements whole, and filters inside @layer, @media and @supports', () => {
    expect(keep('/*! licence */@layer theme, base;@font-face{font-family:A}', '')).toBe(
      '/*! licence */@layer theme, base;@font-face{font-family:A}',
    );
    expect(
      keep(
        '@layer utilities{.a{x:1}.b{y:1}@media (width<=1023px){.a:after{content:"{"}.b{z:1}}@supports (display:grid){.b{w:1}}}',
        '<i class="a"></i>',
      ),
    ).toBe('@layer utilities{.a{x:1}@media (width<=1023px){.a:after{content:"{"}}}');
  });

  it('says when the markup uses the whole stylesheet', () => {
    const tokens = '@layer base{:root{--x:1}@media (prefers-color-scheme:light){:root{--x:2}}}';
    const whole = (css: string, html: string) => subsetCss([css], markupOf(html)).whole[0];
    expect(whole(`${tokens}.a{y:var(--x)}`, '<i class="a"></i>')).toBe(true);
    expect(whole(`${tokens}.a{y:var(--x)}`, '<i></i>')).toBe(false);
    expect(whole(`${tokens}.a{y:1}`, '<i class="a"></i>')).toBe(false);
  });

  it("reads React's static markup: classes, elements and attributes, entities decoded", () => {
    const markup = markupOf(
      '<div class="flex [&amp;_svg]:size-12" data-x="a &quot;b&quot;"><span class=" a  b " hidden=""></span></div>',
      ['data-theme'],
    );
    expect([...markup.classes]).toEqual(['flex', '[&_svg]:size-12', 'a', 'b']);
    expect([...markup.tags]).toEqual(['html', 'head', 'body', 'div', 'span']);
    expect([...markup.attributes.get('data-x')!]).toEqual(['a "b"']);
    expect(markup.attributes.has('hidden')).toBe(true);
    expect(markup.rootAttributes.has('data-theme')).toBe(true);
  });
});

describe('the first paint stylesheet subset: short class names', () => {
  it("gives the markup's classes short names in its markup and its rules, and no other", () => {
    const html =
      '<div class="flex gap-4"><span class="flex w-1/2 size-4"></span><b class="p-2"></b></div>';
    const css =
      '.flex{display:flex}.gap-4{gap:1rem}.w-1\\/2{width:50%}.size-4{width:1rem}.p-2:is(.flex *){padding:.5rem}[data-x] .flex{a:1}.t svg:not([class*="size-"]){b:1}';
    const names = shortClassNames(html, [css]);
    // The most used first; a class a [class*=…] selector looks for keeps its name.
    expect(names.get('flex')).toBe('a');
    expect(names.has('size-4')).toBe(false);
    expect(renameClasses(html, names)).toBe(
      `<div class="a ${names.get('gap-4')}"><span class="a ${names.get('w-1/2')} size-4"></span><b class="${names.get('p-2')}"></b></div>`,
    );
    const {
      css: [out],
      whole,
    } = subsetCss([css], markupOf(html), names);
    expect(out).toBe(
      `.a{display:flex}.${names.get('gap-4')}{gap:1rem}.${names.get('w-1/2')}{width:50%}.size-4{width:1rem}.${names.get('p-2')}:is(.a *){padding:.5rem}`,
    );
    // Renamed, the sheet no longer stands for the app's own (whose markup has the long names).
    expect(whole).toEqual([false]);
  });
});
