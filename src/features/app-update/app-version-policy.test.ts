import { evaluateAppUpdate, parseAppVersionPolicy, parseBuildNumber } from './app-version-policy';

describe('evaluateAppUpdate', () => {
  const policy = { minimumBuild: 12, latestBuild: 14 };

  it('blocks builds below the minimum', () => {
    expect(evaluateAppUpdate(11, policy)).toBe('required');
  });

  it('reminds builds between the minimum and the latest', () => {
    expect(evaluateAppUpdate(12, policy)).toBe('recommended');
    expect(evaluateAppUpdate(13, policy)).toBe('recommended');
  });

  it('leaves the latest build and newer alone', () => {
    expect(evaluateAppUpdate(14, policy)).toBe('current');
    expect(evaluateAppUpdate(20, policy)).toBe('current');
  });

  it('treats 0 as switched off', () => {
    expect(evaluateAppUpdate(1, { minimumBuild: 0, latestBuild: 0 })).toBe('current');
    expect(evaluateAppUpdate(1, { minimumBuild: 0, latestBuild: 5 })).toBe('recommended');
  });

  it('never blocks when the build or the policy is unknown', () => {
    expect(evaluateAppUpdate(null, policy)).toBe('current');
    expect(evaluateAppUpdate(5, null)).toBe('current');
  });
});

describe('parseBuildNumber', () => {
  it('reads version codes', () => {
    expect(parseBuildNumber('12')).toBe(12);
    expect(parseBuildNumber(13)).toBe(13);
  });

  it('rejects missing or invalid values', () => {
    expect(parseBuildNumber(null)).toBeNull();
    expect(parseBuildNumber('')).toBeNull();
    expect(parseBuildNumber('abc')).toBeNull();
    expect(parseBuildNumber('0')).toBeNull();
  });
});

describe('parseAppVersionPolicy', () => {
  it('reads the server response', () => {
    expect(
      parseAppVersionPolicy({
        minimum_build: 12,
        latest_build: 14,
        store_url: ' https://play.google.com/store/apps/details?id=com.ballietechnology.ballie ',
        update_message: 'New version',
        force_update_message: 'Update now',
      }),
    ).toEqual({
      minimumBuild: 12,
      latestBuild: 14,
      storeUrl: 'https://play.google.com/store/apps/details?id=com.ballietechnology.ballie',
      updateMessage: 'New version',
      forceUpdateMessage: 'Update now',
    });
  });

  it('rejects responses it cannot use', () => {
    expect(parseAppVersionPolicy(null)).toBeNull();
    expect(parseAppVersionPolicy({ minimum_build: 'x' })).toBeNull();
  });
});
