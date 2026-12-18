import { PERMISSION_BUTTONS } from '../permissions/askPermission';
import { dialogs, type DialogButton } from '../ui/dialogs';

/**
 * Answers every dialog (confirm, inform: ui/dialogs.ts) by pressing the button with the given
 * text (for permission explain / Settings dialogs). Returns the spy so tests can check which
 * dialogs were shown: each call is (title, body, buttons).
 */
export function answerAlerts(buttonText: string | ((title: string) => string)) {
  return jest
    .spyOn(dialogs, 'show')
    .mockImplementation((title, _body, buttons: readonly DialogButton[]) => {
      const text = typeof buttonText === 'string' ? buttonText : buttonText(title);
      buttons.find((b) => b.text === text)?.onPress?.();
    });
}

/**
 * Answers permission dialogs like a hunter who says yes to the explanation
 * and "Not now" to the offer to open Settings after a refusal.
 */
export function answerPermissionAlerts() {
  return jest
    .spyOn(dialogs, 'show')
    .mockImplementation((_title, _body, buttons: readonly DialogButton[]) => {
      const pick =
        buttons.find((b) => b.text === PERMISSION_BUTTONS.continue) ??
        buttons.find((b) => b.text === PERMISSION_BUTTONS.notNow);
      pick?.onPress?.();
    });
}

/** Records every dialog shown without answering it (each call is (title, body, buttons)). */
export function watchDialogs() {
  return jest.spyOn(dialogs, 'show').mockImplementation(() => undefined);
}
