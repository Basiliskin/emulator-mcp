import type { BootedDevice } from '../../domain/device/device.js';
import { DomainError } from '../../domain/shared/errors.js';
import type { UiTree } from '../../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../../domain/ui/ui-tree-reader.js';
import { NOT_READY_HINT, type Adb } from './adb.js';
import { parseUiTree } from './ui-tree-xml-parser.js';

const DUMP_FILE = '/sdcard/emulator-mcp-ui-dump.xml';

const dumpFailed = (message: string): DomainError => new DomainError('UI_DUMP_FAILED', message, 'try again');

export class AndroidUiTreeReader implements UiTreeReader {
  constructor(private readonly adb: Adb) {}

  async read(device: BootedDevice): Promise<UiTree> {
    const serial = device.address;
    // A killed dump leaves the previous file readable as if it were fresh [uiautomator-cat.stale-after-killed-dump]
    await this.runStep(device, ['rm', '-f', DUMP_FILE]);
    await this.runStep(device, ['uiautomator', 'dump', DUMP_FILE]);
    const bytes = await this.adb.execOut(serial, ['cat', DUMP_FILE]);
    const outcome = parseUiTree(new TextDecoder().decode(bytes));
    if (outcome.kind !== 'tree') throw dumpFailed('The device did not return a UI tree');
    return outcome.tree;
  }

  private async runStep(device: BootedDevice, args: readonly string[]): Promise<void> {
    const output = await this.adb.shell(device.address, args);
    // Shape recorded in uiautomator-dump.mid-boot; Adb.shell has no rule for it
    if (output.exitCode === 1 && output.stderr.trim() === 'adb: device offline') {
      throw new DomainError('DEVICE_NOT_BOOTED', `Device ${device.address} has not finished booting`, NOT_READY_HINT);
    }
    if (output.exitCode !== 0) throw dumpFailed('The device could not dump the screen');
  }
}
