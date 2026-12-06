import { router } from 'expo-router';

import { goBackOr } from '../navigation/goBack';
import { PAIR_RADIO_ROUTE } from '../radio/routes';
import { AdvancedRadioScreen } from '../settings/AdvancedRadioScreen';

export default function AdvancedRadioRoute() {
  return (
    <AdvancedRadioScreen
      onForgotten={() => router.replace(PAIR_RADIO_ROUTE)}
      onDone={() => goBackOr('/')}
    />
  );
}
