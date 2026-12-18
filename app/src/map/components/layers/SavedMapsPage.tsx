import { sourceLabel } from '@huntclub/shared';
import {
  Check,
  Download,
  Map as MapIcon,
  RefreshCw,
  Trash2,
  type LucideIcon,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { clubPackTitle, type LocalClubMapPack } from '../../../club/mapPacks';
import { NotEnoughSpaceError } from '../../../storage/diskSpace';
import { useUiTheme } from '../../../theme';
import { Badge, Button, confirm, Empty, inform, Sheet } from '../../../ui';
import { ControlIcon } from '../../../ui/icon';
import type { MapPack } from '../../mapPacks';
import { useLayersStyles, useSavedStyles } from './layersStyles';
import {
  PACK_STATUS_TONE,
  RETRY_REFUSED,
  SAVED_ON_THIS_PHONE,
  clubPackText,
  packStatusText,
} from './layersWords';

/** Where zones are downloaded and deleted (the Map tab). */
export type MapSaving = {
  onDownload: () => void;
  onDelete: (id: string) => void;
  /** Picks a failed download up where it stopped (rejects: no room on the phone). */
  onRetry: (id: string) => Promise<void>;
};

type Props = {
  visible: boolean;
  packs: readonly MapPack[];
  clubPacks: readonly LocalClubMapPack[];
  progress: Record<string, number>;
  saving: MapSaving;
  onClose: () => void;
  /** The header's Back to map layers. */
  back: ReactNode;
};

/** The Saved on this phone page: the club's maps, each downloaded area, and Download. */
export function SavedMapsPage({
  visible,
  packs,
  clubPacks,
  progress,
  saving,
  onClose,
  back,
}: Props) {
  const list = useLayersStyles();
  return (
    <Sheet
      visible={visible}
      steady
      title={SAVED_ON_THIS_PHONE}
      onClose={onClose}
      headerAction={back}
    >
      {packs.length === 0 && clubPacks.length === 0 ? (
        <Empty icon={MapIcon} title="No areas saved yet">
          Download the zone you hunt so the map works with no signal.
        </Empty>
      ) : (
        <View style={list.rows}>
          {clubPacks.map((pack) => (
            <SavedRow
              key={pack.packId}
              icon={Check}
              title={clubPackTitle(pack)}
              detail={clubPackText(pack)}
            />
          ))}
          {packs.map((pack) => (
            <SavedArea key={pack.id} pack={pack} percentage={progress[pack.id]} saving={saving} />
          ))}
        </View>
      )}
      <Button
        variant="default"
        icon={Download}
        label="Download the map for this area"
        onPress={saving.onDownload}
      />
    </Sheet>
  );
}

/** Asks before a downloaded area is deleted: resolves true to delete it. */
const askToDelete = (pack: MapPack) =>
  confirm('Delete this area?', `${pack.name} will no longer work without internet.`, 'Delete', {
    destructive: true,
    cancel: 'Keep',
  });

/** A downloaded area: its state, Retry when it failed, and Delete. */
function SavedArea({
  pack,
  percentage,
  saving,
}: {
  pack: MapPack;
  percentage: number | undefined;
  saving: MapSaving;
}) {
  const styles = useSavedStyles();
  const confirmDelete = async () => {
    if (await askToDelete(pack)) saving.onDelete(pack.id);
  };
  const retry = () =>
    saving.onRetry(pack.id).catch((error: unknown) => {
      if (error instanceof NotEnoughSpaceError) inform(RETRY_REFUSED, error.message);
    });
  return (
    <SavedRow
      icon={Download}
      title={`${pack.name}, ${sourceLabel(pack.source)}`}
      status={
        <Badge variant={PACK_STATUS_TONE[pack.status]} label={packStatusText(pack, percentage)} />
      }
    >
      <View style={styles.savedActions}>
        {pack.status === 'failed' ? (
          <Button
            variant="outline"
            icon={RefreshCw}
            label="Retry"
            accessibilityHint={`Downloads the rest of ${pack.name}`}
            onPress={() => void retry()}
          />
        ) : null}
        <Button
          variant="outline"
          icon={Trash2}
          label="Delete"
          accessibilityHint={`Deletes ${pack.name} from this phone`}
          onPress={() => void confirmDelete()}
        />
      </View>
    </SavedRow>
  );
}

/** One thing saved on the phone: a row under a hairline, not a card. */
function SavedRow({
  icon: Icon,
  title,
  detail,
  status,
  children,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  const styles = useSavedStyles();
  const list = useLayersStyles();
  const ui = useUiTheme();
  return (
    <View style={styles.saved}>
      <View style={styles.savedHead}>
        <ControlIcon icon={Icon} size={ui.control.icon} color={ui.colors['muted-foreground']} />
        <View style={styles.savedTexts}>
          <Text style={styles.savedTitle}>{title}</Text>
          {detail ? <Text style={list.savedDetail}>{detail}</Text> : null}
          {status ?? null}
        </View>
      </View>
      {children ?? null}
    </View>
  );
}
