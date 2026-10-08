import { describe, expect, it } from 'vitest';
import { DomainError } from '../../domain/shared/errors.js';
import { readAppiumSettings } from './appium-settings.js';

const FULL = {
  APPIUM_URL: 'http://127.0.0.1:4723',
  APPIUM_XCODE_ORG_ID: 'ABCDE12345',
  APPIUM_WDA_BUNDLE_ID: 'com.example.WebDriverAgentRunner',
};

describe('readAppiumSettings', () => {
  it('reads the three variables', () => {
    expect(readAppiumSettings(FULL)).toEqual({
      url: 'http://127.0.0.1:4723',
      teamId: 'ABCDE12345',
      wdaBundleId: 'com.example.WebDriverAgentRunner',
    });
  });

  it.each(Object.keys(FULL))('names %s when it is unset', (variable) => {
    const env: Record<string, string | undefined> = { ...FULL, [variable]: undefined };
    try {
      readAppiumSettings(env);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      const failure = error as DomainError;
      expect(failure.code).toBe('APPIUM_UNAVAILABLE');
      expect(failure.message).toContain(variable);
      expect(failure.hint).toContain('docs/physical-iphone-setup.md');
    }
  });

  it('treats an empty value as unset', () => {
    expect(() => readAppiumSettings({ ...FULL, APPIUM_URL: ' ' })).toThrow(/APPIUM_URL/);
  });
});
