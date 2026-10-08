import { readFileSync } from 'node:fs';

export interface CaptureDevice {
  hardwareProperties?: unknown;
  deviceProperties?: unknown;
  properties: {
    connection: { state: string };
    hardware: { reality: string; deviceType: string; udid?: string };
    state?: unknown;
  };
}

export const connectedCapture = (): string =>
  readFileSync(new URL('./__fixtures__/devicectl-list-devices.connected.json', import.meta.url), 'utf8');

export function editCapture(mutate: (devices: CaptureDevice[]) => void): string {
  const capture = JSON.parse(connectedCapture()) as { result: { devices: CaptureDevice[] } };
  mutate(capture.result.devices);
  return JSON.stringify(capture);
}

export const phoneOf = (devices: CaptureDevice[]): CaptureDevice => {
  const phone = devices.find((device) => device.properties.hardware.reality === 'physical');
  if (phone === undefined) throw new Error('capture has no physical device');
  return phone;
};
