import { THEME_COLOR } from '@huntclub/site/routes';
import { expect, type SmokeContext } from '../context';

/** The content of `<meta name="…" content="…">` in the page, as Vite writes it. */
const metaContent = (html: string, name: string) =>
  new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(html)?.[1];

export async function pageHead({ check, pages }: SmokeContext) {
  const { home } = pages;
  await check('page head has a title, description, theme color and icon', () => {
    expect(/<title>[^<]+<\/title>/.test(home), 'no title');
    expect(Boolean(metaContent(home, 'description')), 'no meta description');
    const theme = metaContent(home, 'theme-color');
    expect(theme === THEME_COLOR.dark, `theme-color is ${theme ?? 'missing'}`);
    pages.icon = /<link rel="icon" type="image\/svg\+xml" href="([^"]+)"/.exec(home)?.[1] ?? '';
    expect(pages.icon.startsWith('/'), 'no icon link');
    return `theme-color ${theme}, icon ${pages.icon}`;
  });
}
