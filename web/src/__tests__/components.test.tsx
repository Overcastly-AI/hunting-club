// The admin's own components on the kit (the kit's parts are tested in packages/ui): toasts,
// the page header, the busy button, fields, empty states and the copy button, by keyboard and
// screen reader. The theme choice: themeChoice.test.tsx; loading states: loading.test.tsx.
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Avatar, AvatarFallback } from '@huntclub/ui/components/avatar';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Textarea } from '@huntclub/ui/components/textarea';
import { TooltipProvider } from '@huntclub/ui/components/tooltip';
import { axeViolations } from '@huntclub/ui/testing/axe';
import { tabStops } from '@huntclub/ui/testing/kit';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Users } from 'lucide-react';
import { BusyButton } from '../components/BusyButton';
import { CopyButton } from '../components/CopyButton';
import { EmptyState } from '../components/EmptyState';
import { LabelledField } from '../components/LabelledField';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { ToastProvider, useToast } from '../components/Toasts';
import { fakeClipboard } from '../testing/clipboard';
import { toastSays } from '../testing/toasts';

describe('Toasts', () => {
  function Trigger(props: { tone: 'success' | 'danger' }) {
    const toast = useToast();
    return (
      <Button onClick={() => toast({ tone: props.tone, title: `A ${props.tone} toast` })}>
        Show
      </Button>
    );
  }
  const show = (tone: 'success' | 'danger') => {
    render(
      <ToastProvider>
        <Trigger tone={tone} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
  };

  it('a danger toast is an alert; Esc dismisses it', async () => {
    show('danger');
    expect((await screen.findByRole('alert')).textContent).toBe('A danger toast');
    fireEvent.keyDown(screen.getByRole('alert').closest('li')!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a success toast is announced through a status region and closes from its button', async () => {
    show('success');
    await toastSays('A success toast');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText('A success toast')).toBeNull());
  });
});

describe('PageHeader', () => {
  it('has one h1 that takes focus programmatically only, a back link, and its actions', async () => {
    const { container } = render(
      <main>
        <PageHeader
          title="Roster"
          back={{ href: '#/club', label: 'My club' }}
          actions={<Button>Invite members</Button>}
        />
      </main>,
    );
    const h1 = screen.getByRole('heading', { level: 1, name: 'Roster' });
    expect(h1.tabIndex).toBe(-1);
    expect(tabStops(container)).toEqual([
      screen.getByRole('link', { name: 'My club' }),
      screen.getByRole('button', { name: 'Invite members' }),
    ]);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('BusyButton', () => {
  it('stays focusable while busy, says what it is doing, and ignores clicks', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <BusyButton busy={false} busyLabel="Saving…" onClick={onClick}>
        Save
      </BusyButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <BusyButton busy busyLabel="Saving…" onClick={onClick}>
        Save
      </BusyButton>,
    );
    const busy = screen.getByRole('button', { name: 'Saving…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    expect(busy.tabIndex).toBe(0);
    fireEvent.click(busy);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(busy.querySelector('[data-slot="spinner"]')).toBeTruthy();
  });
});

describe('LabelledField with Input, Select and Textarea', () => {
  it('labels each control, describes it by its hint and its error, and keeps it in tab order', () => {
    const { container } = render(
      <>
        <LabelledField label="Email" hint="We email you a code.">
          {(a11y) => <Input {...a11y} />}
        </LabelledField>
        <LabelledField label="Season" hint="The dates harvests count in." error="Pick a season.">
          {(a11y) => (
            <NativeSelect {...a11y}>
              <NativeSelectOption value="a">2026-27 season</NativeSelectOption>
            </NativeSelect>
          )}
        </LabelledField>
        <LabelledField label="Notes">{(a11y) => <Textarea {...a11y} />}</LabelledField>
      </>,
    );
    const email = screen.getByRole('textbox', { name: 'Email' });
    expect(email.getAttribute('aria-describedby')).toBe(
      screen.getByText('We email you a code.').id,
    );
    expect(email.hasAttribute('aria-invalid')).toBe(false);
    const season = screen.getByRole('combobox', { name: 'Season' });
    expect(season.getAttribute('aria-invalid')).toBe('true');
    expect(season.getAttribute('aria-describedby')?.split(' ')).toEqual([
      screen.getByText('The dates harvests count in.').id,
      screen.getByText('Pick a season.').closest('[id]')!.id,
    ]);
    const notes = screen.getByRole('textbox', { name: 'Notes' });
    expect(notes.hasAttribute('aria-describedby')).toBe(false);
    expect(tabStops(container)).toEqual([email, season, notes]);
  });
});

describe('EmptyState, StatusBadge, Avatar, Alert', () => {
  it("add no tab stops except the empty state's one action", async () => {
    const { container } = render(
      <>
        <EmptyState icon={Users} title="Just you so far" action={<Button>Invite members</Button>}>
          Invite the members who hunt with you.
        </EmptyState>
        <StatusBadge status="pastDue" />
        <Avatar>
          <AvatarFallback>DM</AvatarFallback>
        </Avatar>
        <Alert variant="destructive">
          <AlertDescription>Payment failed.</AlertDescription>
        </Alert>
      </>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Just you so far' })).toBeTruthy();
    expect(tabStops(container)).toEqual([screen.getByRole('button', { name: 'Invite members' })]);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('EmptyState placement', () => {
  it('inside a Card or table (the default) is centred in its box', () => {
    render(<EmptyState icon={Users} title="No stands yet" />);
    const empty = document.querySelector<HTMLElement>('[data-slot="empty"]')!;
    expect(empty.dataset.placement).toBe('inset');
    expect(empty.className).toMatch(/\bjustify-center\b/);
    expect(empty.className).toMatch(/\btext-center\b/);
  });

  it('as a page sits at the top, left aligned, with its next steps in order', async () => {
    const { container } = render(
      <EmptyState
        icon={Users}
        title="No other members yet"
        placement="page"
        steps={['Their app joins the club.', 'They show up in this list.']}
      >
        Use Invite members above.
      </EmptyState>,
    );
    const empty = container.querySelector<HTMLElement>('[data-slot="empty"]')!;
    expect(empty.dataset.placement).toBe('page');
    expect(empty.className).toMatch(/\bitems-start\b/);
    expect(empty.className).toMatch(/\bjustify-start\b/);
    expect(empty.className).toMatch(/\btext-left\b/);
    expect(empty.className).not.toMatch(/\bjustify-center\b|\btext-center\b|\bflex-1\b/);
    const steps = within(empty).getByRole('list');
    expect(steps.tagName).toBe('OL');
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Their app joins the club.', 'They show up in this list.']);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('CopyButton', () => {
  it('copies on activation and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    fakeClipboard(writeText);
    render(
      <TooltipProvider>
        <CopyButton text="https://example.com/join" label="Copy invite link" />
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('https://example.com/join');
    expect(screen.getByRole('status').textContent).toBe('Copied');
  });
});
