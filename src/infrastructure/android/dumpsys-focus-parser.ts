import type { ForegroundApp } from '../../domain/screen/foreground-app-reader.js';

// Only a window named <package>/<activity> counts; NotificationShade, null and unseen shapes give null
// [dumpsys-window.normal-app, dumpsys-window.settings, dumpsys-window.lock-screen, dumpsys-window.no-focus]
const FOCUS_LINE = /^\s*mCurrentFocus=Window\{\S+ u\d+ ([^\s/]+)\/(\S+)\}\s*$/m;

export function parseDumpsysFocus(text: string): ForegroundApp {
  const match = FOCUS_LINE.exec(text);
  if (match === null) return null;
  const [, pkg, activity] = match;
  if (pkg === undefined || activity === undefined) return null;
  return { package: pkg, activity };
}
