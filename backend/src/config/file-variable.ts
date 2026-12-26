import { readFileSync } from 'node:fs';

/**
 * Value of the variable `name`, or the content of the file named in `<name>_FILE` when the variable
 * is empty (the same convention as POSTGRES_PASSWORD_FILE). docker compose uses the files, so the
 * values it generates on the first start are never written in the repository (IR-05).
 * Returns an empty string when neither is set and throws when the file cannot be read.
 */
export function readVariableOrFile(raw: Record<string, unknown>, name: string): string {
  const value = raw[name];
  if (typeof value === 'string' && value.trim() !== '') {
    return value;
  }
  const file = raw[`${name}_FILE`];
  if (typeof file !== 'string' || file.trim() === '') {
    return '';
  }
  return readFileSync(file.trim(), 'utf8').trim();
}
