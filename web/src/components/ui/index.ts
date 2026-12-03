// The admin's component library (the 2026-11-26 brief, section 6, in git history of docs/UI_REDESIGN.md). Styles: ./styles, shipped
// in the global stylesheet file. Every state is on the dev-only kit page (src/kit).
export { Avatar } from './Avatar';
export { Badge, STATUSES, StatusPill, type Status } from './Badge';
export { Banner, type BannerTone } from './Banner';
export {
  BUTTON_VARIANTS,
  Button,
  ButtonLink,
  type ButtonProps,
  type ButtonVariant,
} from './Button';
export { Card, StatGrid, StatTile } from './Card';
export { Checkbox, RadioGroup, Segmented, Switch, type ChoiceOption } from './Choice';
export { CopyButton } from './CopyButton';
export { DataTable, type TableColumn } from './DataTable';
export { Dialog } from './Dialog';
export { EmptyState } from './EmptyState';
export { Field, Input, Select, Textarea, type SelectOption } from './Field';
export { PageHeader } from './PageHeader';
export { Popover, type PopoverPlacement } from './Popover';
export {
  LoadingRegion,
  Skeleton,
  SKELETON_DELAY_MS,
  SkeletonRows,
  SkeletonStats,
  SkeletonTable,
  SkeletonText,
} from './Skeleton';
export { Tabs, type TabItem } from './Tabs';
export { THEME_OPTIONS, ThemeToggle, useThemePreference } from './ThemeToggle';
export { ToastProvider, useToast, type ToastMessage, type ToastTone } from './Toast';
export { Tooltip } from './Tooltip';
