import { characterCount } from './character-length';

describe('characterCount', () => {
  it.each([
    ['ordinary text', 'Bulgur', 6],
    ['an empty string', '', 0],
    ['a supplementary character (surrogate pair)', '\u{1D11E}', 1],
    ['a character with a variation selector', '\u2764\uFE0F', 2],
    ['a combining sequence, not normalized', 'e\u0301', 2],
    ['surrounding spaces, not trimmed', '  a ', 4],
  ])('counts %s as code points', (_name, value, expected) => {
    expect(characterCount(value)).toBe(expected);
  });
});
