import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsPositive,
  IsUUID,
  ValidateNested,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';

/** `RecipeLineInput` in api/openapi.yaml. */
export class RecipeLineInputDto {
  @IsUUID('all')
  ingredientId!: string;

  /** Quantity per single portion, in the ingredient's unit. */
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  quantity!: number;
}

/**
 * Index pairs `[repeat, first]` of lines whose `ingredientId` already appeared, compared
 * without case (PostgreSQL stores a UUID in one form, so `ABC…` and `abc…` are the same).
 */
export function repeatedIngredientLines(lines: readonly unknown[]): Array<[number, number]> {
  const firstIndex = new Map<string, number>();
  const repeats: Array<[number, number]> = [];
  lines.forEach((line, index) => {
    const id = (line as { ingredientId?: unknown } | null)?.ingredientId;
    if (typeof id !== 'string') {
      return;
    }
    const key = id.toLowerCase();
    const first = firstIndex.get(key);
    if (first === undefined) {
      firstIndex.set(key, index);
    } else {
      repeats.push([index, first]);
    }
  });
  return repeats;
}

export function repeatedIngredientMessage(repeats: Array<[number, number]>): string {
  const pairs = repeats.map(([index, first]) => `lines[${index}] repeats lines[${first}]`).join(', ');
  return `each ingredientId may appear only once (${pairs})`;
}

/** `lines` must not use an ingredient twice (`RecipeInput` in api/openapi.yaml). */
function UniqueIngredientIds(): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'uniqueIngredientIds',
      target: target.constructor,
      propertyName: propertyName as string,
      validator: {
        validate: (value: unknown) => !Array.isArray(value) || repeatedIngredientLines(value).length === 0,
        defaultMessage: (args?: ValidationArguments) =>
          repeatedIngredientMessage(repeatedIngredientLines(args?.value as unknown[])),
      },
    });
  };
}

/**
 * `RecipeInput` in api/openapi.yaml: the body of `PUT /recipes/{menuItemId}` and the `recipe`
 * of `POST /menu-items`. An empty `lines` or a repeated `ingredientId` is
 * `422 VALIDATION_FAILED` with `field: lines` (`recipe.lines` when nested).
 *
 * When nested, mark the field with `@IsDefined()` next to `@ValidateNested()` and
 * `@Type(() => RecipeInputDto)`: ValidateNested alone lets a missing `recipe` through.
 */
export class RecipeInputDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RecipeLineInputDto)
  @UniqueIngredientIds()
  lines!: RecipeLineInputDto[];
}
