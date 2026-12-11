import { decideAndroidBack, EXIT_CONFIRM_WINDOW_MS } from './android-back-policy';

const base = { canGoBack: false, atExitPoint: true, lastExitPressAt: 0, now: 10_000 };

describe('decideAndroidBack', () => {
  it('goes back whenever there is a screen to return to', () => {
    expect(decideAndroidBack({ ...base, canGoBack: true })).toBe('go-back');
    expect(decideAndroidBack({ ...base, canGoBack: true, atExitPoint: false })).toBe('go-back');
  });

  it('opens Home instead of closing from a screen with nothing behind it', () => {
    expect(decideAndroidBack({ ...base, atExitPoint: false })).toBe('go-home');
  });

  it('asks for a second press on Home or sign-in', () => {
    expect(decideAndroidBack(base)).toBe('confirm-exit');
  });

  it('closes only on a second press inside the window', () => {
    const firstPress = base.now;
    expect(decideAndroidBack({ ...base, lastExitPressAt: firstPress, now: firstPress + 800 })).toBe(
      'exit',
    );
    expect(
      decideAndroidBack({
        ...base,
        lastExitPressAt: firstPress,
        now: firstPress + EXIT_CONFIRM_WINDOW_MS + 1,
      }),
    ).toBe('confirm-exit');
  });
});
