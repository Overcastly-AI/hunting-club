import { Screen } from '../../components/Screen';
import { Alert, Button } from '../../ui';
import { radioCopy } from '../copy';
import { isLinked } from '../radioLink';
import { useRadio } from '../RadioProvider';
import {
  BluetoothAlerts,
  FindRadiosButton,
  FoundRadioList,
  NoRadiosFound,
  PairHelp,
  PairedRadioCard,
} from './PairRadioParts';
import { usePairRadio } from './usePairRadio';

type Props = {
  /** Called after "Done" (onboarding moves on; settings goes back). */
  onDone?: () => void;
  /** Onboarding: lets the hunter skip pairing for now. */
  onSkip?: () => void;
};

/** Onboarding step 1 and Club tab settings: find, pair and connect a radio. */
export function PairRadioScreen({ onDone, onSkip }: Props) {
  const { link, pairedRadio, repairNeeded, pair, forget } = useRadio();
  const { found, scanning, connectingId, failed, readiness, findRadios, connect } =
    usePairRadio(pair);

  const linked = isLinked(link, pairedRadio !== null);

  return (
    <Screen title={radioCopy.pair.title} description={linked ? undefined : radioCopy.pair.intro}>
      {pairedRadio ? (
        <PairedRadioCard ready={link === 'ready'} onDone={onDone} onForget={() => void forget()} />
      ) : null}

      <BluetoothAlerts repairNeeded={repairNeeded} readiness={readiness} />

      {!linked ? (
        <FindRadiosButton
          scanning={scanning}
          anyFound={found.length > 0}
          disabled={connectingId !== null}
          onPress={() => void findRadios()}
        />
      ) : null}

      {failed ? (
        <Alert variant="warning" live>
          {failed === 'notSaved' ? radioCopy.pair.notSaved : radioCopy.pair.failed}
        </Alert>
      ) : null}

      {!linked && found.length > 0 ? (
        <FoundRadioList
          found={found}
          connectingId={connectingId}
          onConnect={(radio) => void connect(radio)}
        />
      ) : null}

      {!linked && !scanning && readiness === 'granted' && found.length === 0 ? (
        <NoRadiosFound />
      ) : null}

      {onSkip && !linked ? (
        <Button variant="ghost" label={radioCopy.pair.setUpLater} onPress={onSkip} />
      ) : null}

      <PairHelp />
    </Screen>
  );
}
