import { mapChrome } from '@huntclub/design';
import {
  CREDIT_FIT,
  CREDIT_WORDS,
  creditHasInfo,
  creditWords,
  estimateCreditWidth,
  fitCredit,
  type CreditId,
} from '@huntclub/shared';
import { Info } from 'lucide-react-native';
import { Alert, Pressable, View } from 'react-native';

import { makeUiStyles, spacing, uiText } from '../../theme';
import { hitSlop } from '../../ui/hit';
import { mapScaleBar } from '../geo';
import { useStylePicture } from '../mapStyleTheme';
import { HaloText } from './HaloText';
import { SCALE_BACKING, SCALE_LABEL_GAP, ScaleBar } from './ScaleBar';

/** The gap between the scale's backing and the credit. */
export const FOOTER_GAP = mapChrome.footer.gap;

/** The credit's info icon, px (its target grows to 48 x 48). */
const INFO_ICON = CREDIT_FIT.icon;

/** Every credit, one per line, as the credit's info button shows them. */
export const showCredits = (credits: readonly CreditId[]) =>
  Alert.alert(CREDIT_WORDS.title, creditWords(credits, 'full').join('\n'));

/**
 * The footer line (docs/DESIGN.md "Map chrome" 6): the scale bar and its length on their backing,
 * then the credit of every source the map draws (the shared `mapCredits`), bottom left above the
 * sheet's peek, fitted to the room right of the scale in `width` (the shared `fitCredit`,
 * estimated as text is not measured here): one line, never under 13 px, else "©". Wherever it is not whole, an
 * info button after it (a 48 px target) lists every credit in full. The full attribution is in
 * Map layers. All of it draws in the map style's picture (`useStylePicture`), never the app's theme.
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
  const picture = useStylePicture();
  const scale = mapScaleBar(lat, zoom);
  const left =
    scale.length +
    SCALE_LABEL_GAP +
    estimateCreditWidth(scale.label) +
    SCALE_BACKING.pad +
    FOOTER_GAP;
  const fit = fitCredit(credits, width - left);
  const last = fit.lines[fit.lines.length - 1];
  return (
    <View style={styles.line} pointerEvents="box-none">
      <View pointerEvents="none">
        <ScaleBar lat={lat} zoom={zoom} />
      </View>
      {/* The info button after the credit's last line (`CREDIT_FIT.info` is its room there). */}
      <View pointerEvents="box-none">
        {fit.lines.slice(0, -1).map((line) => (
          <CreditText key={line} line={line} />
        ))}
        <View style={styles.last} pointerEvents="box-none">
          {last === undefined ? null : <CreditText line={last} />}
          {creditHasInfo(fit) ? (
            <Pressable
              testID="map-credit-info"
              accessibilityRole="button"
              accessibilityLabel={CREDIT_WORDS.button}
              hitSlop={hitSlop(INFO_ICON, INFO_ICON)}
              onPress={() => showCredits(credits)}
              style={styles.info}
            >
              {fit.form === 'collapsed' ? (
                <HaloText picture={picture} style={styles.credit}>
                  {CREDIT_WORDS.mark}
                </HaloText>
              ) : null}
              <Info size={INFO_ICON} color={picture.text} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** One line of the credit. */
function CreditText({ line }: { line: string }) {
  const styles = useStyles();
  const picture = useStylePicture();
  return (
    <HaloText testID="map-credit" picture={picture} style={styles.credit}>
      {line}
    </HaloText>
  );
}

const useStyles = makeUiStyles(() => ({
  line: {
    minHeight: mapChrome.footer.height,
    flexDirection: 'row',
    alignItems: 'flex-end',
    columnGap: FOOTER_GAP,
  },
  credit: uiText('mapDetail'),
  last: { flexDirection: 'row', alignItems: 'center', columnGap: CREDIT_FIT.info - INFO_ICON },
  info: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
}));
