import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListUsersQueryDto } from './list-users-query.dto';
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
