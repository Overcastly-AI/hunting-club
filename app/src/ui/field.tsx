import { forwardRef, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useAnnounce } from '../components/announce';
import { makeUiStyles, spacing as space, uiText } from '../theme';
import { Input, type InputProps, type InputRef } from './input';
import { Label } from './label';

/**
 * Field, ported from packages/ui (shadcn Field): label, control, description and error,
 * stacked 8 apart (or side by side, `horizontal`, in a 48 row).
 */
export function Field({
  children,
  orientation = 'vertical',
}: {
  children: ReactNode;
  orientation?: 'vertical' | 'horizontal';
}) {
  const styles = useStyles();
  return <View style={orientation === 'vertical' ? styles.field : styles.row}>{children}</View>;
}

export const FieldLabel = Label;

/** Help under the control (13 px, muted). */
export function FieldDescription({ children }: { children: ReactNode }) {
  return <Text style={useStyles().description}>{children}</Text>;
}

/** What is wrong and how to fix it (13 px, destructive), announced when it appears. */
export function FieldError({ children }: { children?: string }) {
  const styles = useStyles();
  useAnnounce(children || undefined);
  if (!children) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={styles.error}>
      {children}
    </Text>
  );
}

export type TextFieldProps = Omit<InputProps, 'accessibilityLabel' | 'invalid'> & {
  /** Always the spoken name; drawn above the field unless `hideLabel` (the chat composer). */
  label: string;
  /** FieldDescription under the field, for example "Optional". */
  description?: string;
  /** FieldError in place of the description; turns the edge destructive and is announced. */
  error?: string;
  /** Keeps the label for screen readers but does not draw it (the placeholder says it). */
  hideLabel?: boolean;
};

/**
 * The usual composition: Field with a FieldLabel, an Input (or Textarea with `multiline`)
 * that speaks the label, and a FieldDescription or FieldError, which it also reads as its hint.
 */
export const TextField = forwardRef<InputRef, TextFieldProps>(function TextField(
  { label, description, error, hideLabel, ...input },
  ref,
) {
  const described = [description, error].filter(Boolean).join('. ');
  return (
    <Field>
      {hideLabel ? null : <FieldLabel disabled={input.editable === false}>{label}</FieldLabel>}
      <Input
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={described || undefined}
        invalid={!!error}
        {...input}
      />
      {error ? (
        <FieldError>{error}</FieldError>
      ) : description ? (
        <FieldDescription>{description}</FieldDescription>
      ) : null}
    </Field>
  );
});

const useStyles = makeUiStyles((ui) => ({
  field: { gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: ui.control.hit },
  description: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  error: { ...uiText('small'), color: ui.colors.destructive },
}));
