import type { DeviceId } from '../device/device-id.js';

export function screenshotFileName(address: DeviceId, capturedAtMs: number, attempt = 1): string {
  const safeAddress = address.replace(/[^A-Za-z0-9_-]/g, '_');
  const [date = '', time = ''] = new Date(capturedAtMs)
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, '')
    .split('T');
  const suffix = attempt >= 2 ? `-${attempt}` : '';
  return `${safeAddress}-${date}-${time}${suffix}.png`;
}
