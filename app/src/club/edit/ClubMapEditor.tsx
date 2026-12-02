import { mapChrome } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  canClose,
  checkStand,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  drawnPolygon,
  drawProblem,
  drawReducer,
  drawStillNeeded,
  drawTitle,
  EDIT_PILL,
  hasClubFeatures,
  isPlaced,
  newStand,
  pluralize,
  polygonBounds,
  PUT_AT_CROSS,
  ringAcres,
  saveError,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  STAND_TYPES,
  standDraft,
  standDraftName,
  standEditTitle,
  startDrawing,
  type DrawAction,
  type DrawState,
  type StandDraft,
  type StandType,
} from '@huntclub/shared';
import { Camera, Map, type ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { Crosshair, Pentagon, Plus, Trash2, Undo2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { OptionButtons } from '../../components/OptionButtons';
import { baseOf, basemapStyle, CONTINENTAL_US_VIEW, DEFAULT_BASEMAP } from '../../map/basemaps';
import { MAP_CHROME_OFF } from '../../map/components/MapLayers';
import { boundsAround, groundPoint, type CameraView } from '../../map/geo';
import { makeStyles, radii, sizes, spacing, textStyles } from '../../theme';
import { useClub, useClubMapPacks, type EditOutcome } from '../ClubProvider';
import { entitlementOf } from '../entitlement';
import type { ClubPlan, PlanStand } from '../store';
import { editCopy } from './copy';
import { Cross } from './Cross';
import {
  CornerHandles,
  DrawnShape,
  PropertyLineLayer,
  StandHandle,
  StandMarker,
} from './EditLayers';
import type { MapFrame } from './useMapDrag';

/** What the admin is changing: the property line, or one stand (new or saved). */
type Edit = { kind: 'line'; draw: DrawState } | { kind: 'stand'; draft: StandDraft };

/** The plate at the bottom never covers more of the map than this; its body scrolls. */
const PANEL_MAX = '55%';

/** Room around the property when the editor opens on it. */
const FIT_PADDING = { top: 120, bottom: 280, left: 48, right: 48 };

const TYPE_OPTIONS = STAND_TYPES.map((type) => STAND_TYPE_LABELS[type]);
const typeOf = (label: string) =>
  STAND_TYPES.find((type) => STAND_TYPE_LABELS[type] === label) as StandType;

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

/** Where the editor opens: on the property, else its stands, else its map pack, else the US. */
function openingView(plan: ClubPlan, packBounds: [number, number, number, number] | undefined) {
  const bounds = plan.boundary
    ? polygonBounds(plan.boundary)
    : (boundsAround(plan.stands.map((s) => ({ lat: s.lat, lon: s.lon }))) ?? packBounds);
  return bounds ? { bounds, padding: FIT_PADDING } : CONTINENTAL_US_VIEW;
}

/**
 * The club map editor (club admins only; docs/DESIGN.md "Map chrome" 7: editing is its own
 * mode). The map runs edge to edge with the property line and the stands; the pill names what
 * is being changed with Done and Cancel, and the plate at the bottom holds the tools and fields.
 * The property line: tap the map (or move it and use Add corner) to add corners, drag a corner or
 * use Move corner to the cross to move it, Remove corner, Undo, and a tap on the first corner
 * closes the shape. A stand: Add stand, then tap the map or Put at the cross; drag it to move it;
 * name it and pick its type. The rules, words and tools are the web admin's (@huntclub/shared).
 * Done saves on the phone at once and sends when there is signal (edits.ts), so it all works
 * offline, the same on iOS and Android.
 */
export function ClubMapEditor({
  clubId,
  onClose,
  now = Date.now,
}: {
  clubId: string;
  onClose: () => void;
  now?: () => number;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { clubs, loadPlan, saveLine, saveStand } = useClub();
  const club = clubs.find((c) => c.id === clubId);
  const canEdit = club?.role === 'admin' && hasClubFeatures(entitlementOf(club), now());
  const clubPacks = useClubMapPacks();
  const [plan, setPlan] = useState<ClubPlan | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<CameraView | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [panelHeight, setPanelHeight] = useState(0);

  const reloadPlan = useCallback(() => loadPlan(clubId).then(setPlan), [clubId, loadPlan]);
  useEffect(() => {
    if (canEdit) void reloadPlan();
  }, [canEdit, reloadPlan]);

  const basemap = DEFAULT_BASEMAP;
  const onLight = baseOf(basemap) === 'topo';
  const clubPack = clubPacks.find((pack) => pack.clubId === clubId);
  const mapStyle = useMemo(() => basemapStyle(basemap, clubPack), [basemap, clubPack]);
  const frame: MapFrame | null = view && size ? { view, size } : null;
  // The cross is the middle of the open map: between the pill and the plate at the bottom.
  const pillBottom = insets.top + mapChrome.inset + mapChrome.pill.height;
  const cross = size
    ? { x: size.width / 2, y: (pillBottom + size.height - panelHeight) / 2 }
    : null;
  const atCross = frame && cross ? groundPoint(cross, frame.view, frame.size) : null;

  if (!canEdit) {
    return (
      <View style={[styles.root, styles.refused, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.body}>{editCopy.adminsOnly}</Text>
        <Button label={editCopy.close} onPress={onClose} />
      </View>
    );
  }

  const begin = (next: Edit) => {
    setEdit(next);
    setError(null);
    setNameError(null);
    setMessage(null);
  };
  const dispatch = (action: DrawAction) => {
    setError(null);
    setEdit((e) => (e?.kind === 'line' ? { kind: 'line', draw: drawReducer(e.draw, action) } : e));
  };
  const placeStand = (to: LatLon) =>
    setEdit((e) => (e?.kind === 'stand' ? { ...e, draft: { ...e.draft, ...to } } : e));

  const finish = async (noun: string, save: () => Promise<EditOutcome>) => {
    setBusy(true);
    try {
      const outcome = await save();
      setEdit(null);
      setMessage(editCopy.saved(noun, outcome));
      await reloadPlan();
    } catch (e) {
      setError(saveError(e, noun));
    } finally {
      setBusy(false);
    }
  };
  const done = () => {
    if (!edit) return;
    if (edit.kind === 'line') {
      const subject = DRAW_SUBJECTS.line;
      const problem = drawProblem(edit.draw, subject.rule);
      if (problem) return setError(drawStillNeeded(subject, problem));
      return void finish(subject.noun, () => saveLine(clubId, drawnPolygon(edit.draw)));
    }
    // The shared stand schema first: a stand it refuses is never saved.
    const checked = checkStand(edit.draft);
    setNameError(checked === STAND_PROBLEMS.name ? checked : null);
    if (typeof checked === 'string')
      return setError(checked === STAND_PROBLEMS.name ? null : checked);
    const fields = { name: checked.name, type: checked.type, lat: checked.lat, lon: checked.lon };
    return void finish('stand', () => saveStand(clubId, { standId: edit.draft.id, fields }));
  };

  const onMapPress = (event: NativeSyntheticEvent<{ lngLat: [number, number] }>) => {
    const [lon, lat] = event.nativeEvent.lngLat;
    if (edit?.kind === 'stand') placeStand({ lat, lon });
    else if (edit?.kind === 'line')
      dispatch(
        edit.draw.closed ? { type: 'select', index: null } : { type: 'add', at: [lon, lat] },
      );
  };
  const onRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const { center, zoom, bearing } = event.nativeEvent;
    setView({ center: { lon: center[0], lat: center[1] }, zoom, bearing: bearing ?? 0 });
  };

  const editingId = edit?.kind === 'stand' ? edit.draft.id : undefined;
  const title = !edit
    ? (club?.name ?? editCopy.title)
    : edit.kind === 'line'
      ? drawTitle(DRAW_SUBJECTS.line)
      : standEditTitle(edit.draft);

  return (
    <View
      style={styles.root}
      testID="club-map-editor"
      onLayout={(e: LayoutChangeEvent) => setSize(e.nativeEvent.layout)}
    >
      {plan ? (
        <Map
          testID="map"
          style={styles.map}
          mapStyle={mapStyle}
          {...MAP_CHROME_OFF}
          touchRotate={false}
          onRegionDidChange={onRegionDidChange}
          onPress={onMapPress}
        >
          <Camera initialViewState={openingView(plan, clubPack?.bounds)} />
          {plan.boundary && edit?.kind !== 'line' ? (
            <PropertyLineLayer id="club-line" shape={plan.boundary} onLight={onLight} />
          ) : null}
          {edit?.kind === 'line' ? (
            <>
              <DrawnShape state={edit.draw} onLight={onLight} />
              <CornerHandles state={edit.draw} frame={frame} dispatch={dispatch} />
            </>
          ) : null}
          {plan.stands
            .filter((s) => s.id !== editingId)
            .map((s: PlanStand) => (
              <StandMarker
                key={s.id}
                id={s.id}
                name={s.name}
                type={s.type}
                at={s}
                onPress={() => (edit ? undefined : begin({ kind: 'stand', draft: standDraft(s) }))}
              />
            ))}
          {edit?.kind === 'stand' && isPlaced(edit.draft) ? (
            <StandHandle
              name={standDraftName(edit.draft)}
              type={edit.draft.type}
              at={edit.draft}
              frame={frame}
              onMove={placeStand}
            />
          ) : null}
        </Map>
      ) : null}

      {edit && cross ? <Cross at={cross} /> : null}

      <View
        style={[
          styles.pill,
          { top: insets.top + mapChrome.inset, left: insets.left + mapChrome.inset },
          { right: insets.right + mapChrome.inset },
        ]}
        accessibilityRole="toolbar"
        accessibilityLabel={title}
      >
        <Text style={styles.pillTitle}>{title}</Text>
        {edit ? (
          <>
            <PillButton label={EDIT_PILL.cancel} onPress={() => setEdit(null)} disabled={busy} />
            <PillButton
              label={busy ? EDIT_PILL.saving : EDIT_PILL.done}
              onPress={done}
              disabled={busy}
              primary
            />
          </>
        ) : (
          <PillButton label={editCopy.close} onPress={onClose} />
        )}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.panelWrap}
        pointerEvents="box-none"
      >
        <View
          style={[styles.panel, { paddingBottom: insets.bottom + spacing.md }]}
          onLayout={(e: LayoutChangeEvent) => setPanelHeight(e.nativeEvent.layout.height)}
        >
          <ScrollView contentContainerStyle={styles.panelBody} keyboardShouldPersistTaps="handled">
            {!edit ? (
              <RestPanel
                hasLine={!!plan?.boundary}
                hasStands={!!plan?.stands.length}
                message={message}
                onLine={() =>
                  begin({ kind: 'line', draw: startDrawing(plan?.boundary ?? undefined) })
                }
                onAddStand={() => begin({ kind: 'stand', draft: newStand() })}
              />
            ) : edit.kind === 'line' ? (
              <LinePanel state={edit.draw} dispatch={dispatch} atCross={atCross} error={error} />
            ) : (
              <StandPanel
                draft={edit.draft}
                onChange={(draft) => setEdit({ kind: 'stand', draft })}
                onPutAtCross={() => atCross && placeStand(atCross)}
                canPutAtCross={atCross !== null}
                nameError={nameError}
                error={error}
              />
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** At rest: draw or edit the property line, add a stand, and what the last save did. */
function RestPanel(props: {
  hasLine: boolean;
  hasStands: boolean;
  message: string | null;
  onLine: () => void;
  onAddStand: () => void;
}) {
  const styles = useStyles();
  return (
    <>
      {props.message ? (
        <Banner tone="success" live>
          {props.message}
        </Banner>
      ) : null}
      {props.hasStands ? <Text style={styles.how}>{editCopy.restHow}</Text> : null}
      <View style={styles.actions}>
        <Button
          icon={Pentagon}
          label={props.hasLine ? editCopy.editLine : editCopy.drawLine}
          onPress={props.onLine}
        />
        <Button icon={Plus} label={editCopy.addStand} onPress={props.onAddStand} />
      </View>
    </>
  );
}

/** Drawing the property line: the count, the tools (the web's draw bar), how, and what to fix. */
function LinePanel(props: {
  state: DrawState;
  dispatch: (action: DrawAction) => void;
  atCross: LatLon | null;
  error: string | null;
}) {
  const styles = useStyles();
  const { state, dispatch, atCross } = props;
  const subject = DRAW_SUBJECTS.line;
  const problem = drawProblem(state, subject.rule);
  const still = state.closed && problem ? drawStillNeeded(subject, problem) : null;
  const n = state.corners.length;
  const selected = state.selected;
  return (
    <>
      <View style={styles.bar}>
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {pluralize(n, 'corner')}
          {state.closed && !problem
            ? `, ${pluralize(Math.round(ringAcres(state.corners)), 'acre')}`
            : ''}
        </Text>
        <View style={styles.tools}>
          {state.closed ? null : (
            <Tool
              icon={Plus}
              label={DRAW_TOOLS.add}
              disabled={!atCross}
              onPress={() => atCross && dispatch({ type: 'add', at: lonLat(atCross) })}
            />
          )}
          <Tool
            icon={Crosshair}
            label={editCopy.moveToCross}
            disabled={selected === null || !atCross}
            onPress={() =>
              selected !== null &&
              atCross &&
              dispatch({ type: 'move', index: selected, to: lonLat(atCross), record: true })
            }
          />
          <Tool
            icon={Undo2}
            label={DRAW_TOOLS.undo}
            disabled={!state.history.length}
            onPress={() => dispatch({ type: 'undo' })}
          />
          <Tool
            icon={Trash2}
            label={DRAW_TOOLS.remove}
            disabled={selected === null}
            onPress={() => selected !== null && dispatch({ type: 'remove', index: selected })}
          />
          {state.closed ? null : (
            <Tool
              icon={Pentagon}
              label={DRAW_TOOLS.close}
              disabled={!canClose(state)}
              onPress={() => dispatch({ type: 'close' })}
            />
          )}
        </View>
      </View>
      <Text style={styles.how}>
        {state.closed ? editCopy.lineHow.closed : editCopy.lineHow.open}
      </Text>
      {still && still !== props.error ? <Text style={styles.problem}>{still}</Text> : null}
      <ErrorText error={props.error} />
    </>
  );
}

/** Placing a stand: Put at the cross, how, its name and type, and what to fix. */
function StandPanel(props: {
  draft: StandDraft;
  onChange: (draft: StandDraft) => void;
  onPutAtCross: () => void;
  canPutAtCross: boolean;
  nameError: string | null;
  error: string | null;
}) {
  const styles = useStyles();
  const { draft } = props;
  const placed = isPlaced(draft);
  return (
    <>
      <View style={styles.bar}>
        <Text style={styles.how}>
          {placed ? editCopy.standHow.placed : editCopy.standHow.unplaced}
        </Text>
        <Tool
          icon={Crosshair}
          label={PUT_AT_CROSS}
          disabled={!props.canPutAtCross}
          onPress={props.onPutAtCross}
        />
      </View>
      <Field
        label={editCopy.standName}
        value={draft.name}
        maxLength={60}
        onChangeText={(name) => props.onChange({ ...draft, name })}
        {...(props.nameError ? { error: props.nameError } : {})}
      />
      <Text style={styles.label}>{editCopy.standType}</Text>
      <OptionButtons
        options={TYPE_OPTIONS}
        selected={STAND_TYPE_LABELS[draft.type]}
        onPress={(label) => props.onChange({ ...draft, type: typeOf(label) })}
      />
      <ErrorText error={props.error} />
    </>
  );
}

/** A draw tool: a 48 px icon button with its name spoken (as the web's draw bar). */
function Tool(props: {
  icon: typeof Plus;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      iconOnly
      icon={props.icon}
      label={props.label}
      onPress={props.onPress}
      {...(props.disabled ? { disabled: true } : {})}
    />
  );
}

function ErrorText({ error }: { error: string | null }) {
  const styles = useStyles();
  if (!error) return null;
  return (
    <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {error}
    </Text>
  );
}

/** A word button in the pill, one tap target tall; Done is the one main action (orange). */
function PillButton(props: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.pillButton,
        props.primary && styles.pillPrimary,
        pressed && (props.primary ? styles.pillPrimaryPressed : styles.pillPressed),
      ]}
    >
      <Text style={[styles.pillLabel, props.primary && styles.pillPrimaryLabel]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.plate, overflow: 'hidden' },
  refused: { padding: spacing.lg, gap: spacing.md },
  map: { flex: 1 },
  body: { ...textStyles.body, color: theme.colors.text },
  // The one top pill, as on the map: a plate floating over the imagery.
  pill: {
    position: 'absolute',
    minHeight: mapChrome.pill.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.plate,
  },
  pillTitle: { ...textStyles.label, color: theme.colors.text, flex: 1 },
  pillButton: {
    minHeight: sizes.minTapTarget,
    minWidth: sizes.minTapTarget,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
  },
  pillPressed: { backgroundColor: theme.colors.raised },
  pillPrimary: { backgroundColor: theme.colors.accent },
  pillPrimaryPressed: { backgroundColor: theme.colors.accentBorder },
  pillLabel: { ...textStyles.button, color: theme.colors.text },
  pillPrimaryLabel: { color: theme.colors.onAccent },
  // The plate at the bottom: the draw bar, how, and the fields.
  // Over the whole map, so the plate's cap is a share of it (it scrolls past that).
  panelWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
  },
  panel: {
    maxHeight: PANEL_MAX,
    borderTopLeftRadius: radii.sheetTop,
    borderTopRightRadius: radii.sheetTop,
    borderTopWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.plate,
  },
  panelBody: { padding: spacing.md, gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  count: { ...textStyles.readoutInline, color: theme.colors.textSecondary, flexGrow: 1 },
  how: { ...textStyles.body, color: theme.colors.text, flexShrink: 1, flexGrow: 1 },
  label: { ...textStyles.label, color: theme.colors.text },
  problem: { ...textStyles.label, color: theme.colors.text },
  error: { ...textStyles.label, color: theme.colors.danger },
}));
