import { join } from 'node:path';
import { readAppVersion } from './app-version';

describe('readAppVersion', () => {
  it('reads the version from backend/package.json by default', () => {
    expect(readAppVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('returns "unknown" when package.json cannot be read', () => {
    expect(readAppVersion(join(__dirname, 'does-not-exist.json'))).toBe('unknown');
  });
});
