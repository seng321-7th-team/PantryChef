import { isDatabaseUnavailable, unavailableCodeOf } from './database-unavailable';

function withCode(code: string, message = 'irrelevant'): Error {
  return Object.assign(new Error(message), { code });
}

describe('isDatabaseUnavailable', () => {
  it.each([
    'ECONNREFUSED',
    'ENOTFOUND',
    'ETIMEDOUT',
    'ECONNRESET',
    'EHOSTUNREACH',
    'EAI_AGAIN',
    '57P01',
    '57P02',
    '57P03',
    '08000',
    '08003',
    '08006',
    '08001',
    '08P01',
  ])('is true for code %s', (code) => {
    expect(isDatabaseUnavailable(withCode(code))).toBe(true);
    expect(unavailableCodeOf(withCode(code))).toBe(code);
  });

  it('looks inside an AggregateError (every address of the host refused)', () => {
    const aggregate = new AggregateError([new Error('x'), withCode('ECONNREFUSED')], 'failed');
    expect(isDatabaseUnavailable(aggregate)).toBe(true);
    expect(unavailableCodeOf(aggregate)).toBe('ECONNREFUSED');
  });

  it.each([
    ['a constraint violation', withCode('23505')],
    ['a deadlock', withCode('40P01')],
    ['an undefined table', withCode('42P01')],
    ['a numeric code', Object.assign(new Error('x'), { code: 8006 })],
    ['a code that only starts like class 08', withCode('080')],
    ['an AggregateError of other errors', new AggregateError([withCode('23505')])],
    ['a string', 'ECONNREFUSED'],
    ['null', null],
  ])('is false for %s', (_name, error) => {
    expect(isDatabaseUnavailable(error)).toBe(false);
    expect(unavailableCodeOf(error)).toBeUndefined();
  });

  it.each(['timeout exceeded when trying to connect', 'Connection terminated due to connection timeout'])(
    'is true for the pg-pool timeout without a code, logged as POOL_TIMEOUT: %s',
    (message) => {
      expect(isDatabaseUnavailable(new Error(message))).toBe(true);
      expect(unavailableCodeOf(new Error(message))).toBe('POOL_TIMEOUT');
    },
  );

  it.each([
    ['another driver message', new Error('connect ECONNREFUSED 127.0.0.1:5432')],
    ['an unexpected disconnect', new Error('Connection terminated unexpectedly')],
    ['pg ending a client', new Error('Connection terminated')],
    ['different case', new Error('Timeout exceeded when trying to connect')],
    ['extra text', new Error('timeout exceeded when trying to connect.')],
    ['part of the message', new Error('Connection terminated due to connection')],
    ['the message as a string', 'timeout exceeded when trying to connect'],
    ['a plain object with the message', { message: 'timeout exceeded when trying to connect' }],
  ])('looks at no other message text: false for %s', (_name, error) => {
    expect(isDatabaseUnavailable(error)).toBe(false);
    expect(unavailableCodeOf(error)).toBeUndefined();
  });
});
