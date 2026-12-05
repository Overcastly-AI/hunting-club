import { mapChrome, sharedMark, UI_BORDER_WIDTH } from '@huntclub/design';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { shapeCopy } from '../../chat/shapes';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { Button } from '../../ui';
import { PinDiamond } from './SharedShapesLayer';

/**
 * Says whose chat the pink shapes on the map came from, "From chat with Dale", with Hide: a
 * small plate under the pill, there for as long as the overlay is, so a chat's pins and lines
 * are never mistaken for the club's own. The diamond is the shapes' own key.
 */
export function ShapeOverlayBanner({
  name,
  onHide,
  style,
}: {
  name: string;
  onHide: () => void;
  style: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const words = shapeCopy.overlay(name);
  return (
    <View testID="shape-overlay" style={[styles.plate, style]} accessibilityLabel={words}>
      <PinDiamond />
      <Text style={styles.words} numberOfLines={2}>
        {words}
      </Text>
      <Button
        variant="ghost"
        size="sm"
        label={shapeCopy.hide}
        spoken={shapeCopy.hideSpoken(name)}
        onPress={onHide}
      />
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  plate: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: mapChrome.pill.height,
    paddingLeft: spacing.sm + (mapChrome.pill.height - sharedMark.pin) / 2,
    paddingRight: spacing.xs,
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  words: { ...uiText('label'), color: ui.colors.foreground, flexShrink: 1 },
}));
