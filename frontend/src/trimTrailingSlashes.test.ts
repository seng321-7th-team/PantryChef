import { describe, expect, it } from 'vitest';
import { parseRoute } from './navigation/routes';
import { trimTrailingSlashes } from './trimTrailingSlashes';

describe('trimTrailingSlashes', () => {
  it.each([
    ['', ''],
    ['/', ''],
    ['///', ''],
    ['/v1', '/v1'],
    ['/v1/', '/v1'],
    ['/v1///', '/v1'],
    ['/a//b/', '/a//b'],
    ['https://example.test/v1/', 'https://example.test/v1'],
  ])('turns %j into %j', (value, expected) => {
    expect(trimTrailingSlashes(value)).toBe(expected);
  });
});

describe('parseRoute with trailing slashes', () => {
  it.each(['', '#', '#/', '#///'])('reads %j as the role choice', (hash) => {
    expect(parseRoute(hash)).toEqual({ kind: 'role-select' });
  });

  it('reads a page path the same with and without trailing slashes', () => {
    expect(parseRoute('#/manager/inventory//')).toEqual(parseRoute('#/manager/inventory'));
    expect(parseRoute('#/manager/inventory')).toMatchObject({ kind: 'page' });
  });
});
