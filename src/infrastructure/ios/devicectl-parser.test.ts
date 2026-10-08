import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { connectedCapture, editCapture, phoneOf } from './devicectl-capture-fixture.js';
import { parseDevicectlDevices } from './devicectl-parser.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');

const connected = connectedCapture();
const PHONE = { udid: '00008110-000C65C82132801E', name: 'Sergey Phone', marketingName: 'iPhone 13 Pro' };

describe('parseDevicectlDevices', () => {
  it('returns only the physical iPhone when the capture also holds a simulator', () => {
    expect(connected.match(/"reality"/g)).toHaveLength(4);
    expect(parseDevicectlDevices(connected)).toEqual([PHONE]);
  });

  it('returns nothing for an empty device list', () => {
    expect(parseDevicectlDevices(fixture('devicectl-list-devices.none.json'))).toEqual([]);
  });

  it.each(['disconnected', 'unavailable'])('skips a paired phone whose connection state is %s', (state) => {
    const json = editCapture((devices) => {
      phoneOf(devices).properties.connection.state = state;
    });
    expect(parseDevicectlDevices(json)).toEqual([]);
  });

  it('skips a connected device that is not an iPhone', () => {
    const json = editCapture((devices) => {
      phoneOf(devices).properties.hardware.deviceType = 'appleWatch';
    });
    expect(parseDevicectlDevices(json)).toEqual([]);
  });

  it('reads the owner name from the deprecated field when properties.state has none', () => {
    const json = editCapture((devices) => {
      delete phoneOf(devices).properties.state;
    });
    expect(parseDevicectlDevices(json)).toEqual([PHONE]);
  });

  it('falls back to the non-deprecated fields when the deprecated ones are gone', () => {
    const json = editCapture((devices) => {
      for (const device of devices) {
        delete device.hardwareProperties;
        delete device.deviceProperties;
      }
    });
    expect(parseDevicectlDevices(json)).toEqual([PHONE]);
  });

  it('leaves the name undefined when no name field is present', () => {
    const json = editCapture((devices) => {
      delete phoneOf(devices).properties.state;
      delete phoneOf(devices).deviceProperties;
    });
    expect(parseDevicectlDevices(json)).toEqual([{ ...PHONE, name: undefined }]);
  });

  it('skips an entry without a udid', () => {
    const json = editCapture((devices) => {
      delete phoneOf(devices).properties.hardware.udid;
    });
    expect(parseDevicectlDevices(json)).toEqual([]);
  });

  it.each(['', 'SECRET {', '[]', '{"result":{}}', '{"result":{"devices":{}}}'])(
    'rejects unreadable output %j with a hint',
    (raw) => {
      expect(() => parseDevicectlDevices(raw)).toThrowError(
        expect.objectContaining({ code: 'COMMAND_FAILED', hint: expect.any(String) as string }),
      );
    },
  );

  it('does not put the raw output in the error message', () => {
    expect(() => parseDevicectlDevices('SECRET {')).not.toThrowError(/SECRET/);
  });
});
