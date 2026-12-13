// The draw bar's pieces, shared by every editor on the web map (a shape, a stand, a stand's move):
// its count line, its tools named in words, and the toast once a save went through.
import { savedTitle } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ToastMessage } from '../components/Toasts';
import { MAP_SLOTS } from './slots';

/** The toast once a save went through ("Stand saved"); the editor has closed by then. */
export const savedToast = (noun: string): ToastMessage => ({
  tone: 'success',
  title: savedTitle(noun),
});

/**
 * A draw-bar tool, named in words on every screen (owner, 2026-12-08: the icons alone were not
 * understood, and a tablet has no hover for a tooltip), as in the app's draw bar (ShapeTools):
 * - `short`: one button `mapChrome.drawTool` in size, its icon over its short name
 *   (DRAW_TOOL_SHORT) in up to two lines; spoken by its whole name (`children`), which a tooltip
 *   also shows where the short name is cut (Move shape to the cross).
 * - `words`: its whole name beside its icon (a bar's one tool, Put at the cross).
 * Disabled, its icon and name turn muted together.
 */
export function DrawTool(
  props: {
    icon: LucideIcon;
    onClick: () => void;
    disabled?: boolean;
    children: string;
  } & ({ short: string; words?: never } | { words: true; short?: never }),
) {
  const icon = <props.icon aria-hidden />;
  if (props.words)
    return (
      <Button variant="outline" onClick={props.onClick} disabled={props.disabled}>
        {icon}
        {props.children}
      </Button>
    );
  const button = (
    <Button
      variant="ghost"
      aria-label={props.children}
      onClick={props.onClick}
      disabled={props.disabled}
      className="h-(--map-chrome-draw-tool-height) w-(--map-chrome-draw-tool-width) flex-col justify-start gap-0.5 px-0 py-1 whitespace-normal"
    >
      {icon}
      <span data-slot={MAP_SLOTS.drawToolName} className="text-center text-badge">
        {props.short}
      </span>
    </Button>
  );
  if (props.short === props.children) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{props.children}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The draw bar (`mapChrome.drawBar`): the editor's count (or next step) on one line at the foot
 * of its row (clear of the sheet's grabber), then its tools in a row, each named under its icon.
 */
export function DrawBar(props: { label: string; count: ReactNode; children?: ReactNode }) {
  return (
    <div
      data-slot={MAP_SLOTS.drawBar}
      role="group"
      aria-label={props.label}
      className="grid min-w-0 grid-rows-[var(--map-chrome-draw-bar-count)_var(--map-chrome-draw-tool-height)]"
    >
      <div className="flex min-w-0 items-end">{props.count}</div>
      <div className="flex min-w-0 items-start">{props.children}</div>
    </div>
  );
}

/** The draw bar's count or next step: one line, cut short to fit. */
export const drawCount = 'm-0 min-w-0 flex-1 truncate text-label';
