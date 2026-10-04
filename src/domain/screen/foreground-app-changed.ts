import type { ForegroundApp } from './foreground-app-reader.js';

export function foregroundAppChanged(baseline: ForegroundApp, current: ForegroundApp): boolean {
  if (baseline === null || current === null) return baseline !== current;
  return baseline.package !== current.package || baseline.activity !== current.activity;
}
