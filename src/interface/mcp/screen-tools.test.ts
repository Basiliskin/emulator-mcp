import { describe, expect, it } from 'vitest';
import { screenTools } from './screen-tools.js';

describe('screen_screenshot description', () => {
  const [definition] = screenTools({ takeScreenshot: { execute: () => Promise.reject(new Error('unused')) } });

  it('tells an agent how to use it on a Physical iPhone', () => {
    const text = definition?.description ?? '';
    expect(text).toContain('iPhone');
    expect(text).toContain('Appium');
    for (const variable of ['APPIUM_URL', 'APPIUM_XCODE_ORG_ID', 'APPIUM_WDA_BUNDLE_ID']) {
      expect(text).toContain(variable);
    }
    expect(text).toContain('larger than the point coordinates');
  });
});
