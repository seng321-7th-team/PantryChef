import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import { createValidationPipe } from '../../common/validation/validation';
import { ListOrdersQueryDto } from './list-orders-query.dto';

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';

/** Runs the global pipe exactly as Nest does for `@Query() query: ListOrdersQueryDto`. */
function parse(query: Record<string, unknown>): Promise<ListOrdersQueryDto> {
  return createValidationPipe().transform(query, { type: 'query', metatype: ListOrdersQueryDto }) as Promise<ListOrdersQueryDto>;
}

/** The `errors[].field` list of the expected `400 VALIDATION_FAILED`. */
async function invalidFields(query: Record<string, unknown>): Promise<string[]> {
  const error = await parse(query).then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ProblemException);
  const problem = error as ProblemException;
  expect(problem.getStatus()).toBe(400);
  expect(problem.code).toBe(ErrorCode.VALIDATION_FAILED);
  return [...new Set((problem.problemOptions.errors ?? []).map((fieldError) => fieldError.field))];
}

describe('ListOrdersQueryDto', () => {
  it('applies the contract defaults: page 1, size 20, sort -createdAt, every status', async () => {
    const query = await parse({});

    expect(query).toBeInstanceOf(ListOrdersQueryDto);
    expect(query).toEqual({ page: 1, size: 20, sort: '-createdAt' });
    expect(query.status).toBeUndefined();
  });

  it('converts page and size from text', async () => {
    await expect(parse({ page: '3', size: '100' })).resolves.toMatchObject({ page: 3, size: 100 });
    await expect(parse({ page: '1', size: '1' })).resolves.toMatchObject({ page: 1, size: 1 });
  });

  describe('status', () => {
    it('turns a single value into a list', async () => {
      await expect(parse({ status: 'PENDING' })).resolves.toMatchObject({ status: ['PENDING'] });
    });

    it('accepts the repeated parameter', async () => {
      const query = await parse({ status: ['PENDING', 'PREPARING', 'READY', 'CANCELLED'] });
      expect(query.status).toEqual(['PENDING', 'PREPARING', 'READY', 'CANCELLED']);
    });

    it.each([
      ['a repeated value (uniqueItems)', ['PENDING', 'PENDING']],
      ['an unknown status', 'DELIVERED'],
      ['an unknown status among valid ones', ['PENDING', 'DONE']],
      ['an empty value', ''],
      ['a lower-case status', 'pending'],
    ])('rejects %s', async (_name, status) => {
      expect(await invalidFields({ status })).toEqual(['status']);
    });
  });

  describe('page and size', () => {
    it.each([
      [{ size: '0' }, 'size'],
      [{ size: '101' }, 'size'],
      [{ size: '1.5' }, 'size'],
      [{ size: 'ten' }, 'size'],
      [{ size: '' }, 'size'],
      [{ size: '1e2' }, 'size'],
      [{ page: '0' }, 'page'],
      [{ page: '-1' }, 'page'],
      [{ page: ['1', '2'] }, 'page'],
    ])('rejects %p', async (query, field) => {
      expect(await invalidFields(query)).toEqual([field]);
    });

    it('names every invalid parameter', async () => {
      expect((await invalidFields({ page: '0', size: '101', sort: 'name' })).sort()).toEqual(['page', 'size', 'sort']);
    });
  });

  describe('sort', () => {
    it.each(['createdAt', '-createdAt'])('accepts %s', async (sort) => {
      await expect(parse({ sort })).resolves.toMatchObject({ sort });
    });

    it.each(['name', '+createdAt', 'created_at'])('rejects %s', async (sort) => {
      expect(await invalidFields({ sort })).toEqual(['sort']);
    });
  });

  describe('createdBy', () => {
    it('accepts a UUID', async () => {
      await expect(parse({ createdBy: USER_ID })).resolves.toMatchObject({ createdBy: USER_ID });
    });

    it.each(['42', 'waiter01', `${USER_ID}x`])('rejects %s', async (createdBy) => {
      expect(await invalidFields({ createdBy })).toEqual(['createdBy']);
    });
  });

  describe('from and to', () => {
    it('accepts RFC 3339 date-times and passes them on in UTC', async () => {
      const query = await parse({ from: '2026-12-01T12:00:00+03:00', to: '2026-12-02T09:00:00.123456Z' });

      expect(query.from).toBe('2026-12-01T09:00:00Z');
      expect(query.to).toBe('2026-12-02T09:00:00.123456Z');
    });

    it('accepts from later than to; the page is simply empty (K11)', async () => {
      await expect(parse({ from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' })).resolves.toMatchObject({
        from: '2026-12-02T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
      });
    });

    it.each([
      '2026-12-01',
      '2026-12-01T09:00:00',
      '2026-12-01 09:00',
      '2026-02-30T00:00:00Z',
      '2026-12-01T24:00:00Z',
      'yesterday',
      '1764579600',
    ])('rejects %s', async (value) => {
      expect(await invalidFields({ from: value, to: value })).toEqual(['from', 'to']);
    });
  });

  it('drops parameters that the contract does not declare', async () => {
    const query = await parse({ page: '2', expand: 'items', createdAfter: 'x', limit: '5' });

    expect(query).toEqual({ page: 2, size: 20, sort: '-createdAt' });
    expect(query).not.toHaveProperty('expand');
  });
});
