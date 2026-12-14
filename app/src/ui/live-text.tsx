import { Text, type TextProps } from 'react-native';

import { useLiveRegion } from '../components/announce';

type Props = Omit<TextProps, 'children' | 'accessibilityLiveRegion'> & { children: string };

/**
 * A line of status (a send that failed, a search that found nothing), read out to screen readers
 * when it appears or changes, on iOS and Android alike (useLiveRegion).
 */
export function LiveText({ children, ...text }: Props) {
  return (
    <Text {...text} {...useLiveRegion(children)}>
      {children}
    </Text>
  );
}
