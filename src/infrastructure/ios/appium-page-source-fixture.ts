import { readFileSync } from 'node:fs';

const load = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');

export const homePageSource = (): string => load('appium-page-source.home.xml');
export const textFieldPageSource = (): string => load('appium-page-source.text-field.xml');
