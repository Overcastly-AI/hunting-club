import { FAVICON_LINKS } from '@huntclub/design';
import { APP_NAME, VIEWPORT_META } from '@huntclub/shared';
import { jsonLd } from './structuredData';
import { canonicalUrl, JOIN_PAGE, OG_IMAGE, OG_LOCALE, THEME_COLOR } from './routes';

export interface PageAssets {
  /** The fingerprinted Archivo WOFF2 (preloaded; the stylesheet's @font-face). */
  readonly fontUrl: string;
  /**
   * The one stylesheet, a content-hashed file (no inline styles under the CSP): the font's
   * @font-face and the UI kit's Tailwind CSS (src/ui.css), its theme generated from
   * @huntclub/design.
   */
  readonly cssUrl: string;
  /** The home page's bookmark forward (HASH_FORWARD_SCRIPT) as a content-hashed file. */
  readonly forwardScriptUrl: string;
  /** The phone header menu's script (src/menu/main.ts), a self-hosted module on every page. */
  readonly menuScriptUrl: string;
  /** The forms' script (src/forms/main.ts): the footer's beta list form is on every page. */
  readonly formsScriptUrl: string;
  /** The visit count's script (src/analytics/main.ts), on every page and /join. */
  readonly pageViewScriptUrl: string;
}

/** What a page's head says about it (from the route registry). */
export interface PageMeta {
  readonly title: string;
  readonly description: string;
  /** The page's path: og:url, and the canonical URL unless noindex. No path: noindex. */
  readonly path?: string;
  /** Kept out of search results (no canonical), but still previewed when shared (/join). */
  readonly noindex?: boolean;
  /** The Open Graph card's path (ogImagePath): a large preview when shared. */
  readonly ogImage?: string;
  /** The preview's title, when it is not the page's <title> (/join: the card's own headline). */
  readonly ogTitle?: string;
  /** schema.org JSON-LD for the page (structuredData.ts). */
  readonly structuredData?: readonly object[];
  /**
   * A self-hosted classic script that runs before the page renders (the home page's
   * bookmark forward). Never inline: the CSP allows this origin's script files only.
   */
  readonly blockingScriptSrc?: string;
  /** A self-hosted module script (/join's), loaded after the page is parsed. */
  readonly scriptSrc?: string;
  /** Send no Referer from this page (/join: its URL holds an invite). */
  readonly noReferrer?: boolean;
}

/** The page's preview when shared: Open Graph and the Twitter card. */
function SharePreview(props: { meta: PageMeta; url: string }) {
  const { meta, url } = props;
  const ogTitle = meta.ogTitle ?? meta.title;
  return (
    <>
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={APP_NAME} />
      <meta property="og:locale" content={OG_LOCALE} />
      <meta property="og:title" content={ogTitle} />
      <meta property="og:description" content={meta.description} />
      <meta property="og:url" content={url} />
      {meta.ogImage ? (
        <>
          <meta property="og:image" content={canonicalUrl(meta.ogImage)} />
          <meta property="og:image:type" content="image/png" />
          <meta property="og:image:width" content={String(OG_IMAGE.width)} />
          <meta property="og:image:height" content={String(OG_IMAGE.height)} />
          <meta property="og:image:alt" content={ogTitle} />
        </>
      ) : null}
      <meta name="twitter:card" content={meta.ogImage ? 'summary_large_image' : 'summary'} />
    </>
  );
}

/** The page's scripts, all self-hosted files (the CSP allows no inline script but JSON-LD). */
function PageScripts(props: { meta: PageMeta; assets: PageAssets }) {
  const { meta, assets } = props;
  return (
    <>
      {meta.blockingScriptSrc ? <script src={meta.blockingScriptSrc} /> : null}
      <script type="module" src={assets.menuScriptUrl} />
      {meta.path === JOIN_PAGE.path ? null : <script type="module" src={assets.formsScriptUrl} />}
      <script type="module" src={assets.pageViewScriptUrl} />
      {meta.scriptSrc ? <script type="module" src={meta.scriptSrc} /> : null}
      {(meta.structuredData ?? []).map((data, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(data) }}
        />
      ))}
    </>
  );
}

/** A page's <head>, from the route registry. */
export function PageHead(props: { meta: PageMeta; assets: PageAssets }) {
  const { meta, assets } = props;
  const url = meta.path === undefined ? undefined : canonicalUrl(meta.path);
  const indexed = url !== undefined && !meta.noindex;
  return (
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content={VIEWPORT_META} />
      {meta.noReferrer ? <meta name="referrer" content="no-referrer" /> : null}
      <title>{meta.title}</title>
      <meta name="description" content={meta.description} />
      {indexed ? <link rel="canonical" href={url} /> : <meta name="robots" content="noindex" />}
      {url ? <SharePreview meta={meta} url={url} /> : null}
      <meta name="theme-color" content={THEME_COLOR.dark} media="(prefers-color-scheme: dark)" />
      <meta name="theme-color" content={THEME_COLOR.light} media="(prefers-color-scheme: light)" />
      {FAVICON_LINKS.map((link) => (
        <link key={`${link.rel}${link.href}`} {...link} />
      ))}
      <link rel="preload" as="font" type="font/woff2" href={assets.fontUrl} crossOrigin="" />
      <link rel="stylesheet" href={assets.cssUrl} />
      <PageScripts meta={meta} assets={assets} />
    </head>
  );
}
