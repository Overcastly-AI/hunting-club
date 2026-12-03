import { ADMIN_PATH } from '@huntclub/shared/app';
import { LinkButton, PageHead } from '../layout';

export function NotFound() {
  return (
    <PageHead
      title="Page not found"
      lede="This page does not exist. Check the address, or go to the home page."
    >
      <LinkButton link={{ label: 'Go to the home page', href: '/' }} />
      <LinkButton
        link={{ label: 'Sign in to the club admin', href: ADMIN_PATH }}
        variant="outline"
      />
    </PageHead>
  );
}
