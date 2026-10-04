import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { Url } from '../../domain/url/url.js';
import type { UrlOpener } from '../../domain/url/url-opener.js';
import type { CommandOutput } from '../command/command-runner.js';
import type { Adb } from './adb.js';
import { parseAmStartView } from './am-start-view-parser.js';

const MAX_MESSAGE_LINE = 200;

// Argument form: am-start-view-quoted-probe.json rule.form "single-escaped" — each ' becomes '\'' inside single quotes.
// Outcomes: am-start-view.success.* and am-start-view.no-handler.*; am-start-view.mid-boot.* and
// am-start-view.device-not-running.* are mapped inside Adb.shell.
export class AndroidUrlOpener implements UrlOpener {
  constructor(private readonly adb: Adb) {}

  async open(device: BootedDevice, url: Url): Promise<void> {
    const output = await this.adb.shell(device.address, ['am', 'start', '-a', 'android.intent.action.VIEW', '-d', singleEscaped(url)]);
    const result = parseAmStartView(output);
    if (result === 'opened') return;
    if (result === 'no-handler') {
      throw new DomainError('URL_NOT_HANDLED', 'No app on the device can open this URL', 'Install an app that handles the URL scheme, or use a different URL');
    }
    throw new DomainError('COMMAND_FAILED', failureMessage(output));
  }
}

function singleEscaped(url: Url): string {
  return `'${url.replaceAll("'", "'\\''")}'`;
}

function failureMessage(output: CommandOutput): string {
  const prefix = `adb shell am start exited with code ${output.exitCode}`;
  const line = firstMessageLine(output.stderr) ?? firstMessageLine(output.stdout);
  return line === undefined ? prefix : `${prefix}: ${line.slice(0, MAX_MESSAGE_LINE)}`;
}

function firstMessageLine(text: string): string | undefined {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('at '));
}
