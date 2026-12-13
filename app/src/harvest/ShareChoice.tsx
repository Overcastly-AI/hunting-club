import { ADD_EXACT_SPOT, ADD_EXACT_SPOT_HINT, yourAudienceSees } from '@huntclub/shared';
import { Text } from 'react-native';

import { useCheckInState, useLocationSharing } from '../checkin/CheckInRadio';
import { zoneOnlyWords } from '../map/place';
import { makeUiStyles, uiText } from '../theme';
import { ListRow, Switch, Tabs, TabsList, TabsTrigger } from '../ui';
import { SHARE_LABELS, harvestToShare, yourAudience } from './form';
import type { HarvestRadio } from './HarvestRadio';
import type { NewHarvest, SharedWith } from './harvests';

/** Under the choice when the harvest stays private. */
export const SHARE_COPY = {
  private: 'Private: only on this phone.',
  noRadio: 'Private: only on this phone. Connect your radio to share.',
  noOne: 'Private: only on this phone. To share, start or join a party.',
  sends: (target: Exclude<SharedWith, 'none'>) =>
    `Sends species, sex and where to ${yourAudience(target)}.`,
} as const;

type Props = {
  radio: HarvestRadio | null;
  /** Who it can go to (Log a harvest adds Private first): shareChoices / useShareTargets. */
  choices: readonly SharedWith[];
  value: SharedWith;
  onValueChange: (share: SharedWith) => void;
  /** The harvest being shared: what a Zone only share would say about where. */
  harvest: NewHarvest;
  addExactSpot: boolean;
  onAddExactSpotChange: (on: boolean) => void;
};

/**
 * Who a harvest is shared with, the one choice for Log a harvest and for Share on My harvests:
 * Party or Club (only those there are), what a share sends, and under the club's Zone only
 * policy what the party or club will see, with Add exact spot for that one share.
 */
export function ShareChoice({
  radio,
  choices,
  value,
  onValueChange,
  harvest,
  addExactSpot,
  onAddExactSpotChange,
}: Props) {
  const styles = useStyles();
  // Read again when the club's policy or Show my exact location changes (what a share sends).
  useLocationSharing(useCheckInState().radio);
  const sees = radio && value !== 'none' ? zoneOnlySees(radio, harvest, value, addExactSpot) : null;
  const line = shareLine(value, choices, !!radio);
  return (
    <>
      {choices.length > 1 ? (
        <Tabs<SharedWith> value={value} onValueChange={onValueChange}>
          <TabsList style={styles.stretch}>
            {choices.map((share) => (
              <TabsTrigger key={share} value={share} label={SHARE_LABELS[share]} />
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      <Text style={styles.body}>{line}</Text>
      {sees ? (
        <>
          <Text style={styles.body}>{sees.line}</Text>
          {sees.canAddExactSpot ? (
            <ListRow
              title={ADD_EXACT_SPOT}
              detail={ADD_EXACT_SPOT_HINT}
              action={
                <Switch
                  checked={addExactSpot}
                  onCheckedChange={onAddExactSpotChange}
                  accessibilityLabel={ADD_EXACT_SPOT}
                />
              }
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** What a share sends, in words: to the party or club, or why to no one. */
function shareLine(value: Props['value'], choices: Props['choices'], hasRadio: boolean): string {
  return value !== 'none'
    ? SHARE_COPY.sends(value)
    : choices.length > 1
      ? SHARE_COPY.private
      : hasRadio
        ? SHARE_COPY.noOne
        : SHARE_COPY.noRadio;
}

/**
 * Under the club's Zone only policy a share sends the zone by default (Location privacy): what
 * the party or club will see ("Your club sees: Zone 3", or the stand or spot once Add exact spot
 * is on), and whether there is a stand or spot to add. Null when the share sends the exact place
 * anyway (Exact, or Show my exact location on) or the harvest has no place.
 */
function zoneOnlySees(
  radio: HarvestRadio,
  harvest: NewHarvest,
  share: Exclude<SharedWith, 'none'>,
  addExactSpot: boolean,
): { line: string; canAddExactSpot: boolean } | null {
  if (radio.sharer.sharing() !== 'zone') return null;
  const where = radio.sharer.whereOf(harvestToShare(harvest));
  if (!where) return null;
  const canAddExactSpot = !!(harvest.pin || harvest.standMeshId);
  const exact = canAddExactSpot && addExactSpot && harvest.placeLabel;
  return {
    line: yourAudienceSees(share, exact || zoneOnlyWords(where, radio.names)),
    canAddExactSpot,
  };
}

const useStyles = makeUiStyles((ui) => ({
  stretch: { alignSelf: 'stretch' },
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
