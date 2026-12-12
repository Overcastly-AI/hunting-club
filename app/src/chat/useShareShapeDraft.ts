/** The shape being shared (ShareShapeScreen): the pin or the drawing, its label, and Send. */
import type { SheetDetent } from '@huntclub/design';
import {
  SharedShapeKind,
  sharedShapeMaxPoints,
  sharedShapeProblem,
  type LatLon,
  type SharedShapeData,
} from '@huntclub/mesh';
import { drawReducer, startDrawing, type DrawAction, type DrawState } from '@huntclub/shared';
import { useState, type Dispatch, type SetStateAction } from 'react';
import type { NativeSyntheticEvent } from 'react-native';

import { ChatSendError, sendShape, type ChatRadio } from './ChatRadio';
import { chatStore } from './chatStore';
import { directConversation } from './model';
import { SHAPE_PROBLEMS, shapeCopy } from './shapes';

export const toLatLon = ([lon, lat]: [number, number]): LatLon => ({ lat, lon });

/**
 * What is on the map so far, in the shared-shape colour: the pin, or the drawing's points (an
 * open area is drawn as its line).
 */
function drawnShape(
  kind: SharedShapeKind,
  draw: DrawState,
  pin: LatLon | null,
): { points: LatLon[]; drawn: SharedShapeData | null } {
  if (kind === SharedShapeKind.Pin) {
    const points = pin ? [pin] : [];
    return { points, drawn: pin && { shape: SharedShapeKind.Pin, points } };
  }
  const points = draw.corners.map(toLatLon);
  if (points.length <= 1) return { points, drawn: null };
  const closedArea = kind === SharedShapeKind.Area && draw.closed;
  return {
    points,
    drawn: { shape: closedArea ? SharedShapeKind.Area : SharedShapeKind.Line, points },
  };
}

/** The pin or drawing, the label and what went wrong; placing, drawing and the map's taps. */
export function useShapeDraft(kind: SharedShapeKind) {
  const isPin = kind === SharedShapeKind.Pin;
  const [draw, setDraw] = useState<DrawState>(() =>
    startDrawing(undefined, {
      maxPoints: sharedShapeMaxPoints(kind),
      open: kind === SharedShapeKind.Line,
    }),
  );
  const [pin, setPin] = useState<LatLon | null>(null);
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dispatch = (action: DrawAction) => {
    setError(null);
    setDraw((d) => drawReducer(d, action));
  };
  const placePin = (at: LatLon) => {
    setError(null);
    setPin(at);
  };
  const onMapPress = (event: NativeSyntheticEvent<{ lngLat: [number, number] }>) => {
    const at = toLatLon(event.nativeEvent.lngLat);
    if (isPin) placePin(at);
    else
      dispatch(
        draw.closed ? { type: 'select', index: null } : { type: 'add', at: [at.lon, at.lat] },
      );
  };
  const editLabel = (text: string) => {
    setError(null);
    setLabel(text);
  };
  const shape = drawnShape(kind, draw, pin);
  const state = { isPin, draw, pin, label, error, ...shape };
  return { ...state, setPin, setError, dispatch, placePin, onMapPress, editLabel };
}

export type ShapeDraft = ReturnType<typeof useShapeDraft>;

/**
 * Send: the shape goes in the conversation (queued by the radio like a direct text) and the
 * screen closes; else what to fix, with the sheet up to show it.
 */
export function shapeSender(
  draft: ShapeDraft,
  {
    kind,
    peer,
    radio,
    now,
    onClose,
    setDetent,
  }: {
    kind: SharedShapeKind;
    peer: number;
    radio: ChatRadio | null;
    now: () => number;
    onClose: () => void;
    setDetent: Dispatch<SetStateAction<SheetDetent>>;
  },
) {
  const fail = (message: string) => {
    draft.setError(message);
    setDetent((d) => (d === 'peek' ? 'half' : d));
  };
  return () => {
    if (!radio) return fail(shapeCopy.noRadio);
    if (draft.isPin && !draft.pin) return fail(shapeCopy.pinFirst);
    if (kind === SharedShapeKind.Area && !draft.draw.closed) return fail(shapeCopy.closeFirst);
    const trimmed = draft.label.trim();
    const shape: SharedShapeData = {
      shape: kind,
      points: draft.points,
      ...(trimmed ? { label: trimmed } : {}),
    };
    const problem = sharedShapeProblem(shape);
    if (problem) return fail(SHAPE_PROBLEMS[problem]);
    try {
      sendShape(radio, chatStore, directConversation(peer), shape, now);
      onClose();
    } catch (e) {
      fail(e instanceof ChatSendError ? e.message : 'Your radio didn’t take it. Try again.');
    }
  };
}
