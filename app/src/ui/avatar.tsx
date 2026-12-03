import { Text, View } from 'react-native';

import { makeUiStyles, uiText } from '../theme';

type Props = {
  /** One or two letters (13/600). */
  initials: string;
  /** Spoken name (the person's or the club's). */
  accessibilityLabel: string;
  /** Round for a person, square for a club. */
  shape?: 'round' | 'square';
  /** 32 (default) or 28 (sm). */
  size?: 'default' | 'sm';
};

/**
 * Avatar, ported from packages/ui (redesign spec 5) with its AvatarFallback: initials on
 * `--accent`. The app has no photos, so the fallback is the avatar.
 */
export function Avatar({ initials, accessibilityLabel, shape = 'round', size = 'default' }: Props) {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[styles.avatar, styles[shape], size === 'sm' ? styles.sm : styles.regular]}
    >
      <Text style={styles.initials}>{initials}</Text>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: ui.colors.accent,
  },
  round: { borderRadius: ui.radius.full },
  square: { borderRadius: ui.radius.md },
  regular: { width: ui.control.avatar, height: ui.control.avatar },
  sm: { width: ui.control.avatarSm, height: ui.control.avatarSm },
  initials: { ...uiText('initials'), color: ui.colors.foreground },
}));
