import { UNDO_WINDOW_MS } from '@huntclub/shared';
import { useEffect, useReducer } from 'react';

import { EDITOR_AT_REST, editorReducer } from './editorState';

/** The club map editor's state (editorReducer), with Undo offered for UNDO_WINDOW_MS. */
export function useEditorState() {
  const [state, dispatch] = useReducer(editorReducer, EDITOR_AT_REST);
  const { undo } = state;
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => dispatch({ type: 'undoExpired' }), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [undo]);
  return [state, dispatch] as const;
}

export type EditorDispatch = ReturnType<typeof useEditorState>[1];
