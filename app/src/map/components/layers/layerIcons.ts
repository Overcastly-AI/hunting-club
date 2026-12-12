import type { OverlayIconName } from '@huntclub/shared';
import {
  Droplets,
  MapPin,
  Mountain,
  Pentagon,
  Route,
  Spline,
  Trees,
  Users,
  Wind,
  type LucideIcon,
} from 'lucide-react-native';

import { STAND_ICON_COMPONENTS } from '../../../components/icons';

/** The catalog's overlay icon names, as components. */
export const LAYER_ICONS: Record<OverlayIconName, LucideIcon> = {
  ...STAND_ICON_COMPONENTS,
  Pentagon,
  Users,
  Wind,
  Trees,
  Route,
  Droplets,
  Spline,
  Mountain,
  MapPin,
};
