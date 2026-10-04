import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDumpsysFocus } from './dumpsys-focus-parser.js';

const capture = (kase: string): string =>
  readFileSync(new URL(`./__fixtures__/dumpsys-window.${kase}.stdout.txt`, import.meta.url), 'utf8');

describe('parseDumpsysFocus', () => {
  it('reads the test apk package and activity', () => {
    expect(parseDumpsysFocus(capture('normal-app'))).toEqual({
      package: 'com.example.testapp',
      activity: 'com.example.testapp.MainActivity',
    });
  });

  it('reads the Settings package and activity', () => {
    expect(parseDumpsysFocus(capture('settings'))).toEqual({
      package: 'com.android.settings',
      activity: 'com.android.settings.homepage.SettingsHomepageActivity',
    });
  });

  it.each(['lock-screen', 'dialog', 'no-focus', 'mid-boot-partial', 'mid-boot-no-service'])(
    'gives null for the %s capture',
    (kase) => {
      expect(parseDumpsysFocus(capture(kase))).toBeNull();
    },
  );

  it.each(['', 'garbage', '  mCurrentFocus=null', '  mCurrentFocus=Window{1 u0 StatusBar}', '  mCurrentFocus=Window{1 u0 pkg/}'])(
    'gives null for %j',
    (text) => {
      expect(parseDumpsysFocus(text)).toBeNull();
    },
  );
});
