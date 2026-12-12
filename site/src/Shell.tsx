import { buttonVariants } from '@huntclub/ui/components/button';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { Footer } from './Footer';
import { PageHead, type PageAssets, type PageMeta } from './Head';
import { Header } from './Header';
import { MenuSheet } from './MenuSheet';

/** A whole page: head from the registry, then header, main content and footer. */
export function Document(props: { meta: PageMeta; assets: PageAssets; children: ReactNode }) {
  const { meta, assets } = props;
  return (
    <html lang="en">
      <PageHead meta={meta} assets={assets} />
      {/* The iPhone's notch and home indicator (viewport-fit=cover): the page keeps clear of them. */}
      <body className="pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        <a
          href="#main"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:z-50',
          )}
        >
          Skip to content
        </a>
        <Header current={meta.path} />
        <MenuSheet />
        <main id="main">{props.children}</main>
        <Footer current={meta.path} />
      </body>
    </html>
  );
}
