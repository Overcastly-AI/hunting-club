import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import { uiControl, uiTextScale, kebab } from '@huntclub/design';

/**
 * tailwind-merge, told about our theme: `text-<style>` is a font size (not a colour), and the
 * control sizes are spacing, so `cn('h-control', 'h-control-sm')` keeps the last.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: { spacing: Object.keys(uiControl).map(kebab) },
    classGroups: { 'font-size': [{ text: Object.keys(uiTextScale).map(kebab) }] },
  },
});

/** shadcn's class helper: clsx, then later Tailwind classes win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
