import { hangingKysely, reachableKysely, unreachableKysely } from '../../test/support/fake-kysely';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
  it('is reachable when SELECT 1 succeeds', async () => {
    await expect(new DatabaseService(reachableKysely()).isReachable()).resolves.toBe(true);
  });

  it('is not reachable when the connection fails, and does not throw', async () => {
    await expect(new DatabaseService(unreachableKysely()).isReachable()).resolves.toBe(false);
  });

  it('is not reachable when the database does not answer within the timeout', async () => {
    await expect(new DatabaseService(hangingKysely()).isReachable(20)).resolves.toBe(false);
  });

  it('closes the pool on application shutdown', async () => {
    const db = reachableKysely();
    const destroy = jest.spyOn(db, 'destroy');

    await new DatabaseService(db).onApplicationShutdown();

    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
