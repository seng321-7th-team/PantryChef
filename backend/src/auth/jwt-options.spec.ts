import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/environment';
import { JwtSecretMissingError, jwtModuleOptions } from './jwt-options';

function configWith(values: Partial<Record<keyof EnvironmentVariables, unknown>>) {
  const get = jest.fn((key: keyof EnvironmentVariables) => values[key]);
  return { config: { get } as unknown as ConfigService<EnvironmentVariables, true>, get };
}

describe('jwtModuleOptions', () => {
  it('signs and verifies with HS256 only, using JWT_SECRET from ConfigService', () => {
    const secret = 'x'.repeat(48);
    const { config, get } = configWith({ JWT_SECRET: secret });

    expect(jwtModuleOptions(config)).toEqual({
      secret,
      signOptions: { algorithm: 'HS256' },
      verifyOptions: { algorithms: ['HS256'] },
    });
    expect(get).toHaveBeenCalledWith('JWT_SECRET', { infer: true });
  });

  it.each([
    ['an empty string', ''],
    ['blank', '   '],
    ['undefined', undefined],
    ['null', null],
    ['shorter than 32 bytes', 'x'.repeat(31)],
    ['not a string', 42],
  ])('throws instead of falling back to another key when JWT_SECRET is %s', (_name, value) => {
    const { config } = configWith({ JWT_SECRET: value });

    expect(() => jwtModuleOptions(config)).toThrow(JwtSecretMissingError);
  });

  it('does not put the value in the error message', () => {
    const { config } = configWith({ JWT_SECRET: 'short-secret' });

    expect(() => jwtModuleOptions(config)).toThrow(/^JWT_SECRET is not configured/);
    expect(() => jwtModuleOptions(config)).not.toThrow(/short-secret/);
  });
});
