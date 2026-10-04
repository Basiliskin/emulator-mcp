import { describe, expect, it } from 'vitest';
import { foregroundAppChanged } from './foreground-app-changed.js';

const settings = { package: 'com.android.settings', activity: '.Settings' };

describe('foregroundAppChanged', () => {
  it('treats two nulls as unchanged', () => {
    expect(foregroundAppChanged(null, null)).toBe(false);
  });

  it('treats an equal pair as unchanged', () => {
    expect(foregroundAppChanged(settings, { ...settings })).toBe(false);
  });

  it('counts null to pair and pair to null as changed', () => {
    expect(foregroundAppChanged(null, settings)).toBe(true);
    expect(foregroundAppChanged(settings, null)).toBe(true);
  });

  it('counts a different package or a different activity as changed', () => {
    expect(foregroundAppChanged(settings, { ...settings, package: 'com.other' })).toBe(true);
    expect(foregroundAppChanged(settings, { ...settings, activity: '.Other' })).toBe(true);
  });
});
