import { useKeepAwake } from 'expo-keep-awake';
import { LogOut, Sunrise, Tablet } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatClockTime, hasClubFeatures, sunReadout } from '@huntclub/shared';
import { useClubEntitlement } from '../club/entitlement';
import { HoldToConfirm } from '../components/HoldToConfirm';
import { Screen } from '../components/Screen';
import { useNow } from '../hooks/useNow';
import { sunSentence } from './sunLine';
import { nodePosition } from '../map/meshMapData';
import { SafetyLayer } from '../safety/SafetyLayer';
import { ICON_SIZE, makeUiStyles, spacing, tabularNums, uiText, useUiTheme } from '../theme';
import { useBoardRadio, type BoardRadio } from './BoardRadio';
import { boardCopy } from './copy';
import { boardLinkStatus, buildBoard } from './boardModel';
import { BoardMap } from './components/BoardMap';
import { LinkBanner } from './components/LinkBanner';
import { OpenStandsList } from './components/OpenStandsList';
import { OutList } from './components/OutList';
import { Empty } from '../ui';

/** Clock and ages on the board refresh every 15 s. */
const BOARD_TICK_MS = 15_000;

/** Re-renders whenever the board radio hears a check-in change, a position or a link change. */
function useBoardRadioUpdates(radio: BoardRadio | null): void {
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (!radio) return;
    const bump = () => setVersion((v) => v + 1);
    const offs = [
      radio.board.on('change', bump),
      radio.client.on('state', bump),
      radio.client.on('nodeinfo', bump),
      radio.client.on('position', bump),
    ];
    return () => offs.forEach((off) => off());
  }, [radio]);
}

/**
 * Android's back button does nothing on the board: only Leave board (held) leaves it, so a bump
 * can't. On iOS the stack's swipe-back is off for the board (app/src/app/_layout.tsx).
 */
function useNoHardwareBack(): void {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);
}

/**
 * Clubhouse board (club only): a landscape wall tablet with the map on one
 * side and everyone out on the other. Overdue hunters are highlighted, and the
 * full-screen alert comes from the same SafetyLayer as the phone app. The
 * screen stays awake. Safety alerts show even when the club's subscription
 * has lapsed; only the board itself freezes. Leave board (press and hold)
 * calls `onLeave`, in both states.
 */
export function BoardScreen({ onLeave }: { onLeave: () => void }) {
  const styles = useStyles();
  useKeepAwake();
  useNoHardwareBack();
  const radio = useBoardRadio();
  const entitlement = useClubEntitlement();
  const now = useNow(BOARD_TICK_MS);
  useBoardRadioUpdates(radio);
  const leave = <HoldToConfirm label={boardCopy.leave} icon={LogOut} onConfirm={onLeave} />;

  if (!hasClubFeatures(entitlement, now)) {
    return (
      <>
        <Screen title={boardCopy.title}>
          <Empty icon={Tablet} title={boardCopy.lockedTitle}>
            {boardCopy.lockedBody}
          </Empty>
          {leave}
        </Screen>
        <SafetyLayer canReply={false} onShowOnMap={() => undefined} />
      </>
    );
  }

  const { board, link, clubhouse } = boardView(radio, now);

  return (
    <View style={styles.root}>
      <View style={styles.mapPane}>
        <BoardMap radio={radio} now={now} />
      </View>
      <SafeAreaView style={styles.listPane} edges={['top', 'right', 'bottom']}>
        <BoardHeader clubName={entitlement!.clubName} now={now} clubhouse={clubhouse} />
        <LinkBanner {...link} />
        <ScrollView contentContainerStyle={styles.lists}>
          <OutList entries={board.out} />
          <OpenStandsList stands={board.openStands} />
        </ScrollView>
        {leave}
      </SafeAreaView>
      <SafetyLayer canReply={false} onShowOnMap={() => undefined} />
    </View>
  );
}

/** What the board shows from what its radio has heard: who is out, the open stands, the link. */
function boardView(radio: BoardRadio | null, now: number) {
  const input = radio
    ? {
        myNodeNum: radio.client.myNodeNum,
        nodes: radio.client.nodes,
        checkIns: radio.board.all,
        stands: radio.stands,
        zones: radio.zones,
        graceMinutes: radio.graceMinutes,
        ...(radio.names ? { names: radio.names } : {}),
      }
    : null;
  const board = input ? buildBoard(input, now) : { out: [], openStands: [] };
  const link = boardLinkStatus(radio ? radio.client.state : null, input ?? EMPTY, now);
  const self = radio?.client.nodes.get(radio.client.myNodeNum);
  const clubhouse = self ? nodePosition(self) : undefined;
  return { board, link, clubhouse };
}

/** The club's name and the clock, then the sunrise or sunset line at the clubhouse. */
function BoardHeader({
  clubName,
  now,
  clubhouse,
}: {
  clubName: string;
  now: number;
  clubhouse: ReturnType<typeof nodePosition> | undefined;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {clubName}
        </Text>
        <Text style={[styles.title, styles.clock]}>{formatClockTime(new Date(now))}</Text>
      </View>
      <View style={styles.sunRow}>
        <Sunrise
          size={ICON_SIZE.lg}
          color={ui.colors['muted-foreground']}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <Text style={styles.sun}>{sunSentence(sunReadout(clubhouse ?? null, now))}</Text>
      </View>
    </>
  );
}

const EMPTY = { myNodeNum: 0, nodes: new Map() };

const useStyles = makeUiStyles((ui) => ({
  root: { flex: 1, flexDirection: 'row', backgroundColor: ui.colors.card },
  mapPane: { flex: 1 },
  listPane: { flex: 1, padding: spacing.lg, gap: spacing.md },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.md,
  },
  /** Club name and clock in the display style (36/40, 600), the biggest type in the app. */
  title: { ...uiText('display'), color: ui.colors.foreground, flexShrink: 1 },
  /** Fixed-width digits, so the clock does not shift as the minutes change. */
  clock: tabularNums,
  sunRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sun: { ...uiText('pageTitle'), color: ui.colors.foreground, flexShrink: 1 },
  /** Out now, then the open stands: scrolls if more are out than the tablet holds. */
  lists: { gap: spacing.lg, paddingBottom: spacing.lg },
}));
