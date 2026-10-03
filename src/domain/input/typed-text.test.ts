import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { TYPED_TEXT_MAX_LENGTH, TYPED_TEXT_RULE, TypedText } from './typed-text.js';

function rejection(raw: string): DomainError {
  try {
    TypedText.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to be rejected`);
}

describe('TypedText.parse', () => {
  it.each([
    ['lower-case letters', 'hello'],
    ['upper-case letters', 'HELLO'],
    ['digits', '0123456789'],
    ['an email address', 'user@example.com'],
    ['spaces kept as typed', 'hello world'],
    ['a lone percent sign', '100%'],
    ['double quote', 'say "hi"'],
    ['backslash', 'a\\b'],
    ['dollar', 'cost $5'],
    ['command substitution lookalike', '$(id)'],
    ['backtick', '`id`'],
    ['semicolon, ampersand and pipe', 'a;b&c|d'],
    ['brackets of other kinds', '(a) <b> *?'],
    ['hash and exclamation', '#1 wow!'],
    ['punctuation', '@.-_+=,:/~'],
  ])('accepts %s', (_name, raw) => {
    expect(TypedText.parse(raw)).toBe(raw);
  });

  it.each([
    ['single quote', "it's"],
    ['opening square bracket', 'a[b'],
    ['closing square bracket', 'a]b'],
    ['opening brace', 'a{b'],
    ['closing brace', 'a}b'],
    ['caret', 'a^b'],
    ['a literal %s', 'a%sb'],
    ['newline', 'a\nb'],
    ['carriage return', 'a\rb'],
    ['tab', 'a\tb'],
    ['control character', 'a\u0001b'],
    ['an accented letter', 'café'],
    ['a non-English letter', 'привет'],
    ['an emoji', 'hi 😀'],
  ])('rejects %s', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('rejects the empty string', () => {
    expect(rejection('').code).toBe('INVALID_ARGUMENT');
  });

  it('accepts text of exactly the maximum length', () => {
    const raw = 'a'.repeat(TYPED_TEXT_MAX_LENGTH);
    expect(TypedText.parse(raw)).toBe(raw);
  });

  it('rejects text one character over the maximum length', () => {
    expect(rejection('a'.repeat(TYPED_TEXT_MAX_LENGTH + 1)).code).toBe('INVALID_ARGUMENT');
  });

  it('states the rule and an example in the hint', () => {
    const error = rejection("it's");
    expect(error.hint).toContain(TYPED_TEXT_RULE);
    expect(error.hint).toContain('user@example.com');
    expect(error.hint).toContain(String(TYPED_TEXT_MAX_LENGTH));
  });

  it('does not echo an oversized input in full', () => {
    const raw = 'a'.repeat(500);
    expect(rejection(raw).message.length).toBeLessThan(150);
  });
});
