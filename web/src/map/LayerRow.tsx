import {
  layerInfoLabel,
  LEGEND_WORDS,
  OPACITY_STEP_LABELS,
  OPACITY_STEPS,
  type OpacityStep,
  type OverlayIconName,
  type OverlayRow,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Switch } from '@huntclub/ui/components/switch';
import { Segmented } from '@huntclub/ui/components/segmented';
import { cn } from '@huntclub/ui/lib/utils';
import {
  Droplets,
  Info,
  Mountain,
  Pentagon,
  MapPin,
  Route,
  Spline,
  Trees,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { useId } from 'react';
import { STAND_ICON_COMPONENTS } from '../components/standIcons';
import { MAP_SLOTS } from './slots';

/** The catalog's overlay icon names, as components (the stands' is the shared glyph). */
export const LAYER_ICONS: Record<OverlayIconName, LucideIcon> = {
  ...STAND_ICON_COMPONENTS,
  Pentagon,
  Users,
  Wind,
  Trees,
  Route,
  Droplets,
  Spline,
  Mountain,
  MapPin,
};

/** The opacity steps (Low, Medium, Full) as a layer row's Segmented options. */
const OPACITY_OPTIONS = OPACITY_STEPS.map((step) => ({
  value: step,
  label: OPACITY_STEP_LABELS[step],
}));

/**
 * An overlay's row, at least 48 tall: icon, label (16, the row's whole width so it never wraps
 * for a badge) over its second line, the badge beside its source line (13, muted); Info (its own
 * 48 target) and the Switch, as the app's row is. The label is the switch's (the whole row but
 * Info toggles). On, with an opacity, Low, Medium, Full show under it across the row's whole
 * width, with Legend on its own line under them for a layer with one (never beside, where it
 * squeezed the steps: UAT 2026-12-11), as the app's row is laid out. A layer the web cannot draw is greyed with "Available in the app", never hidden.
 */
export function LayerRow(props: {
  row: OverlayRow;
  onChange: (on: boolean) => void;
  onOpacity: (step: OpacityStep) => void;
  onInfo: () => void;
  onLegend: () => void;
}) {
  const { layer, on, unavailable } = props.row;
  const id = useId();
  const disabled = unavailable !== null;
  return (
    <div data-slot={MAP_SLOTS.layerRow} className="grid border-t border-border">
      <div className="flex min-h-list-row items-center gap-1">
        <LayerRowLabel row={props.row} id={id} />
        <Button
          variant="ghost"
          size="icon"
          className="size-12"
          aria-label={layerInfoLabel(layer)}
          data-info={layer.id}
          onClick={props.onInfo}
        >
          <Info aria-hidden />
        </Button>
        <Switch
          id={id}
          data-switch={layer.id}
          aria-label={layer.label}
          aria-describedby={`${id}-line`}
          checked={on}
          disabled={disabled}
          onCheckedChange={props.onChange}
        />
      </div>
      <LayerRowMore row={props.row} id={id} onOpacity={props.onOpacity} onLegend={props.onLegend} />
    </div>
  );
}

/**
 * Under an overlay's row, while it is on: its opacity (Low, Medium, Full) across the row's whole
 * width, and Legend on its own line under them for a layer with one. `id` is the row's own.
 */
function LayerRowMore(props: {
  row: OverlayRow;
  id: string;
  onOpacity: (step: OpacityStep) => void;
  onLegend: () => void;
}) {
  const { row, id } = props;
  const { layer } = row;
  if (!row.opacity && !row.legend) return null;
  return (
    <div data-slot={MAP_SLOTS.layerExpanded} className="grid justify-items-stretch gap-2 pb-2">
      {row.opacity ? (
        <Segmented
          aria-label={`${layer.label} opacity`}
          value={row.opacity}
          options={OPACITY_OPTIONS}
          onValueChange={props.onOpacity}
          className="w-full min-w-0"
        />
      ) : null}
      {row.legend ? (
        <>
          <Button
            variant="ghost"
            className="h-12 justify-self-start"
            aria-describedby={`${id}-legend`}
            data-legend-button={layer.id}
            onClick={props.onLegend}
          >
            {LEGEND_WORDS.show}
          </Button>
          <span id={`${id}-legend`} hidden>
            {LEGEND_WORDS.showHint(layer.label)}
          </span>
        </>
      ) : null}
    </div>
  );
}

/** An overlay row's label (the Switch's, by `id`): its icon, its name and its second line. */
function LayerRowLabel(props: { row: OverlayRow; id: string }) {
  const { id } = props;
  const { layer, unavailable } = props.row;
  const Icon = LAYER_ICONS[layer.icon];
  const disabled = unavailable !== null;
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3',
        disabled && 'cursor-default',
      )}
    >
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1">
        <span className={cn('text-body', disabled && 'text-muted-foreground')}>{layer.label}</span>
        <span
          data-slot={MAP_SLOTS.layerSecondLine}
          id={`${id}-line`}
          className="min-w-0 text-small text-muted-foreground"
        >
          {unavailable ?? layer.sourceLine}
        </span>
      </span>
    </label>
  );
}
