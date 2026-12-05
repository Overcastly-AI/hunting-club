import { mapChrome } from '@huntclub/design';
import { Pressable, StyleSheet } from 'react-native';

import { hitSlop } from '../../ui';
import { DOWNLOAD_THIS_AREA } from './DownloadAreaSheet';
import { HaloText } from './HaloText';
import { FOOTER_GAP } from './MapFooter';

/** The map's line when the area on screen would not show with no signal (viewNotSaved). */
export const NOT_SAVED = 'Not saved for no-signal use';

/**
 * One line on the map over the footer line, in its 13 px halo text (no box): "Not saved for
 * no-signal use" and "Download this area", which opens Download this area. The whole line is the
 * button, its hit area 48 tall. Offline and the same on iOS and Android: the phone's own saved
 * maps say it, and the tiles come straight from USGS.
 */
export function NotSavedHint({ onDownload }: { onDownload: () => void }) {
  return (
    <Pressable
      testID="not-saved-hint"
      accessibilityRole="button"
      accessibilityLabel={`${NOT_SAVED}. ${DOWNLOAD_THIS_AREA}`}
      hitSlop={hitSlop(mapChrome.footer.height)}
      onPress={onDownload}
      style={styles.line}
    >
      <HaloText>{NOT_SAVED}</HaloText>
      <HaloText style={styles.action}>{DOWNLOAD_THIS_AREA}</HaloText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: mapChrome.footer.height,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: FOOTER_GAP,
  },
  action: { textDecorationLine: 'underline' },
});
