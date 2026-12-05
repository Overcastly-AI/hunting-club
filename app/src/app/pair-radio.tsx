import { goBackOr } from '../navigation/goBack';
import { PairRadioScreen } from '../radio/ui/PairRadioScreen';

export default function PairRadioRoute() {
  return <PairRadioScreen onDone={() => goBackOr('/')} />;
}
