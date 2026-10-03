import type { BootedDevice } from '../../domain/device/device.js';
import type { TextTyper } from '../../domain/input/text-typer.js';
import type { TypedText } from '../../domain/input/typed-text.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { CommandOutput } from '../command/command-runner.js';
import type { Adb } from './adb.js';

const MAX_MESSAGE_LINE = 200;

// Argument form: input-text-quoted-probe.json rule.form "single" — the only form whose survivors read back intact.
// Outcomes: input-text.success.* (exit 0, silent), input-text.rejected.* (exit 255 with a Java stack),
// input-text.mid-boot.* and input-text.device-not-running.* (both mapped inside Adb.shell).
export class AndroidTextTyper implements TextTyper {
  constructor(private readonly adb: Adb) {}

  async type(device: BootedDevice, text: TypedText): Promise<void> {
    const output = await this.adb.shell(device.address, ['input', 'text', singleQuoted(text)]);
    if (output.exitCode === 0 && output.stdout === '' && output.stderr === '') return;
    throw new DomainError('COMMAND_FAILED', failureMessage(output));
  }
}

function singleQuoted(text: TypedText): string {
  return `'${text}'`;
}

function failureMessage(output: CommandOutput): string {
  const prefix = `adb shell input text exited with code ${output.exitCode}`;
  const line = firstMessageLine(output.stderr) ?? firstMessageLine(output.stdout);
  return line === undefined ? prefix : `${prefix}: ${line.slice(0, MAX_MESSAGE_LINE)}`;
}

function firstMessageLine(text: string): string | undefined {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('at '));
}
