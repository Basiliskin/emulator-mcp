import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { URL_MAX_LENGTH, URL_RULE, Url } from './url.js';

function rejection(raw: string): DomainError {
  try {
    Url.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to be rejected`);
}

describe('Url.parse', () => {
  it.each([
    ['letters', 'https://example.com'],
    ['digits', 'mcpurl://example.test/0123456789'],
    ['safe punctuation', 'https://a.b-c_d/e~f+g,h:i@j'],
    ['ampersand', 'mcpurl://example.test/a&b'],
    ['question mark', 'mcpurl://example.test/a?b'],
    ['semicolon', 'mcpurl://example.test/a;b'],
    ['equals', 'mcpurl://example.test/a?b=c'],
    ['hash', 'mcpurl://example.test/a#b'],
    ['a lone percent sign', 'mcpurl://example.test/100%'],
    ['percent-20', 'mcpurl://example.test/a%20b'],
    ['space', 'mcpurl://example.test/a b'],
    ['dollar', 'mcpurl://example.test/$5'],
    ['dollar-home', 'mcpurl://example.test/$HOME'],
    ['single quote', "mcpurl://example.test/it's"],
    ['double quote', 'mcpurl://example.test/say"hi"'],
    ['backslash', 'mcpurl://example.test/a\\b'],
    ['backtick', 'mcpurl://example.test/`id`'],
    ['newline', 'mcpurl://example.test/a\nb'],
    ['pipe', 'mcpurl://example.test/a|b'],
    ['less-than and greater-than', 'mcpurl://example.test/<a>'],
    ['parentheses', 'mcpurl://example.test/(a)'],
    ['asterisk', 'mcpurl://example.test/a*b'],
    ['exclamation', 'mcpurl://example.test/a!b'],
    ['square brackets', 'mcpurl://example.test/[a]'],
    ['braces', 'mcpurl://example.test/{a}'],
    ['caret', 'mcpurl://example.test/a^b'],
    ['injected semicolon command', 'mcpurl://example.test/a;echo MCPQ'],
    ['injected ampersand command', 'mcpurl://example.test/a&echo MCPQ'],
    ['injected pipe command', 'mcpurl://example.test/a|echo MCPQ'],
    ['injected newline command', 'mcpurl://example.test/a\necho MCPQ'],
    ['injected command substitution', 'mcpurl://example.test/$(echo MCPQ)'],
    ['injected backtick substitution', 'mcpurl://example.test/`echo MCPQ`'],
    ['injected single quote break', "mcpurl://example.test/';echo MCPQ;'"],
  ])('accepts %s', (_name, raw) => {
    expect(Url.parse(raw)).toBe(raw);
  });

  it.each([
    ['an accented letter', 'https://example.com/café'],
    ['a non-English letter', 'https://example.com/привет'],
    ['an emoji', 'https://example.com/😀'],
    ['tab', 'https://example.com/a\tb'],
    ['carriage return', 'https://example.com/a\rb'],
    ['null character', 'https://example.com/a\u0000b'],
    ['escape character', 'https://example.com/a\u001bb'],
    ['delete character', 'https://example.com/a\u007fb'],
    ['a valid url followed by an unprobed character', 'https://example.com/a\u0001'],
  ])('rejects %s', (_name, raw) => {
    const error = rejection(raw);
    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.hint).toBeTruthy();
  });

  it('rejects the empty string', () => {
    expect(rejection('').code).toBe('INVALID_ARGUMENT');
  });

  it('rejects a string of only spaces', () => {
    expect(rejection('   ').code).toBe('INVALID_ARGUMENT');
  });

  it('rejects a string of only newlines and spaces', () => {
    expect(rejection(' \n \n').code).toBe('INVALID_ARGUMENT');
  });

  it('accepts a url of exactly the maximum length', () => {
    const raw = `https://e.co/${'a'.repeat(URL_MAX_LENGTH - 13)}`;
    expect(raw).toHaveLength(URL_MAX_LENGTH);
    expect(Url.parse(raw)).toBe(raw);
  });

  it('rejects a url one character over the maximum length', () => {
    const raw = `https://e.co/${'a'.repeat(URL_MAX_LENGTH - 12)}`;
    expect(raw).toHaveLength(URL_MAX_LENGTH + 1);
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('echoes at most 80 characters of a rejected url in the message', () => {
    const message = rejection(`${'a'.repeat(200)}é`).message;
    expect(message).toContain('a'.repeat(80));
    expect(message).not.toContain('a'.repeat(81));
  });

  it('states the rule in the hint', () => {
    expect(rejection('').hint).toContain(URL_RULE);
  });

  it('brands the result so a plain string is not a Url', () => {
    // @ts-expect-error a plain string must go through Url.parse
    const bad: Url = 'https://example.com';
    expect(bad).toBe('https://example.com');
  });
});
