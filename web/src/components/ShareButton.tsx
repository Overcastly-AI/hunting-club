import { Button } from '@huntclub/ui/components/button';
import { Share2 } from 'lucide-react';
import { useState } from 'react';

/** What a share sends (the Web Share API's ShareData, the fields we use). */
export interface ShareContent {
  title: string;
  text: string;
  url: string;
}

/** The button's words after a sheet would not open (the copy button beside it still works). */
export const SHARE_FAILED = 'Could not share';

/** Whether this browser has its own share sheet (Safari on iPhone, Chrome on Android, most desktops). */
export const canShare = () =>
  typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * Opens the browser's own share sheet with `data` (an outline button with the share icon). Only
 * where the browser has one: elsewhere nothing shows, and the copy button beside the link does
 * the job. Closing the sheet without sharing is not a problem; a sheet that would not open says so.
 */
export function ShareButton(props: { label: string; data: ShareContent }) {
  const [failed, setFailed] = useState(false);
  if (!canShare()) return null;
  const share = async () => {
    setFailed(false);
    try {
      await navigator.share(props.data);
    } catch (error) {
      // AbortError: the person closed the sheet. Anything else: say so, and the link is still there.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setFailed(true);
    }
  };
  return (
    <>
      <Button variant="outline" onClick={() => void share()}>
        <Share2 aria-hidden />
        {failed ? SHARE_FAILED : props.label}
      </Button>
      <span role="status" className="sr-only">
        {failed ? `${SHARE_FAILED}. Copy the link instead.` : ''}
      </span>
    </>
  );
}
