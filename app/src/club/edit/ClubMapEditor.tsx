import {
  EDIT_PADDING,
  isShortWindow,
  mapChrome,
  openMapInsets,
  sheetLayout,
  type MapInsets,
  type SheetDetent,
  type SheetLayout,
} from '@huntclub/design';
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
  STAND_PLACE_STEP,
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
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Pressable,
  Text,
  useWindowDimensions,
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
import { DetentSheet } from '../../map/components/DetentSheet';
import { MAP_CHROME_OFF } from '../../map/components/MapLayers';
import { useReduceMotion } from '../../hooks/useReduceMotion';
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

/** The editor's pill's bottom, from the map's top. */
const PILL_BOTTOM = mapChrome.inset + mapChrome.pill.height;

const TYPE_OPTIONS = STAND_TYPES.map((type) => STAND_TYPE_LABELS[type]);
const typeOf = (label: string) =>
  STAND_TYPES.find((type) => STAND_TYPE_LABELS[type] === label) as StandType;

const lonLat = (p: LatLon): [number, number] => [p.lon, p.lat];

/** Where the editor opens: on the property, else its stands, else its map pack, else the US. */
function openingView(
  plan: ClubPlan,
  packBounds: [number, number, number, number] | undefined,
  padding: { top: number; bottom: number; left: number; right: number },
) {
  const bounds = plan.boundary
    ? polygonBounds(plan.boundary)
    : (boundsAround(plan.stands.map((s) => ({ lat: s.lat, lon: s.lon }))) ?? packBounds);
  return bounds ? { bounds, padding } : CONTINENTAL_US_VIEW;
}

