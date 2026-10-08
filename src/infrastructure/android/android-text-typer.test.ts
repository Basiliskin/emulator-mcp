import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceId } from '../../domain/device/device-id.js';
import type { BootedDevice, Device } from '../../domain/device/device.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import { TypedText } from '../../domain/input/typed-text.js';
import { DomainError } from '../../domain/shared/errors.js';
import { TypeText } from '../../application/type-text.js';
import { FakeCommandRunner } from '../command/fake-command-runner.js';
import { Adb } from './adb.js';
import { AndroidTextTyper } from './android-text-typer.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const capture = (command: string, kase: string) => ({
  exitCode: Number(fixture(`${command}.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`${command}.${kase}.stdout.txt`),
  stderr: fixture(`${command}.${kase}.stderr.txt`),
});

const ADB = '/opt/sdk/platform-tools/adb';
const TIMEOUT_MS = 7_321;
const device: BootedDevice = {
  platform: 'android',
  type: 'emulator',
  name: DeviceId.parse('Pixel_9'),
  address: DeviceId.parse('emulator-5554'),
  state: 'booted',
};
const input = (argument: string) => ['-s', 'emulator-5554', 'shell', 'input', 'text', argument];

function setup() {
  const runner = new FakeCommandRunner();
  const typer = new AndroidTextTyper(new Adb(runner, { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS }));
  return { runner, typer };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe('AndroidTextTyper.type', () => {
  it('sends one call with the text single-quoted as one argument and resolves on the success capture', async () => {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input("'hello'"), capture('input-text', 'success'));
    await expect(typer.type(device, TypedText.parse('hello'))).resolves.toBeUndefined();
    expect(runner.calls).toEqual([{ command: ADB, args: input("'hello'"), timeoutMs: TIMEOUT_MS }]);
  });

  it.each([
    ['a space', 'a b', "'a b'"],
    ['a semicolon', 'a;b', "'a;b'"],
    ['a dollar substitution', '$(id)', "'$(id)'"],
    ['a backtick', '`id`', "'`id`'"],
    ['a double quote and a backslash', 'a"b\\c', `'a"b\\c'`],
    ['a lone percent', '100%', "'100%'"],
  ])('keeps %s inside one single-quoted element', async (_name, raw, argument) => {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input(argument), {});
    await typer.type(device, TypedText.parse(raw));
    expect(runner.calls.map((call) => call.args)).toEqual([input(argument)]);
  });

  it('reports the rejected capture as a one-line COMMAND_FAILED without a stack frame', async () => {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input("'hello'"), capture('input-text', 'rejected'));
    const error = (await rejection(typer.type(device, TypedText.parse('hello')))) as DomainError;
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('COMMAND_FAILED');
    expect(error.message).toBe(
      "adb shell input text exited with code 255: Exception occurred while executing 'text':",
    );
    expect(error.message).not.toMatch(/\n| at /);
  });

  it('reports exit 0 with output as COMMAND_FAILED', async () => {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input("'hello'"), { stdout: 'unexpected\n' });
    expect(await rejection(typer.type(device, TypedText.parse('hello')))).toMatchObject({
      code: 'COMMAND_FAILED',
      message: 'adb shell input text exited with code 0: unexpected',
    });
  });

  it('skips stack frames, caps the line at 200 characters and omits the colon when both streams are empty', async () => {
    const { runner, typer } = setup();
    runner.respondWithSequence(ADB, input("'hello'"), [
      { exitCode: 1, stderr: `\n\tat com.example.Frame(Frame.kt:1)\n${'x'.repeat(300)}\n` },
      { exitCode: 3 },
    ]);
    const text = TypedText.parse('hello');
    expect(((await rejection(typer.type(device, text))) as DomainError).message).toBe(
      `adb shell input text exited with code 1: ${'x'.repeat(200)}`,
    );
    expect(((await rejection(typer.type(device, text))) as DomainError).message).toBe(
      'adb shell input text exited with code 3',
    );
  });

  it('reports the mid-boot capture as DEVICE_NOT_BOOTED', async () => {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input("'hello'"), capture('input-text', 'mid-boot'));
    expect(await rejection(typer.type(device, TypedText.parse('hello')))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 has not finished booting',
    });
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED', async () => {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input("'hello'"), capture('input-text', 'device-not-running'));
    expect(await rejection(typer.type(device, TypedText.parse('hello')))).toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      message: 'Device emulator-5554 is not running',
    });
  });

  it('passes COMMAND_TIMEOUT from the runner through with the configured timeout', async () => {
    const { runner, typer } = setup();
    runner.failTimeout(ADB, input("'hello'"));
    expect(await rejection(typer.type(device, TypedText.parse('hello')))).toMatchObject({ code: 'COMMAND_TIMEOUT' });
    expect(runner.calls).toEqual([{ command: ADB, args: input("'hello'"), timeoutMs: TIMEOUT_MS }]);
  });
});

interface QuotedRow {
  readonly step: string;
  readonly form: string;
  readonly input: string;
  readonly argv: readonly string[];
  readonly class: string;
}

interface QuotedProbe {
  readonly pilotRows: readonly QuotedRow[];
  readonly fullRows: readonly QuotedRow[];
  readonly fullExtraRows: readonly QuotedRow[];
  readonly rowCounts: { readonly pilot: number; readonly full: number; readonly fullExtra: number };
}

interface QuotingCase {
  readonly case: string;
  readonly argv: readonly string[];
  readonly result: string;
}

const quoted = JSON.parse(fixture('input-text-quoted-probe.json')) as QuotedProbe;
const quotedRows = [...quoted.pilotRows, ...quoted.fullRows, ...quoted.fullExtraRows];
const olderCases = (JSON.parse(fixture('input-text-quoting-probe.json')) as { cases: QuotingCase[] }).cases;

const adoptedArgv = (row: QuotedRow): string[] => ['-s', 'emulator-5554', ...row.argv.slice(3)];

describe('TypeText over AndroidTextTyper and the quoting probes', () => {
  const catalog: DeviceCatalog = { listDevices: () => Promise.resolve([device satisfies Device]) };

  async function typeThroughUseCase(raw: string, argument: string) {
    const { runner, typer } = setup();
    runner.respondWith(ADB, input(argument), {});
    const error = await rejection(new TypeText([catalog], typer, { type: () => Promise.reject(new Error('phone typer must not be reached')) }).execute({ device: 'emulator-5554', text: raw }));
    return { error, calls: runner.calls };
  }

  it('has the recorded row counts', () => {
    expect([quoted.pilotRows.length, quoted.fullRows.length, quoted.fullExtraRows.length]).toEqual([
      quoted.rowCounts.pilot,
      quoted.rowCounts.full,
      quoted.rowCounts.fullExtra,
    ]);
    expect(quotedRows).toHaveLength(284);
  });

  it('runs every raw input text of every row, and both branches are taken', async () => {
    const survivingSingle = new Map(
      quotedRows.filter((row) => row.form === 'single' && row.class === 'survives').map((row) => [row.input, row]),
    );
    const inputs = [...new Set(quotedRows.map((row) => row.input))];
    let delivered = 0;
    let refused = 0;
    for (const raw of inputs) {
      const expected = survivingSingle.get(raw);
      const { error, calls } = await typeThroughUseCase(raw, `'${raw}'`);
      if (error === undefined) {
        delivered += 1;
        expect(expected, `delivered without a surviving single-quoted row: ${JSON.stringify(raw)}`).toBeDefined();
        expect(calls).toEqual([{ command: ADB, args: adoptedArgv(expected as QuotedRow), timeoutMs: TIMEOUT_MS }]);
      } else {
        refused += 1;
        expect(error).toMatchObject({ code: 'INVALID_ARGUMENT' });
        expect(calls).toEqual([]);
      }
    }
    expect(inputs.length).toBe(delivered + refused);
    expect(delivered).toBeGreaterThan(30);
    expect(refused).toBeGreaterThan(5);
  });

  it('refuses every single-quoted row that did not survive', async () => {
    const notSurviving = quotedRows.filter((row) => row.form === 'single' && row.class !== 'survives');
    expect(notSurviving.length).toBeGreaterThan(0);
    for (const row of notSurviving) {
      const { error, calls } = await typeThroughUseCase(row.input, `'${row.input}'`);
      expect(error, JSON.stringify(row.input)).toMatchObject({ code: 'INVALID_ARGUMENT' });
      expect(calls).toEqual([]);
    }
  });

  it.each(olderCases.filter((kase) => kase.result === 'mangled' || kase.result === 'executes').map((kase) => [kase.case, kase.argv.at(-1) ?? ''] as const))(
    'the older %s probe text is refused or sent only in the single-quoted form',
    async (_case, raw) => {
      const { error, calls } = await typeThroughUseCase(raw, `'${raw}'`);
      if (error === undefined) {
        expect(calls).toEqual([{ command: ADB, args: input(`'${raw}'`), timeoutMs: TIMEOUT_MS }]);
      } else {
        expect(error).toMatchObject({ code: 'INVALID_ARGUMENT' });
        expect(calls).toEqual([]);
      }
    },
  );

  it('control: user@example.com makes exactly one runner call', async () => {
    const { error, calls } = await typeThroughUseCase('user@example.com', "'user@example.com'");
    expect(error).toBeUndefined();
    expect(calls).toEqual([{ command: ADB, args: input("'user@example.com'"), timeoutMs: TIMEOUT_MS }]);
  });
});
