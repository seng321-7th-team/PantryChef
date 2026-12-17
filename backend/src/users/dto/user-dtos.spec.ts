import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProblemException } from '../../common/problem/problem-details';
import { ListUsersQueryDto } from './list-users-query.dto';
import { EMPTY_UPDATE_MESSAGE, toUserUpdate, UpdateUserDto } from './update-user.dto';
import { UserIdParamsDto } from './user-id-params.dto';

async function listQuery(query: Record<string, unknown>) {
  const dto = plainToInstance(ListUsersQueryDto, query);
  const errors = await validate(dto, { whitelist: true });
  return { dto, fields: errors.map((error) => error.property) };
}

describe('ListUsersQueryDto', () => {
  it('uses the contract defaults page 1 and size 20 and leaves the filters out', async () => {
    const { dto, fields } = await listQuery({});

    expect(fields).toEqual([]);
    expect(dto).toEqual({ page: 1, size: 20 });
  });

  it('accepts every role and the exact strings true and false', async () => {
    for (const role of ['WAITER', 'CHEF', 'MANAGER']) {
      expect((await listQuery({ role })).fields).toEqual([]);
    }
    expect((await listQuery({ active: 'true' })).dto.active).toBe(true);
    expect((await listQuery({ active: 'false' })).dto.active).toBe(false);
  });

  it.each([
    [{ role: 'ADMIN' }, 'role'],
    [{ role: 'waiter' }, 'role'],
    [{ active: 'yes' }, 'active'],
    [{ active: '1' }, 'active'],
    [{ page: '0' }, 'page'],
    [{ size: '101' }, 'size'],
    [{ size: '1.5' }, 'size'],
  ])('rejects %p on %s', async (query, field) => {
    expect((await listQuery(query)).fields).toEqual([field]);
  });
});

describe('UserIdParamsDto', () => {
  it('accepts a UUID of any version and rejects anything else', async () => {
    const valid = await validate(plainToInstance(UserIdParamsDto, { userId: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01' }));
    const invalid = await validate(plainToInstance(UserIdParamsDto, { userId: 'waiter01' }));

    expect(valid).toEqual([]);
    expect(invalid.map((error) => error.property)).toEqual(['userId']);
  });
});

describe('UpdateUserDto', () => {
  /** Validated with the body options of ContractValidationPipe. */
  async function fieldsOf(body: Record<string, unknown>): Promise<string[]> {
    const errors = await validate(plainToInstance(UpdateUserDto, body), { whitelist: true, forbidNonWhitelisted: true });
    return errors.map((error) => error.property);
  }

  it.each([
    [{ active: false }],
    [{ active: true }],
    [{ permissions: [] }],
    [{ permissions: ['ORDER_LATE_CANCEL'] }],
    [{ active: true, permissions: ['ORDER_LATE_CANCEL'] }],
    [{}],
  ])('accepts %p', async (body) => {
    expect(await fieldsOf(body)).toEqual([]);
  });

  it.each([
    [{ active: 'false' }, 'active'],
    [{ active: null }, 'active'],
    [{ active: 0 }, 'active'],
    [{ permissions: 'ORDER_LATE_CANCEL' }, 'permissions'],
    [{ permissions: null }, 'permissions'],
    [{ permissions: ['ORDER_DELETE'] }, 'permissions'],
    [{ permissions: ['ORDER_LATE_CANCEL', 'ORDER_LATE_CANCEL'] }, 'permissions'],
    [{ role: 'MANAGER' }, 'role'],
    [{ fullName: 'New Name' }, 'fullName'],
    [{ password: 'S3cure-Passw0rd' }, 'password'],
  ])('rejects %p on %s', async (body, field) => {
    expect(await fieldsOf(body)).toEqual([field]);
  });
});

describe('toUserUpdate', () => {
  it('keeps only the fields that were sent', () => {
    expect(toUserUpdate(Object.assign(new UpdateUserDto(), { active: false }))).toEqual({ active: false });
    expect(toUserUpdate(Object.assign(new UpdateUserDto(), { permissions: [] }))).toEqual({ permissions: [] });
  });

  it('rejects an empty body with 422 VALIDATION_FAILED on both fields', () => {
    let error: unknown;
    try {
      toUserUpdate(new UpdateUserDto());
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ProblemException);
    expect((error as ProblemException).toProblem()).toEqual({
      type: '/problems/validation-failed',
      title: 'Validation failed',
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'One or more fields are invalid.',
      errors: [
        { field: 'active', message: EMPTY_UPDATE_MESSAGE },
        { field: 'permissions', message: EMPTY_UPDATE_MESSAGE },
      ],
    });
  });
});
