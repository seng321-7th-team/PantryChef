import type { DatabaseService } from '../database/database.service';
import { HealthService } from './health.service';

function serviceWithDatabase(reachable: boolean): HealthService {
  const database = { isReachable: jest.fn().mockResolvedValue(reachable) };
  return new HealthService(database as unknown as DatabaseService);
}

const NOW = new Date('2026-12-01T10:00:00.000Z');

describe('HealthService', () => {
  it('reports UP when the database is reachable', async () => {
    await expect(serviceWithDatabase(true).check(() => NOW)).resolves.toEqual({
      status: 'UP',
      database: 'UP',
      version: expect.stringMatching(/^\d+\.\d+\.\d+/),
      checkedAt: '2026-12-01T10:00:00.000Z',
    });
  });

  it('reports DOWN when the database is not reachable', async () => {
    await expect(serviceWithDatabase(false).check(() => NOW)).resolves.toMatchObject({
      status: 'DOWN',
      database: 'DOWN',
    });
  });

  it('uses the current time by default', async () => {
    const before = Date.now();
    const { checkedAt } = await serviceWithDatabase(true).check();
    expect(Date.parse(checkedAt)).toBeGreaterThanOrEqual(before);
  });
});
