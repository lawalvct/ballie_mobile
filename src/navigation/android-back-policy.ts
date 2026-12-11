export const EXIT_CONFIRM_WINDOW_MS = 2_000;

export type AndroidBackDecision =
  /** Return to the previous screen (or to Home from another tab). */
  | 'go-back'
  /** Nothing behind this screen: open Home instead of closing the app. */
  | 'go-home'
  /** First press at an exit point: show "Press back again to exit". */
  | 'confirm-exit'
  /** Second press within the window: close the app. */
  | 'exit';

export type AndroidBackInput = {
  /** Whether navigation has a screen to go back to. */
  canGoBack: boolean;
  /** Home or the sign-in screen: the only places Back may close the app. */
  atExitPoint: boolean;
  /** When Back was last pressed at an exit point (ms), or 0. */
  lastExitPressAt: number;
  now: number;
};

/**
 * What Android Back should do. It never closes Ballie on the first press:
 * screens go back, orphaned screens go Home, and Home/sign-in ask for a
 * second press within EXIT_CONFIRM_WINDOW_MS.
 */
export function decideAndroidBack({
  canGoBack,
  atExitPoint,
  lastExitPressAt,
  now,
}: AndroidBackInput): AndroidBackDecision {
  if (canGoBack) return 'go-back';
  if (!atExitPoint) return 'go-home';
  return lastExitPressAt > 0 && now - lastExitPressAt <= EXIT_CONFIRM_WINDOW_MS
    ? 'exit'
    : 'confirm-exit';
}
