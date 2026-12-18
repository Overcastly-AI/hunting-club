import type { ModalProps } from 'react-native';

/**
 * Every Modal's Android window draws under the status and navigation bars, as the app's own
 * window does (edge to edge), so the bars keep the app's themed look rather than the modal
 * window's default (in red light, no white or blue bar). Each modal keeps clear of the bars
 * itself (safe area insets). No effect on iOS, whose modals always draw full screen.
 */
export const EDGE_TO_EDGE_MODAL = {
  statusBarTranslucent: true,
  navigationBarTranslucent: true,
} as const satisfies ModalProps;
