import { ADMIN_PATH } from '@huntclub/shared/app';
import { Button } from '@huntclub/ui/components/button';
import { MapPinOff } from 'lucide-react';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from '@huntclub/ui/components/empty';
import { Page } from '../components/Page';
import { PAGES, pageHref, type PagePath } from '../shell/routes';
import { useDocumentTitle } from '../title';

export const NOT_FOUND_TITLE = 'Page not found';

/** Where Page not found leads a signed-in admin: the pages most people were heading for. */
export const NOT_FOUND_LINKS: readonly PagePath[] = ['club', 'roster'];

/**
 * Any path that is not a page: a map pin crossed out, then the way back. Inside the admin
 * (`signedIn`, in the shell) it links to My club and Roster; elsewhere, back to sign in.
 */
export function NotFound(props: { signedIn: boolean }) {
  useDocumentTitle(NOT_FOUND_TITLE);
  return (
    <Page title={NOT_FOUND_TITLE}>
      <Empty className="items-start px-0 text-left">
        <EmptyHeader className="items-start">
          <EmptyMedia>
            <MapPinOff aria-hidden />
          </EmptyMedia>
          <EmptyDescription>
            {props.signedIn
              ? 'This page does not exist. Check the link, or go to one of these.'
              : 'This page does not exist. Check the link.'}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap items-start gap-2">
          {props.signedIn ? (
            NOT_FOUND_LINKS.map((path, i) => {
              const page = PAGES.find((p) => p.path === path)!;
              const Icon = page.icon;
              return (
                <Button key={path} asChild variant={i === 0 ? 'default' : 'outline'}>
                  {/* From any path: the admin's address with the page's hash route. */}
                  <a href={`${ADMIN_PATH}${pageHref(path)}`}>
                    <Icon aria-hidden />
                    {page.label}
                  </a>
                </Button>
              );
            })
          ) : (
            <Button asChild>
              <a href={ADMIN_PATH}>Back to sign in</a>
            </Button>
          )}
        </EmptyContent>
      </Empty>
    </Page>
  );
}
