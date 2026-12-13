import type { ConfigService } from '@nestjs/config';
import type { JwtModuleOptions } from '@nestjs/jwt';
import { isStrongJwtSecret, MIN_JWT_SECRET_BYTES, type EnvironmentVariables } from '../config/environment';

/** The only algorithm used to sign and accepted when verifying access tokens (ADR-006). */
export const JWT_ALGORITHM = 'HS256';

export class JwtSecretMissingError extends Error {
  constructor() {
    super(
      `JWT_SECRET is not configured (at least ${MIN_JWT_SECRET_BYTES} bytes); ` +
        'the API cannot sign or verify access tokens.',
    );
    this.name = 'JwtSecretMissingError';
  }
}

/**
 * Options for JwtModule.registerAsync. The key comes only from the validated
 * JWT_SECRET; there is no default key. validateEnvironment already stops the API
 * without it, and this check keeps it that way if the factory is ever reused.
 */
export function jwtModuleOptions(config: ConfigService<EnvironmentVariables, true>): JwtModuleOptions {
  const secret: unknown = config.get('JWT_SECRET', { infer: true });
  if (typeof secret !== 'string' || secret.trim() === '' || !isStrongJwtSecret(secret.trim())) {
    throw new JwtSecretMissingError();
  }
  return {
    secret,
    signOptions: { algorithm: JWT_ALGORITHM },
    verifyOptions: { algorithms: [JWT_ALGORITHM] },
  };
}
