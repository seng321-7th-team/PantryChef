import { Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import type { PageRequest } from './page';

/**
 * Query values arrive as text. Only plain digits become a number; anything else (`1.5`, `1e2`, an
 * empty or repeated parameter, a number JavaScript cannot hold exactly) stays as it is, so `IsInt`
 * rejects it.
 */
function toInteger({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return value;
  }
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
}

/** The shared `Page` and `Size` parameters of api/openapi.yaml, with their defaults. */
export class PageQueryDto implements PageRequest {
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Transform(toInteger)
  @IsInt()
  @Min(1)
  @Max(100)
  size: number = 20;
}
