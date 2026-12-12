import {
  creditLine,
  mapAttribution,
  mapCredits,
  MAP_DATA_WORDS,
  type LayerChoices,
  type Basemap,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { useId, useState } from 'react';
import { MAP_SLOTS } from './slots';

/**
 * The Map data line: the credit of the layers on and the club's pack under them, and Show full
 * credits (a 48 px target) for their whole credit under it, as the app's sheet has it. The phone's
 * footer shows the short form of the same credit; every part it leaves out is here.
 */
export function MapData(props: { choices: LayerChoices; pack: Basemap | undefined }) {
  const [full, setFull] = useState(false);
  const id = useId();
  return (
    <div data-slot={MAP_SLOTS.mapData} className="grid justify-items-start text-small">
      <p className="m-0 text-muted-foreground">
        {MAP_DATA_WORDS.label}:{' '}
        {creditLine(mapCredits(props.choices, { pack: props.pack ?? null }))}
      </p>
      <Button
        variant="ghost"
        className="h-12 px-0"
        aria-expanded={full}
        aria-controls={id}
        onClick={() => setFull(!full)}
      >
        {full ? MAP_DATA_WORDS.hide : MAP_DATA_WORDS.show}
      </Button>
      <p id={id} hidden={!full} className="m-0 text-muted-foreground">
        {mapAttribution(props.choices, props.pack)}
      </p>
    </div>
  );
}
