import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BootedDevice } from '../../domain/device/device.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { screenshotFileName } from '../../domain/screen/screenshot-file-name.js';
import { DomainError } from '../../domain/shared/errors.js';
import { FileScreenshotStore, folderSafetyProblem } from './file-screenshot-store.js';

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function booted(address: string): BootedDevice {
  return {
    platform: 'android',
    type: 'emulator',
    name: DeviceId.parse('Medium_Phone_API_36.1'),
    address: DeviceId.parse(address),
    state: 'booted',
  };
}

async function failureOf(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('expected the save to be rejected');
}

describe('FileScreenshotStore', () => {
  let dir: string;
  let artifacts: string;
  let screenshots: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'file-screenshot-store-'));
    artifacts = join(dir, 'emulator-mcp');
    screenshots = join(artifacts, 'screenshots');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const storeFor = (artifactsDirectory: string): FileScreenshotStore =>
    new FileScreenshotStore({ artifactsDirectory, now: () => NOW });

  async function makeSafeFolders(): Promise<void> {
    await mkdir(screenshots, { recursive: true });
    await chmod(artifacts, 0o700);
    await chmod(screenshots, 0o700);
  }

  it('saves the bytes under the screenshots subfolder and reports path and size', async () => {
    const saved = await storeFor(artifacts).save(booted('emulator-5554'), PNG);

    expect(saved.path).toBe(join(screenshots, 'emulator-5554-20260101-120000.png'));
    expect(new Uint8Array(await readFile(saved.path))).toEqual(PNG);
    expect((await stat(saved.path)).size).toBe(saved.sizeBytes);
    expect(saved.sizeBytes).toBe(PNG.byteLength);
  });

  it('creates both folders with mode 700', async () => {
    await storeFor(artifacts).save(booted('emulator-5554'), PNG);

    expect((await stat(artifacts)).mode & 0o777).toBe(0o700);
    expect((await stat(screenshots)).mode & 0o777).toBe(0o700);
  });

  it('never overwrites an earlier Screenshot taken in the same second', async () => {
    const store = storeFor(artifacts);
    const first = await store.save(booted('emulator-5554'), PNG);
    const second = await store.save(booted('emulator-5554'), Uint8Array.from([9, 9]));

    expect(second.path.endsWith('-2.png')).toBe(true);
    expect(new Uint8Array(await readFile(first.path))).toEqual(PNG);
  });

  it('fails with a file-write hint once five names are taken', async () => {
    await makeSafeFolders();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await writeFile(join(screenshots, screenshotFileName(DeviceId.parse('emulator-5554'), NOW, attempt)), 'x');
    }

    const failure = await failureOf(storeFor(artifacts).save(booted('emulator-5554'), PNG));

    expect(failure.code).toBe('COMMAND_FAILED');
    expect(failure.hint).toContain('file write');
    expect(failure.hint).not.toContain('permissions 700');
  });

  it('maps a write failure to COMMAND_FAILED with a file-write hint', async () => {
    const blocker = join(dir, 'a-file');
    await writeFile(blocker, 'x');

    const failure = await failureOf(storeFor(join(blocker, 'emulator-mcp')).save(booted('emulator-5554'), PNG));

    expect(failure.code).toBe('COMMAND_FAILED');
    expect(failure.hint).toContain('file write');
  });

  it('keeps a `..` address inside the screenshots folder', async () => {
    const saved = await storeFor(artifacts).save(booted('..'), PNG);

    expect(dirname(saved.path)).toBe(screenshots);
  });

  it('refuses a screenshots folder open to group and others, writes nothing, repairs nothing', async () => {
    await makeSafeFolders();
    await chmod(screenshots, 0o755);

    const failure = await failureOf(storeFor(artifacts).save(booted('emulator-5554'), PNG));

    expect(failure.code).toBe('COMMAND_FAILED');
    expect(failure.hint).toContain('permissions 700');
    expect(await readdir(screenshots)).toEqual([]);
    expect((await stat(screenshots)).mode & 0o777).toBe(0o755);
  });

  it('refuses an Artifacts Directory open to group and others and creates nothing inside', async () => {
    await mkdir(artifacts);
    await chmod(artifacts, 0o755);

    const failure = await failureOf(storeFor(artifacts).save(booted('emulator-5554'), PNG));

    expect(failure.code).toBe('COMMAND_FAILED');
    expect(failure.hint).toContain('permissions 700');
    expect(await readdir(artifacts)).toEqual([]);
  });

  it('refuses an Artifacts Directory that is a symbolic link', async () => {
    const target = join(dir, 'target');
    await mkdir(target, { mode: 0o700 });
    await chmod(target, 0o700);
    await symlink(target, artifacts);

    const failure = await failureOf(storeFor(artifacts).save(booted('emulator-5554'), PNG));

    expect(failure.code).toBe('COMMAND_FAILED');
    expect(failure.hint).toContain('permissions 700');
    expect(await readdir(target)).toEqual([]);
  });
});

describe('folderSafetyProblem', () => {
  const safe = { isSymbolicLink: () => false, isDirectory: () => true, uid: 501, mode: 0o040700 };

  it('accepts a private real directory owned by the current user', () => {
    expect(folderSafetyProblem(safe, 501)).toBeUndefined();
  });

  it('reports a folder owned by another user', () => {
    expect(folderSafetyProblem({ ...safe, uid: 0 }, 501)).toBe('it is owned by another user');
  });

  it('skips the ownership check where there is no current uid', () => {
    expect(folderSafetyProblem({ ...safe, uid: 0 }, undefined)).toBeUndefined();
  });

  it('reports a symbolic link, a non-directory and open permissions', () => {
    expect(folderSafetyProblem({ ...safe, isSymbolicLink: () => true }, 501)).toBe('it is a symbolic link');
    expect(folderSafetyProblem({ ...safe, isDirectory: () => false }, 501)).toBe('it is not a directory');
    expect(folderSafetyProblem({ ...safe, mode: 0o040750 }, 501)).toBe('it is accessible to group or others');
  });
});
