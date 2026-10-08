import { DomainError } from '../../domain/shared/errors.js';

export interface ConnectedPhone {
  readonly udid: string;
  readonly name: string | undefined;
  readonly marketingName: string | undefined;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const objectAt = (parent: Json | undefined, key: string): Json | undefined => {
  const value = parent?.[key];
  return isObject(value) ? value : undefined;
};

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const unreadable = (): DomainError =>
  new DomainError(
    'COMMAND_FAILED',
    'devicectl list devices returned output that is not a device list',
    'Run "xcrun devicectl list devices" in a terminal; update Xcode if it prints an error.',
  );

export function parseDevicectlDevices(json: string): ConnectedPhone[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw unreadable();
  }
  const list = isObject(parsed) ? objectAt(parsed, 'result')?.['devices'] : undefined;
  if (!Array.isArray(list)) throw unreadable();
  return list.flatMap((entry) => {
    const phone = isObject(entry) ? readConnectedPhone(entry) : undefined;
    return phone === undefined ? [] : [phone];
  });
}

function readConnectedPhone(entry: Json): ConnectedPhone | undefined {
  const properties = objectAt(entry, 'properties');
  const hardware = objectAt(properties, 'hardware') ?? objectAt(entry, 'hardwareProperties');
  if (hardware?.['reality'] !== 'physical' || hardware['deviceType'] !== 'iPhone') return undefined;
  if (objectAt(properties, 'connection')?.['state'] !== 'connected') return undefined;
  const udid = nonEmptyString(hardware['udid']);
  if (udid === undefined) return undefined;
  return {
    udid,
    name:
      nonEmptyString(objectAt(properties, 'state')?.['name']) ??
      nonEmptyString(objectAt(entry, 'deviceProperties')?.['name']),
    marketingName: nonEmptyString(hardware['marketingName']),
  };
}
