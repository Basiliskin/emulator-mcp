import type { AppDetails } from '../../domain/app/app-details.js';
import type { AppId } from '../../domain/app/app-id.js';
import { DomainError } from '../../domain/shared/errors.js';

const VERSION_CODE = /^\s+versionCode=(\d+)\s/;
const VERSION_NAME = /^\s+versionName=(.*)$/;

// Shapes recorded in dumpsys-package.testapp (versionName=null), dumpsys-package.settings and dumpsys-package.mid-boot-partial
export function parseAppDetails(stdout: string, app: AppId): AppDetails {
  const block = packageBlock(stdout.split(/\r?\n/), app);
  let versionCode: number | undefined;
  let versionName: string | undefined;
  for (const line of block) {
    const code = VERSION_CODE.exec(line);
    if (code && versionCode === undefined) versionCode = Number(code[1]);
    const name = VERSION_NAME.exec(line);
    if (name && versionName === undefined) versionName = name[1]?.trim();
  }
  if (versionCode === undefined) {
    throw new DomainError('COMMAND_FAILED', `dumpsys package output for ${app} has no versionCode line`);
  }
  return versionName === undefined || versionName === 'null' || versionName === ''
    ? { versionCode }
    : { versionCode, versionName };
}

function packageBlock(lines: readonly string[], app: AppId): string[] {
  const packages = lines.indexOf('Packages:');
  const header = packages < 0 ? -1 : lines.findIndex((line, i) => i > packages && line.startsWith(`  Package [${app}] (`));
  if (header < 0) throw new DomainError('COMMAND_FAILED', `dumpsys package output has no Package block for ${app}`);
  const block: string[] = [];
  for (const line of lines.slice(header + 1)) {
    if (/^ {0,2}\S/.test(line)) break;
    block.push(line);
  }
  return block;
}
