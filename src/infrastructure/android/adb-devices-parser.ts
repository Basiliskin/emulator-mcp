export interface AdbDeviceRow {
  readonly serial: string;
  readonly adbState: string;
}

const lines = (stdout: string): string[] =>
  stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

export function parseAdbDevices(stdout: string): AdbDeviceRow[] {
  const rows: AdbDeviceRow[] = [];
  for (const line of lines(stdout)) {
    if (line.startsWith('*') || line.startsWith('List of devices')) continue;
    const [serial, adbState] = line.split(/\s+/);
    if (serial !== undefined && adbState !== undefined) rows.push({ serial, adbState });
  }
  return rows;
}

const AVD_NAME = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;

export function parseAvdList(stdout: string): string[] {
  return lines(stdout).filter((line) => AVD_NAME.test(line));
}

export function parseAvdName(stdout: string): string | undefined {
  const [first] = lines(stdout);
  return first !== undefined && first !== 'OK' ? first : undefined;
}
