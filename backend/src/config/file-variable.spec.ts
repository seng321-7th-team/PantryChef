import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readVariableOrFile } from './file-variable';

describe('readVariableOrFile', () => {
  let folder: string;
  let file: string;

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'pantrychef-variable-'));
    file = join(folder, 'value');
    writeFileSync(file, 'from-file\n');
  });

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('returns the variable unchanged when it is set', () => {
    expect(readVariableOrFile({ SECRET: ' from-env ' }, 'SECRET')).toBe(' from-env ');
  });

  it('prefers the variable over the file', () => {
    expect(readVariableOrFile({ SECRET: 'from-env', SECRET_FILE: file }, 'SECRET')).toBe('from-env');
  });

  it.each([undefined, '', '  '])('reads the file without its line break when the variable is %p', (value) => {
    expect(readVariableOrFile({ SECRET: value, SECRET_FILE: file }, 'SECRET')).toBe('from-file');
  });

  it.each([undefined, '', '  '])('returns an empty string when the file name is %p too', (value) => {
    expect(readVariableOrFile({ SECRET_FILE: value }, 'SECRET')).toBe('');
  });

  it('throws when the file does not exist', () => {
    expect(() => readVariableOrFile({ SECRET_FILE: join(folder, 'missing') }, 'SECRET')).toThrow(/ENOENT/);
  });
});
