import { router } from 'expo-router';
import { Bluetooth, SlidersHorizontal } from 'lucide-react-native';

import { AboutSection } from '../../about/AboutSection';
import { ClubSection } from '../../club/ClubSection';
import { Screen } from '../../components/Screen';
import { HarvestList } from '../../harvest/HarvestList';
import { tabTitle } from '../../navigation/tabs';
import { PartySection } from '../../party/PartySection';
import { ScanCodeRow } from '../../party/ScanCodeRow';
import { YourNameSection } from '../../profile/NamePrompt';
import { radioCopy } from '../../radio/copy';
import { PAIR_RADIO_ROUTE } from '../../radio/routes';
import { RadioStatus } from '../../radio/ui/RadioStatus';
import { SafetyNote } from '../../safety/components/SafetyNote';
import { advancedRadioCopy } from '../../settings/advancedRadioCopy';
import { ADVANCED_RADIO_ROUTE } from '../../settings/routes';
import { TextSizeSection } from '../../settings/TextSizeSection';
import { ThemeSection } from '../../settings/ThemeSection';
import { ListGroup, ListGroupBody, ListRow, ListRowIcon } from '../../ui';

/**
 * The Club tab, laid out as a settings list: the club (its header and rows, and the club
 * account), Scan a QR code (a friend's Party QR code or a Club QR code), your party (start it, its
 * members, the Party QR code, leave it), your name, My harvests, your radio (its last row opens
 * Advanced radio settings), Theme, Text size and About, each a group of rows. No subtitle: the groups say what is here.
 */
export default function ClubTabScreen() {
  return (
    <Screen title={tabTitle('party')}>
      <ClubSection />
      <ScanCodeRow />
      <PartySection />
      <YourNameSection />
      <HarvestList />
      <ListGroup title={radioCopy.settingsEntry}>
        <ListGroupBody>
          <RadioStatus />
        </ListGroupBody>
        <ListRow
          leading={<ListRowIcon icon={Bluetooth} />}
          title={radioCopy.pair.title}
          chevron
          onPress={() => router.push(PAIR_RADIO_ROUTE)}
        />
        <ListRow
          leading={<ListRowIcon icon={SlidersHorizontal} />}
          title={advancedRadioCopy.title}
          chevron
          onPress={() => router.push(ADVANCED_RADIO_ROUTE)}
        />
      </ListGroup>
      <ThemeSection />
      <TextSizeSection />
      <AboutSection />
      <SafetyNote />
    </Screen>
  );
}
