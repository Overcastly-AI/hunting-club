// The confirm step of a step that can't be undone (Delete account, Leave club, Delete club): what
// happens, one point each, then, where it asks, the word or name typed to confirm (typedToConfirm).
// A rule that already says no (said before asking the club service), or the club service's own
// refusal, shows instead of the form: what to sort out first and where, with Cancel. Any other
// failure is said under the button (no signal: NO_CONNECTION), and the dialog stays open.
import { typedToConfirm } from '@huntclub/shared';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@huntclub/ui/components/alert-dialog';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import type { LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { pageHref, type PagePath } from '../shell/routes';
import { BusyButton } from './BusyButton';
import { formError, formNote } from './formText';
import { LabelledField } from './LabelledField';

/** What the confirm step says. */
export interface DangerWords {
  title: string;
  /** Under the title: the first thing that happens. */
  intro: string;
  /** The rest, one point each. */
  effects: readonly string[];
  /** The confirm button, as the row or menu item that opened it says. */
  action: string;
  busy: string;
  cancel: string;
}

/** What is typed to confirm, and how its field is labelled. */
export interface TypedConfirm {
  label: string;
  hint?: string;
  expected: string;
  /** How a phone's keyboard starts (DELETE: characters; a club's name: words). */
  autoCapitalize: 'characters' | 'words';
}

/**
 * Why it can't be done yet: in place of the form, with what to do and where (`body`, given the
 * dialog's close for its links to other pages).
 */
export interface DangerBlock {
  title: string;
  intro: string;
  body?: (close: () => void) => ReactNode;
  /** Under the body, muted (another way to ask). */
  note?: string;
}

/** What a failed step shows: a block in place of the form, or words under the button. */
export type DangerFailure =
  { kind: 'blocked'; block: DangerBlock } | { kind: 'failed'; words: string };

export function DangerDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  words: DangerWords;
  icon: LucideIcon;
  typed?: TypedConfirm;
  /** Said before asking: it can't be done as things are (shown instead of the form). */
  blocked?: DangerBlock | null;
  run: () => Promise<void>;
  failureOf: (error: unknown) => DangerFailure;
  /** Done: the dialog has closed. */
  onDone: () => void;
}) {
  const { words, typed: confirm } = props;
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DangerFailure | null>(null);
  const setOpen = (open: boolean) => {
    if (busy) return; // on its way: its answer closes the dialog
    setTyped('');
    setFailure(null);
    props.onOpenChange(open);
  };
  const confirmed = !confirm || typedToConfirm(typed, confirm.expected);
  const go = async () => {
    if (!confirmed) return;
    setBusy(true);
    setFailure(null);
    try {
      await props.run();
    } catch (error) {
      setBusy(false);
      setFailure(props.failureOf(error));
      return;
    }
    setBusy(false);
    props.onOpenChange(false);
    props.onDone();
  };
  const block = failure?.kind === 'blocked' ? failure.block : props.blocked;
  const Icon = props.icon;
  return (
    <AlertDialog open={props.open} onOpenChange={setOpen}>
      <AlertDialogContent className="max-w-[520px]">
        {block ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{block.title}</AlertDialogTitle>
              <AlertDialogDescription>{block.intro}</AlertDialogDescription>
            </AlertDialogHeader>
            {block.body?.(() => setOpen(false))}
            {block.note ? <p className={formNote}>{block.note}</p> : null}
            <AlertDialogFooter>
              <AlertDialogCancel>{words.cancel}</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void go();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{words.title}</AlertDialogTitle>
              <AlertDialogDescription>{words.intro}</AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="m-0 grid list-disc gap-2 pl-5 text-body">
              {words.effects.map((effect) => (
                <li key={effect}>{effect}</li>
              ))}
            </ul>
            {confirm ? (
              <LabelledField label={confirm.label} hint={confirm.hint}>
                {(a11y) => (
                  <Input
                    {...a11y}
                    value={typed}
                    autoComplete="off"
                    autoCapitalize={confirm.autoCapitalize}
                    spellCheck={false}
                    onChange={(e) => setTyped(e.target.value)}
                  />
                )}
              </LabelledField>
            ) : null}
            {failure?.kind === 'failed' ? (
              <p className={formError} role="alert">
                {failure.words}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={busy}>
                {words.cancel}
              </AlertDialogCancel>
              <BusyButton
                type="submit"
                variant="destructive"
                busy={busy}
                busyLabel={words.busy}
                disabled={!confirmed}
                icon={<Icon aria-hidden />}
              >
                {words.action}
              </BusyButton>
            </AlertDialogFooter>
          </form>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * A block's way out: a button to the admin page where it is sorted out (Billing, Members). It
 * closes the dialog (`onGo`) as the page opens.
 */
export function GoToPage(props: {
  path: PagePath;
  label: string;
  icon: LucideIcon;
  onGo: () => void;
}) {
  const Icon = props.icon;
  return (
    <Button asChild variant="outline">
      <a href={pageHref(props.path)} onClick={props.onGo}>
        <Icon aria-hidden />
        {props.label}
      </a>
    </Button>
  );
}
