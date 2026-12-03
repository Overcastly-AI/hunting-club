import { router } from 'expo-router';
import { Bluetooth } from 'lucide-react-native';

import { AboutSection } from '../../about/AboutSection';
import { ClubSection } from '../../club/ClubSection';
import { Screen } from '../../components/Screen';
import { HarvestList } from '../../harvest/HarvestList';
import { tabTitle } from '../../navigation/tabs';
import { PartyQr } from '../../party/PartyQr';
import { YourNameSection } from '../../profile/NamePrompt';
import { radioCopy } from '../../radio/copy';
import { PAIR_RADIO_ROUTE } from '../../radio/routes';
import { RadioStatus } from '../../radio/ui/RadioStatus';
import { SafetyNote } from '../../safety/components/SafetyNote';
import { ThemeSection } from '../../settings/ThemeSection';
import { Button, Card, CardContent, CardHeader, CardTitle } from '../../ui';

export default function PartyScreen() {
  return (
    <Screen
      title={tabTitle('party')}
      description="Start a party or scan a Party QR code to hunt together."
    >
      <ClubSection />
      <PartyQr />
      <YourNameSection />
      <HarvestList />
      <Card>
        <CardHeader>
          <CardTitle>{radioCopy.settingsEntry}</CardTitle>
        </CardHeader>
        <CardContent>
          <RadioStatus />
          <Button
            variant="outline"
            icon={Bluetooth}
            label={radioCopy.pair.title}
            onPress={() => router.push(PAIR_RADIO_ROUTE)}
          />
        </CardContent>
      </Card>
      <ThemeSection />
      <AboutSection />
      <SafetyNote />
    </Screen>
  );
}
