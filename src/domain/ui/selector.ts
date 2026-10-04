import { DomainError } from '../shared/errors.js';
import type { UiElement } from './ui-tree.js';

const MAX_ECHOED_LENGTH = 80;

export const SELECTOR_MAX_LENGTH = 500;
export const SELECTOR_RULE = `give text, id, or both; each 1 to ${SELECTOR_MAX_LENGTH} characters; each must equal the UI Element's value exactly, case-sensitive; id is the full resource id as ui_dump returns it, for example android:id/title`;

export interface SelectorInput {
  readonly text?: string | undefined;
  readonly id?: string | undefined;
}

function requireField(label: string, value: string | undefined): void {
  if (value === undefined) return;
  if (value.length < 1 || value.length > SELECTOR_MAX_LENGTH) {
    throw new DomainError(
      'INVALID_ARGUMENT',
      `Invalid ${label}: ${JSON.stringify(value.slice(0, MAX_ECHOED_LENGTH))}`,
      `Use ${SELECTOR_RULE}.`,
    );
  }
}

export class Selector {
  private constructor(
    readonly text: string | undefined,
    readonly id: string | undefined,
  ) {}

  static parse(input: SelectorInput): Selector {
    if (input.text === undefined && input.id === undefined) {
      throw new DomainError('INVALID_ARGUMENT', 'Selector has neither text nor id', `Use ${SELECTOR_RULE}.`);
    }
    requireField('text', input.text);
    requireField('id', input.id);
    return new Selector(input.text, input.id);
  }

  matches(element: UiElement): boolean {
    return (
      (this.text === undefined || element.text === this.text) &&
      (this.id === undefined || element.id === this.id)
    );
  }

  describe(): string {
    const parts: string[] = [];
    if (this.text !== undefined) parts.push(`text ${JSON.stringify(this.text.slice(0, MAX_ECHOED_LENGTH))}`);
    if (this.id !== undefined) parts.push(`id ${JSON.stringify(this.id.slice(0, MAX_ECHOED_LENGTH))}`);
    return parts.join(' and ');
  }
}
