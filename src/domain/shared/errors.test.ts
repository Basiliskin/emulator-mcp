import { describe, expect, it } from 'vitest';
import { DomainError } from './errors.js';

describe('DomainError', () => {
  it('carries code, message and hint', () => {
    const error = new DomainError('ADB_NOT_FOUND', 'adb is missing', 'Install platform-tools');
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('ADB_NOT_FOUND');
    expect(error.message).toBe('adb is missing');
    expect(error.hint).toBe('Install platform-tools');
  });

  it('leaves hint undefined when none is given', () => {
    const error = new DomainError('COMMAND_FAILED', 'boom');
    expect(error.hint).toBeUndefined();
  });

  it('accepts DEVICE_NOT_BOOTED as a code', () => {
    const error = new DomainError('DEVICE_NOT_BOOTED', 'Device is not running', 'call device_boot first');
    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.hint).toBe('call device_boot first');
  });

  it('accepts APP_NOT_INSTALLED as a code', () => {
    const error = new DomainError('APP_NOT_INSTALLED', 'App is not installed', 'check with app_info');
    expect(error.code).toBe('APP_NOT_INSTALLED');
    expect(error.hint).toBe('check with app_info');
  });

  it('accepts APP_INSTALL_FAILED as a code', () => {
    const error = new DomainError('APP_INSTALL_FAILED', 'The device rejected the file', 'check the file');
    expect(error.code).toBe('APP_INSTALL_FAILED');
    expect(error.hint).toBe('check the file');
  });

  it('accepts SCREENSHOT_FAILED as a code', () => {
    const error = new DomainError('SCREENSHOT_FAILED', 'The device returned no image', 'try again');
    expect(error.code).toBe('SCREENSHOT_FAILED');
    expect(error.hint).toBe('try again');
  });

  it('accepts URL_NOT_HANDLED as a code', () => {
    const error = new DomainError('URL_NOT_HANDLED', 'No app can open this URL', 'install a handler');
    expect(error.code).toBe('URL_NOT_HANDLED');
    expect(error.hint).toBe('install a handler');
  });
});
