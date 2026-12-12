import { APP_LABELS, TILT_CONTROL } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { ButtonGroupSeparator } from '@huntclub/ui/components/button-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@huntclub/ui/components/tooltip';
import { cn } from '@huntclub/ui/lib/utils';
import { Fullscreen, LocateFixed, Minus, Plus, type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

/** A cell of the right edge's icon group: an icon button named by its tooltip (on its left). */
export function ControlCell(props: {
  label: string;
  /** Its icon, or a short word in its place (3D). */
  icon: LucideIcon | string;
  onClick?: () => void;
  busy?: boolean;
  /** A toggle: on (aria-pressed), drawn in the pressed accent. */
  pressed?: boolean;
  className?: string;
  /** Wraps the button (a Popover trigger) inside the tooltip's trigger. */
  wrap?: (button: ReactNode) => ReactNode;
}) {
  const button = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={props.label}
      aria-busy={props.busy || undefined}
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={cn(
        'size-(--map-chrome-icon-cell) rounded-none bg-transparent aria-expanded:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90',
        props.className,
      )}
    >
      {typeof props.icon === 'string' ? (
        <span aria-hidden className="text-small font-bold tracking-tight">
          {props.icon}
        </span>
      ) : (
        <props.icon aria-hidden />
      )}
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{props.wrap ? props.wrap(button) : button}</TooltipTrigger>
      <TooltipContent side="left">{props.label}</TooltipContent>
    </Tooltip>
  );
}

/** 3D, where the basemap can tilt (Hunt Hybrid): on, and the tap that turns it on or off. */
export function TiltCell(props: { tilt: { on: boolean; onToggle: () => void } | undefined }) {
  if (!props.tilt) return null;
  return (
    <>
      <ButtonGroupSeparator orientation="horizontal" />
      <ControlCell
        label={TILT_CONTROL}
        icon="3D"
        pressed={props.tilt.on}
        onClick={props.tilt.onToggle}
      />
    </>
  );
}

/** Zoom in and out, on a desktop only (touch zooms with the fingers). */
export function ZoomCells(props: { onZoom: (delta: number) => void }) {
  return (
    <>
      <ButtonGroupSeparator orientation="horizontal" className="max-lg:hidden" />
      <ControlCell
        label="Zoom in"
        icon={Plus}
        onClick={() => props.onZoom(1)}
        className="max-lg:hidden"
      />
      <ButtonGroupSeparator orientation="horizontal" className="max-lg:hidden" />
      <ControlCell
        label="Zoom out"
        icon={Minus}
        onClick={() => props.onZoom(-1)}
        className="max-lg:hidden"
      />
    </>
  );
}

/** Fit property (with something to fit): fits it, and closes Layers. */
export function FitCell(props: {
  onFit: (() => void) | undefined;
  onOpenChange: (open: boolean) => void;
}) {
  const { onFit } = props;
  if (!onFit) return null;
  return (
    <>
      <ButtonGroupSeparator orientation="horizontal" />
      <ControlCell
        label={APP_LABELS.fitProperty}
        icon={Fullscreen}
        onClick={() => {
          onFit();
          props.onOpenChange(false);
        }}
      />
    </>
  );
}

/** Find me: the admin's own location, used on this map only and never sent. */
export function FindMeCell(props: { busy: boolean; onClick: () => void }) {
  return (
    <>
      <ButtonGroupSeparator orientation="horizontal" />
      <ControlCell
        label={APP_LABELS.findMe}
        icon={LocateFixed}
        busy={props.busy}
        onClick={props.onClick}
      />
    </>
  );
}
