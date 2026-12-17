import { compareCodeUnits } from './compare-code-units';

describe('compareCodeUnits', () => {
  // Upper and lower case, `_`, a digit, `-`, the empty string, an accented letter, an emoji
  // (U+1F600, the surrogate pair D83D DE00) and U+FF21, which is above the high surrogate.
  const strings = ['b', 'Ａ', '_x', 'B', '\u{1F600}', '9', 'é', '', 'a', '-', 'a_b', 'ab', 'aB'];

  it('sorts by UTF-16 code unit', () => {
    expect([...strings].sort(compareCodeUnits)).toEqual([
      '',
      '-',
      '9',
      'B',
      '_x',
      'a',
      'aB',
      'a_b',
      'ab',
      'b',
      'é',
      '\u{1F600}',
      'Ａ',
    ]);
  });

  it('gives the same order as Array.prototype.sort without a comparator', () => {
    expect([...strings].sort(compareCodeUnits)).toEqual([...strings].sort());
  });

  it('returns -1, 1 or 0', () => {
    expect(compareCodeUnits('a', 'b')).toBe(-1);
    expect(compareCodeUnits('b', 'a')).toBe(1);
    expect(compareCodeUnits('a', 'a')).toBe(0);
    expect(compareCodeUnits('', '')).toBe(0);
  });
});