/**
 * The club map editor (club admins only; docs/DESIGN.md "Map chrome" 7: editing is its own
 * mode). The map runs edge to edge with the property line and the stands; the pill names what
 * is being changed with Done and Cancel, and the map's own sheet (DetentSheet, laid out by the
 * shared `sheetLayout`: along the bottom, or on a short window the side sheet) holds the draw bar
 * at its peek and the fields above it. Every editor opens at the peek, so the cross keeps the
 * map. The property line: tap the map (or move it and use Add corner) to add corners, drag a
 * corner or use Move corner to the cross to move it, Remove corner, Undo, and a tap on the first
 * corner closes the shape. A stand: Add stand, then tap the map or Put at the cross; drag it to
 * move it; its name and type are a Show more away, and Done raises them if one is missing. The
 * rules, words and tools are the web admin's (@huntclub/shared). Done saves on the phone at once
 * and sends when there is signal (edits.ts), so it all works offline, the same on iOS and Android.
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
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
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
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const [detent, setDetent] = useState<SheetDetent>('peek');

  const reloadPlan = useCallback(() => loadPlan(clubId).then(setPlan), [clubId, loadPlan]);
  useEffect(() => {
    if (canEdit) void reloadPlan();
  }, [canEdit, reloadPlan]);

  const basemap = DEFAULT_BASEMAP;
  const onLight = baseOf(basemap) === 'topo';
  const clubPack = clubPacks.find((pack) => pack.clubId === clubId);
  const mapStyle = useMemo(() => basemapStyle(basemap, clubPack), [basemap, clubPack]);
  const frame: MapFrame | null = view ? { view, size } : null;
  // The map below the status bar, and the sheet on it (sheetLayout, as the Map tab lays it out).
  const short = isShortWindow(window.width, window.height);
  const mapTop = insets.top;
  const sheetMap = {
    width: Math.max(0, size.width - insets.left - insets.right),
    height: Math.max(0, size.height - mapTop - insets.bottom),
  };
  const sheet = sheetLayout(sheetMap, detent, 'app', short);
  // The open map (openMapInsets, the web's rule): under the pill (the map's width here), clear
  // of the sheet, in the safe area; the editor fits the property into it, the cross at its middle.
  const open = (pad: number) =>
    openMapInsets(sheet, { top: PILL_BOTTOM, pad, pillWidth: Infinity });
  const onScreen = (o: MapInsets) => ({
    top: mapTop + o.top,
    right: insets.right + o.right,
    bottom: insets.bottom + o.bottom,
    left: insets.left + o.left,
  });
  const cross = openMapCross(sheetMap, sheet, { top: mapTop, left: insets.left });
  const atCross = frame ? groundPoint(cross, frame.view, frame.size) : null;

  if (!canEdit) {
    return (
      <View style={[styles.root, styles.refused, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.body}>{editCopy.adminsOnly}</Text>
        <Button label={editCopy.close} onPress={onClose} />
      </View>
    );
  }

  /** Every editor opens with the sheet at its peek: placing comes first, the cross keeps the map. */
  const begin = (next: Edit | null) => {
    setEdit(next);
    setError(null);
    setNameError(null);
    if (next) setMessage(null);
    setDetent('peek');
  };
  /** Brings the fields and what to fix into view. */
  const reveal = () => setDetent((d) => (d === 'peek' ? 'half' : d));
  const fail = (message: string | null) => {
    setError(message);
    if (message) reveal();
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
      begin(null);
      setMessage(editCopy.saved(noun, outcome));
      await reloadPlan();
    } catch (e) {
      fail(saveError(e, noun));
    } finally {
      setBusy(false);
    }
  };
  const done = () => {
    if (!edit) return;
    if (edit.kind === 'line') {
      const subject = DRAW_SUBJECTS.line;
      const problem = drawProblem(edit.draw, subject.rule);
      if (problem) return fail(drawStillNeeded(subject, problem));
      return void finish(subject.noun, () => saveLine(clubId, drawnPolygon(edit.draw)));
    }
    // The shared stand schema first: a stand it refuses is never saved.
    const checked = checkStand(edit.draft);
    const unnamed = checked === STAND_PROBLEMS.name;
    setNameError(unnamed ? checked : null);
    if (typeof checked === 'string') {
      fail(unnamed ? null : checked);
      return reveal();
    }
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
  const panel: Panel = !edit
    ? restPanel({
        hasLine: !!plan?.boundary,
        hasStands: !!plan?.stands.length,
        message,
        onLine: () => begin({ kind: 'line', draw: startDrawing(plan?.boundary ?? undefined) }),
        onAddStand: () => begin({ kind: 'stand', draft: newStand() }),
      })
    : edit.kind === 'line'
      ? linePanel({ state: edit.draw, dispatch, atCross, error })
      : standPanel({
          draft: edit.draft,
          onChange: (draft) => setEdit({ kind: 'stand', draft }),
          onPutAtCross: () => atCross && placeStand(atCross),
          canPutAtCross: atCross !== null,
          onNameFocus: () => setDetent('full'),
          nameError,
          error,
        });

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
          <Camera
            initialViewState={openingView(plan, clubPack?.bounds, onScreen(open(EDIT_PADDING)))}
          />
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

      {edit ? <Cross at={cross} /> : null}

      <View
        testID="edit-pill"
        style={[
          styles.pill,
          {
            top: mapTop + mapChrome.inset,
            // Beside a side sheet that reaches it, as the Map tab's pill (sheetLayout).
            left: insets.left + sheet.pillShift + mapChrome.inset,
            right: insets.right + mapChrome.inset,
          },
        ]}
        accessibilityRole="toolbar"
        accessibilityLabel={title}
      >
        <Text style={styles.pillTitle}>{title}</Text>
        {edit ? (
          <>
            <PillButton label={EDIT_PILL.cancel} onPress={() => begin(null)} disabled={busy} />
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

      <DetentSheet
        testID="edit-sheet"
        mapTop={mapTop}
        mapHeight={sheetMap.height}
        mapLeft={insets.left}
        mapWidth={sheetMap.width}
        title={title}
        detent={detent}
        onDetent={setDetent}
        reduceMotion={reduceMotion}
        status={<Text style={styles.status}>{panel.status}</Text>}
        statusSpoken={panel.status}
        actions={<View style={styles.tools}>{panel.actions}</View>}
      >
        {panel.body}
      </DetentSheet>
    </View>
  );
}

/**
 * The middle of the open map (docs/DESIGN.md "Map chrome" 7), in points on the screen: below the
 * pill and clear of the sheet as `sheetLayout` puts it (above a bottom sheet; beside a taller
 * side sheet, or above its peek). Add corner, Move corner to the cross and Put at the cross put
 * things here.
 */
export function openMapCross(
  map: { width: number; height: number },
  sheet: SheetLayout,
  at: { top: number; left: number },
): { x: number; y: number } {
  const open = openMapInsets(sheet, { top: PILL_BOTTOM, pad: 0, pillWidth: Infinity });
  return {
    x: at.left + (open.left + map.width - open.right) / 2,
    y: at.top + (open.top + map.height - open.bottom) / 2,
  };
}

/** What a mode puts in the sheet: its one line, the draw bar (the peek) and its fields. */
type Panel = { status: string; actions: ReactNode; body: ReactNode };

/** At rest: draw or edit the property line, add a stand, and what the last save did. */
function restPanel(props: {
  hasLine: boolean;
  hasStands: boolean;
  message: string | null;
  onLine: () => void;
  onAddStand: () => void;
}): Panel {
  return {
    status: props.message ?? (props.hasStands ? editCopy.restHow : editCopy.title),
    actions: (
      <>
        <Tool
          icon={Pentagon}
          label={props.hasLine ? editCopy.editLine : editCopy.drawLine}
          onPress={props.onLine}
          words
        />
        <Tool icon={Plus} label={editCopy.addStand} onPress={props.onAddStand} words />
      </>
    ),
    body: props.message ? (
      <Banner tone="success" live>
        {props.message}
      </Banner>
    ) : null,
  };
}

/** Drawing the property line: the count, the tools (the web's draw bar), how, and what to fix. */
function linePanel(props: {
  state: DrawState;
  dispatch: (action: DrawAction) => void;
  atCross: LatLon | null;
  error: string | null;
}): Panel {
  const { state, dispatch, atCross } = props;
  const subject = DRAW_SUBJECTS.line;
  const problem = drawProblem(state, subject.rule);
  const still = state.closed && problem ? drawStillNeeded(subject, problem) : null;
  const selected = state.selected;
  const acres =
    state.closed && !problem ? `, ${pluralize(Math.round(ringAcres(state.corners)), 'acre')}` : '';
  return {
    status: `${pluralize(state.corners.length, 'corner')}${acres}`,
    actions: (
      <>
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
      </>
    ),
    body: (
      <>
        <HowText>{state.closed ? editCopy.lineHow.closed : editCopy.lineHow.open}</HowText>
        {still && still !== props.error ? <ProblemText text={still} /> : null}
        <ErrorText error={props.error} />
      </>
    ),
  };
}

/** Placing a stand: the next step and Put at the cross at the peek; its name and type above. */
function standPanel(props: {
  draft: StandDraft;
  onChange: (draft: StandDraft) => void;
  onPutAtCross: () => void;
  canPutAtCross: boolean;
  onNameFocus: () => void;
  nameError: string | null;
  error: string | null;
}): Panel {
  const { draft } = props;
  const placed = isPlaced(draft);
  return {
    status: placed ? STAND_PLACE_STEP.placed : STAND_PLACE_STEP.unplaced,
    actions: (
      <Tool
        icon={Crosshair}
        label={PUT_AT_CROSS}
        disabled={!props.canPutAtCross}
        onPress={props.onPutAtCross}
      />
    ),
    body: (
      <>
        <HowText>{placed ? editCopy.standHow.placed : editCopy.standHow.unplaced}</HowText>
        <Field
          label={editCopy.standName}
          value={draft.name}
          maxLength={60}
          onFocus={props.onNameFocus}
          onChangeText={(name) => props.onChange({ ...draft, name })}
          {...(props.nameError ? { error: props.nameError } : {})}
        />
        <LabelText text={editCopy.standType} />
        <OptionButtons
          options={TYPE_OPTIONS}
          selected={STAND_TYPE_LABELS[draft.type]}
          onPress={(label) => props.onChange({ ...draft, type: typeOf(label) })}
        />
        <ErrorText error={props.error} />
      </>
    ),
  };
}

function HowText({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.how}>{children}</Text>;
}

function ProblemText({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.problem}>{text}</Text>;
}

function LabelText({ text }: { text: string }) {
  const styles = useStyles();
  return <Text style={styles.label}>{text}</Text>;
}

/** A draw tool: a 48 px icon button with its name spoken (as the web's draw bar), or with words. */
function Tool(props: {
  icon: typeof Plus;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Its name beside the icon (the resting sheet's two actions), not only spoken. */
  words?: boolean;
}) {
  return (
    <Button
      iconOnly={!props.words}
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
  // The sheet's peek: its one line, and the draw bar (wrapping on a narrow side sheet).
  status: { ...textStyles.readoutInline, color: theme.colors.text },
  tools: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  how: { ...textStyles.body, color: theme.colors.text, flexShrink: 1, flexGrow: 1 },
  label: { ...textStyles.label, color: theme.colors.text },
  problem: { ...textStyles.label, color: theme.colors.text },
  error: { ...textStyles.label, color: theme.colors.danger },
}));
