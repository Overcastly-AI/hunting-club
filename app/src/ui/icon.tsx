import type { LucideIcon } from 'lucide-react-native';

/**
 * A Lucide icon inside a control: decoration, hidden from screen readers (every control that
 * shows one also has words, spoken or drawn).
 */
export function ControlIcon({
  icon: Icon,
  size,
  color,
  strokeWidth,
}: {
  icon: LucideIcon;
  size: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Icon
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
