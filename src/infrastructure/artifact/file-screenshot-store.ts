import { lstat, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BootedDevice } from '../../domain/device/device.js';
import { screenshotFileName } from '../../domain/screen/screenshot-file-name.js';
import type { SavedScreenshot, ScreenshotStore } from '../../domain/screen/screenshot-store.js';
import { DomainError } from '../../domain/shared/errors.js';

const SCREENSHOTS_SUBFOLDER = 'screenshots';
const MAX_ATTEMPTS = 5;
const WRITE_HINT =
  'Saving the Screenshot file failed: this was a file write on the computer running the server, not an adb command. Check that the folder exists, is writable and has free space, then retry.';
const UNSAFE_FOLDER_HINT = `${WRITE_HINT} The folder must be a real folder (not a symbolic link) owned by the current user with permissions 700; remove or fix it, then retry.`;

export interface FileScreenshotStoreDeps {
  readonly artifactsDirectory: string;
  readonly now: () => number;
}

export interface FolderFacts {
  isSymbolicLink(): boolean;
  isDirectory(): boolean;
  readonly uid: number;
  readonly mode: number;
}

export function folderSafetyProblem(facts: FolderFacts, currentUid: number | undefined): string | undefined {
  if (facts.isSymbolicLink()) return 'it is a symbolic link';
  if (!facts.isDirectory()) return 'it is not a directory';
  if (currentUid !== undefined && facts.uid !== currentUid) return 'it is owned by another user';
  if ((facts.mode & 0o077) !== 0) return 'it is accessible to group or others';
  return undefined;
}

function errorCode(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}

async function ensureSafeFolder(folder: string): Promise<void> {
  try {
    await mkdir(folder, { mode: 0o700 });
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') throw error;
  }
  const problem = folderSafetyProblem(await lstat(folder), process.getuid?.());
  if (problem !== undefined) {
    throw new DomainError('COMMAND_FAILED', `Refusing to write into ${folder}: ${problem}`, UNSAFE_FOLDER_HINT);
  }
}

export class FileScreenshotStore implements ScreenshotStore {
  constructor(private readonly deps: FileScreenshotStoreDeps) {}

  async save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot> {
    const capturedAtMs = this.deps.now();
    const folder = join(this.deps.artifactsDirectory, SCREENSHOTS_SUBFOLDER);
    try {
      await ensureSafeFolder(this.deps.artifactsDirectory);
      await ensureSafeFolder(folder);
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const path = join(folder, screenshotFileName(device.address, capturedAtMs, attempt));
        try {
          await writeFile(path, png, { flag: 'wx' });
          return { path, sizeBytes: png.byteLength };
        } catch (error) {
          if (errorCode(error) !== 'EEXIST') throw error;
        }
      }
      throw new Error(`all ${MAX_ATTEMPTS} file names for this second already exist in ${folder}`);
    } catch (error) {
      if (error instanceof DomainError) throw error;
      const detail = error instanceof Error ? (errorCode(error) ?? error.message) : String(error);
      throw new DomainError('COMMAND_FAILED', `Could not save the Screenshot in ${folder}: ${detail}`, WRITE_HINT);
    }
  }
}
