import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import { forwardRef, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { makeUiStyles, spacing as space, uiText, useUiTheme, type UiTheme } from '../theme';
import { hitSlop } from './hit';

/** A text field's handle (focus, blur, clear). */
export type InputRef = ComponentRef<typeof TextInput>;

export type InputProps = Omit<TextInputProps, 'placeholderTextColor' | 'keyboardAppearance'> & {
  /** A destructive edge (the error text beside it says what is wrong). */
  invalid?: boolean;
  /** Drawn inside the box after the text, for example the chat's "0 of 200" counter. */
  trailing?: ReactNode;
};

/**
 * Input, ported from packages/ui (redesign spec 3): 44 tall on touch, radius md, the `--input`
 * edge on the page fill, 16 px text (iOS zooms into anything smaller), and the 2 px `--ring`
 * 2 px outside the box while focused. Its hit area is 48: a press on the 2 px around it focuses
 * it (the web's FieldHit). `multiline` is the Textarea.
 */
export const Input = forwardRef<InputRef, InputProps>(function Input(
  { invalid, trailing, style, onFocus, onBlur, editable, multiline, ...props },
  ref,
) {
  const styles = useStyles();
  const ui = useUiTheme();
  const own = useRef<InputRef | null>(null);
  const ring = useFocusRing(onFocus, onBlur);
  const disabled = editable === false;
  const box = [
    styles.box,
    multiline && styles.multiline,
    invalid && styles.invalid,
    ring.focused && styles.focused,
    disabled && styles.disabled,
  ];
  const input = (
    <TextInput
      ref={(node) => {
        own.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
      {...themedInput(ui)}
      editable={editable}
      multiline={multiline}
      textAlignVertical={multiline ? 'top' : 'center'}
      style={[styles.text, disabled && styles.disabledText, trailing ? styles.inRow : [box, style]]}
      {...ring.handlers}
      {...props}
    />
  );
  return (
    <Pressable
      accessible={false}
      importantForAccessibility="no"
      hitSlop={hitSlop(ui.control.field)}
      onPress={() => own.current?.focus()}
    >
      {trailing ? (
        <View style={[box, styles.row, style]}>
          {input}
          {trailing}
        </View>
      ) : (
        input
      )}
    </Pressable>
  );
});

/** The field's colours from the nearest theme: placeholder, keyboard, caret and selection. */
function themedInput(ui: UiTheme) {
  return {
    placeholderTextColor: ui.colors.placeholder,
    // iOS draws its keyboard in the theme the field is drawn in (`ui` is the nearest
    // ThemeOverride's): dark over a Night Scout or Red light map (MapSurfaces) even in a
    // daylight app. Android has no such setting: its keyboard is the keyboard app's own theme.
    keyboardAppearance: ui.colorScheme,
    // The caret and selection in the theme's accent, never the system's blue (iOS) or teal
    // (Android): Red light's reds in a search over a Red light map (UI Director, 2026-12-11).
    selectionColor: ui.colors.primary,
    cursorColor: ui.colors.primary,
  };
}

/** Whether the field has focus (its ring shows), passing focus and blur on to the caller's. */
function useFocusRing(onFocus: TextInputProps['onFocus'], onBlur: TextInputProps['onBlur']) {
  const [focused, setFocused] = useState(false);
  const handlers: Pick<TextInputProps, 'onFocus' | 'onBlur'> = {
    onFocus: (e) => {
      setFocused(true);
      onFocus?.(e);
    },
    onBlur: (e) => {
      setFocused(false);
      onBlur?.(e);
    },
  };
  return { focused, handlers };
}

/** Textarea: a multi-line Input, at least 64 tall (its own box is past the 48 hit area). */
export const Textarea = forwardRef<InputRef, Omit<InputProps, 'multiline'>>(
  function Textarea(props, ref) {
    return <Input ref={ref} multiline {...props} />;
  },
);

const useStyles = makeUiStyles((ui) => ({
  text: { ...uiText('field'), color: ui.colors.foreground },
  box: {
    minHeight: ui.control.field,
    borderRadius: ui.radius.md,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.input,
    backgroundColor: ui.colors.background,
    boxShadow: ui.effects['ui-shadow-xs'],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
  },
  multiline: { minHeight: space[16], paddingVertical: space[2] },
  focused: {
    outlineWidth: UI_RING.width,
    outlineOffset: UI_RING.offset,
    outlineColor: ui.colors.ring,
    outlineStyle: 'solid',
  },
  invalid: { borderColor: ui.colors.destructive },
  disabled: { backgroundColor: ui.colors.muted, borderColor: ui.colors.border },
  disabledText: { color: ui.colors['muted-foreground'] },
  // With something at the end of the box: the box is a row and the text field fills it.
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  inRow: { flex: 1, paddingVertical: 0 },
}));
