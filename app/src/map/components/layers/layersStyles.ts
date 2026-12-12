/** The Layers sheet's styles, shared by its pages and rows. */
import { UI_BORDER_WIDTH } from '@huntclub/design';

import { makeUiStyles, spacing, uiText } from '../../../theme';

/** A list of rows under hairlines, as every page of the sheet draws one. */
export const useLayersStyles = makeUiStyles((ui) => ({
  group: {
    ...uiText('label'),
    color: ui.colors['muted-foreground'],
    paddingTop: spacing[2],
    paddingBottom: spacing[1],
  },
  infoText: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  muted: { color: ui.colors['muted-foreground'] },
  rows: { borderBottomWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  layer: {
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  pressed: { backgroundColor: ui.colors.accent },
  layerTexts: { flex: 1 },
  layerLabel: { ...uiText('body'), color: ui.colors.foreground },
  savedDetail: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));

/** An overlay's row (LayerRow). */
export const useLayerRowStyles = makeUiStyles((ui) => ({
  opacity: { alignSelf: 'stretch' },
  // The steps across the row, Legend under them at its start: never beside, never wrapping a step.
  expanded: {
    alignItems: 'stretch',
    gap: spacing[2],
    marginBottom: spacing[2],
  },
  opacityBox: { alignSelf: 'stretch' },
  legend: { alignSelf: 'flex-start' },
  layerBlock: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  layerLine: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  layerMain: {
    flex: 1,
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  layerSwitch: {
    minHeight: ui.control.hit,
    minWidth: ui.control.hit,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  // The badge, then the source line, wrapping under it when the text is large.
  secondLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing[2],
  },
  sourceLine: { flexShrink: 1 },
}));

/** The picker page's basemaps and Recent chips, the Info page and the Map data line. */
export const usePickerStyles = makeUiStyles((ui) => ({
  basemaps: { gap: spacing[2] },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  chip: {
    minHeight: ui.control.hit,
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    borderRadius: ui.radius.full,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  chipOn: { borderColor: ui.colors.foreground, backgroundColor: ui.colors.accent },
  chipLabel: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  chipLabelOn: { color: ui.colors.foreground },
  info: { gap: spacing[4] },
  infoLine: { gap: spacing[1] },
  infoTerm: { ...uiText('label'), color: ui.colors.foreground },
  credit: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  mapData: { alignItems: 'flex-start' },
  mapDataToggle: { alignSelf: 'flex-start' },
}));

/** One thing saved on the phone (SavedRow). */
export const useSavedStyles = makeUiStyles((ui) => ({
  saved: {
    minHeight: ui.control.listRow,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs / 2,
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  savedActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  savedHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm + spacing.xs },
  savedTexts: { flex: 1, gap: spacing.xs },
  savedTitle: { ...uiText('label'), color: ui.colors.foreground },
}));
