import { mapChrome } from '@huntclub/design';
import {
  CREDIT_WORDS,
  creditWords,
  estimateCreditWidth,
  fitCredit,
  type CreditId,
} from '@huntclub/shared';
import { Info } from 'lucide-react-native';
import { Alert, Pressable, View } from 'react-native';

import { makeUiStyles, mapPictureOf, spacing, uiText } from '../../theme';
import { hitSlop } from '../../ui/hit';
import { scaleBar } from '../geo';
import { HaloText } from './HaloText';
import { SCALE_LABEL_GAP, ScaleBar } from './ScaleBar';

/** The gap between the scale and the credit. */
export const FOOTER_GAP = spacing.sm;

/** The collapsed credit's icon, px (its target grows to 48 x 48). */
const INFO_ICON = 16;

/** Every credit, one per line, as the collapsed credit's info button shows them. */
export const showCredits = (credits: readonly CreditId[]) =>
  Alert.alert(CREDIT_WORDS.title, creditWords(credits, 'full').join('\n'));

/**
 * The footer line (docs/DESIGN.md "Map chrome" 6): the scale bar and its length, then the credit
 * of every source the map draws (the shared `mapCredits`), bottom left above the sheet's peek,
 * fitted to the room right of the scale in `width` (the shared `fitCredit`, estimated as text is
 * not measured here): one line, or two, never under 13 px, else "©" and an info button that lists
 * every credit. The full attribution is in Map layers.
 */
export function MapFooter({
  lat,
  zoom,
  credits,
  width,
}: {
  lat: number;
  zoom: number;
  credits: readonly CreditId[];
  /** The widest the footer line may be, px. */
  width: number;
}) {
  const styles = useStyles();
  const scale = scaleBar(lat, zoom);
  const left = scale.width + SCALE_LABEL_GAP + estimateCreditWidth(scale.label) + FOOTER_GAP;
  const fit = fitCredit(credits, width - left);
  return (
    <View style={styles.line} pointerEvents="box-none">
      <View pointerEvents="none">
        <ScaleBar lat={lat} zoom={zoom} />
      </View>
      {fit.form === 'collapsed' ? (
        <Pressable
          testID="map-credit-info"
          accessibilityRole="button"
          accessibilityLabel={CREDIT_WORDS.button}
          hitSlop={hitSlop(INFO_ICON, INFO_ICON)}
          onPress={() => showCredits(credits)}
          style={styles.info}
        >
          <HaloText style={styles.credit}>{CREDIT_WORDS.mark}</HaloText>
          <Info size={INFO_ICON} color={styles.icon.color} />
        </Pressable>
      ) : (
        <View pointerEvents="none">
          {fit.lines.map((line) => (
            <HaloText key={line} testID="map-credit" style={styles.credit}>
              {line}
            </HaloText>
          ))}
        </View>
      )}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  line: {
    minHeight: mapChrome.footer.height,
    flexDirection: 'row',
    alignItems: 'flex-end',
    columnGap: FOOTER_GAP,
  },
  credit: uiText('mapDetail'),
  info: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  icon: { color: mapPictureOf(ui).text },
}));
