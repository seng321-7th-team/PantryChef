import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Version from backend/package.json. The relative path is the same from
 * src/common (tests, ts-jest) and dist/common (build output).
 */
export function readAppVersion(packageJsonPath = join(__dirname, '..', '..', 'package.json')): string {
  try {
    const { version } = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version?: unknown };
    return typeof version === 'string' ? version : 'unknown';
  } catch {
    return 'unknown';
  }
}
