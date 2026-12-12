import { APP_NAME } from '@huntclub/shared/app';
import { Camera } from 'expo-camera';

import { askPermission, type PermissionCopy } from './askPermission';
import { PERMISSION_REASONS } from './reasons';

/** Camera is used only to scan Party and Club QR codes (same words as the iOS prompt). */
export const CAMERA_PERMISSION_COPY: PermissionCopy = {
  askTitle: 'Scan a QR code?',
  askBody: PERMISSION_REASONS.camera,
  deniedTitle: 'Camera is off',
  deniedBody: `To scan a code, allow the camera for ${APP_NAME} in your phone’s Settings.`,
};

export function ensureCameraPermission(): Promise<boolean> {
  return askPermission({
    copy: CAMERA_PERMISSION_COPY,
    isGranted: async () => (await Camera.getCameraPermissionsAsync()).granted,
    request: async () => (await Camera.requestCameraPermissionsAsync()).granted,
  });
}
