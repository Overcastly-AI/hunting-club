// Deleting a stand or an area: a Delete button, then a confirm step that names what goes
// (Delete it, or Keep it; the words are DELETE_CONFIRM, shared with the app), then "Area
// deleted" (deletedTitle, as the app says it). Errors are the caller's (saveError), shown with its
// other words.
import { DELETE_CONFIRM, deletedTitle } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Trash2 } from 'lucide-react';
import { Spinner } from '@huntclub/ui/components/spinner';
import { useState } from 'react';
import { useToast } from '../components/Toasts';
import { drawNote } from './classes';

export function DeleteConfirm(props: {
  /** "stand", "area": the button says Delete stand. */
  noun: string;
  /** Its name, in the question ("Delete Creek Stand?"). */
  name: string;
  onDelete: () => Promise<void>;
  /** Called with the failure; the step stays open to try again. */
  onError: (error: unknown) => void;
  disabled?: boolean;
  /** Opens at the confirm step (a stand's menu's Delete). */
  confirming?: boolean;
}) {
  const [confirming, setConfirming] = useState(props.confirming ?? false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const label = DELETE_CONFIRM.action(props.noun);
  if (!confirming)
    return (
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start text-destructive"
        onClick={() => setConfirming(true)}
        disabled={props.disabled}
      >
        <Trash2 aria-hidden />
        {label}
      </Button>
    );
  const remove = async () => {
    setBusy(true);
    try {
      await props.onDelete();
      toast({ tone: 'success', title: deletedTitle(props.noun) });
    } catch (e) {
      props.onError(e);
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2" role="group" aria-label={label}>
      <p className={drawNote}>{DELETE_CONFIRM.question(props.noun, props.name)}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          size="sm"
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => void remove()}
        >
          {busy ? <Spinner /> : <Trash2 aria-hidden />}
          {label}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setConfirming(false)} disabled={busy}>
          {DELETE_CONFIRM.keep}
        </Button>
      </div>
    </div>
  );
}
