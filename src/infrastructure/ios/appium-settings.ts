import { DomainError } from '../../domain/shared/errors.js';

export interface AppiumSettings {
  readonly url: string;
  readonly teamId: string;
  readonly wdaBundleId: string;
}

const VARIABLES = [
  ['url', 'APPIUM_URL'],
  ['teamId', 'APPIUM_XCODE_ORG_ID'],
  ['wdaBundleId', 'APPIUM_WDA_BUNDLE_ID'],
] as const;

export const readAppiumSettings = (env: Readonly<Record<string, string | undefined>>): AppiumSettings => {
  const values = { url: '', teamId: '', wdaBundleId: '' };
  for (const [field, variable] of VARIABLES) {
    const value = env[variable];
    if (value === undefined || value.trim() === '') {
      throw new DomainError(
        'APPIUM_UNAVAILABLE',
        `${variable} is not set`,
        `Set ${variable} before using a physical iPhone; see docs/physical-iphone-setup.md.`,
      );
    }
    values[field] = value.trim();
  }
  return values;
};
