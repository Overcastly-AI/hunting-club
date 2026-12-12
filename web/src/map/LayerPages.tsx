import {
  layerInfoLabel,
  layerInfoLines,
  OVERLAY_LAYERS,
  OVERLAY_LIMIT_PROMPT,
  type MapLayer,
  type OverlayId,
  type DrawnOverlayId,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { LAYER_ICONS } from './LayerRow';

/** The Back button's name on a layer's Info page. */
export const BACK_TO_LAYERS = 'Back to map layers';

/**
 * "Turn one off" (shared OVERLAY_LIMIT_PROMPT, as the app's sheet asks it): turning on one raster
 * overlay too many lists those on, one 48 px button each; Keep as is changes nothing.
 */
export function MakeRoom(props: {
  on: OverlayId;
  off: readonly DrawnOverlayId[];
  onPick: (off: DrawnOverlayId) => void;
  onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => first.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-3">
      <h3 id={titleId} className="m-0 text-label">
        {OVERLAY_LIMIT_PROMPT.title}
      </h3>
      <p className="m-0 text-body text-muted-foreground">
        {OVERLAY_LIMIT_PROMPT.body(OVERLAY_LAYERS[props.on].label)}
      </p>
      <div className="grid">
        {props.off.map((id, i) => {
          const layer = OVERLAY_LAYERS[id];
          const Icon = LAYER_ICONS[layer.icon];
          return (
            <Button
              key={id}
              ref={i === 0 ? first : undefined}
              variant="ghost"
              className="h-auto min-h-list-row justify-start gap-3 border-t border-border px-0 text-left"
              aria-label={OVERLAY_LIMIT_PROMPT.turnOff(layer.label)}
              onClick={() => props.onPick(id)}
            >
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <span className="grid">
                <span className="text-body">{layer.label}</span>
                <span className="text-small text-muted-foreground">{layer.sourceLine}</span>
              </span>
            </Button>
          );
        })}
      </div>
      <Button variant="outline" className="h-12" onClick={props.onCancel}>
        {OVERLAY_LIMIT_PROMPT.cancel}
      </Button>
    </div>
  );
}

/** A layer's Info page: the catalog's words, the same as the app's, with Back to the layers. */
export function LayerInfo(props: { layer: MapLayer; onBack: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  return (
    <div role="group" aria-label={layerInfoLabel(props.layer)} className="grid gap-3">
      <div className="flex items-center gap-2">
        <Button
          ref={back}
          variant="ghost"
          size="icon"
          className="size-12"
          aria-label={BACK_TO_LAYERS}
          onClick={props.onBack}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <h3 className="m-0 text-label">{props.layer.label}</h3>
      </div>
      <dl className="m-0 grid gap-3">
        {layerInfoLines(props.layer).map((line) => (
          <div key={line.term} className="grid gap-1">
            <dt className="text-label">{line.term}</dt>
            <dd className="m-0 text-body text-muted-foreground">{line.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
