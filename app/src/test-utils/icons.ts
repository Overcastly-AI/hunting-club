import type { LucideIcon } from 'lucide-react-native';
import type { TestInstance } from 'test-renderer';

/** Lucide's class for an icon: Users is `lucide-users`, CircleCheck `lucide-circle-check`. */
const lucideClass = (icon: LucideIcon) =>
  `lucide-${(icon.displayName ?? '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`;

/** The drawn Lucide icons of one kind under `container`: their size and colour. */
export function iconsOf(container: TestInstance, icon: LucideIcon) {
  const name = lucideClass(icon);
  return container
    .queryAll(
      (node) =>
        node.type === 'RNSVGSvgView' &&
        String(node.props.className ?? '')
          .split(' ')
          .includes(name),
    )
    .map((node) => ({ size: node.props.width as number, color: node.props.stroke as string }));
}
