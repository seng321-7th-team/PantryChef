import type { Response } from 'express';
import { HealthController } from './health.controller';
import type { Health, HealthService } from './health.service';

function controllerReturning(health: Health) {
  const service = { check: jest.fn().mockResolvedValue(health) };
  const response = { status: jest.fn() };
  return {
    controller: new HealthController(service as unknown as HealthService),
    response: response as unknown as Response,
    status: response.status,
  };
}

const base = { version: '0.1.0', checkedAt: '2026-12-01T10:00:00.000Z' };

describe('HealthController', () => {
  it('returns 200 and the Health body when UP', async () => {
    const health: Health = { ...base, status: 'UP', database: 'UP' };
    const { controller, response, status } = controllerReturning(health);

    await expect(controller.getHealth(response)).resolves.toEqual(health);
    expect(status).toHaveBeenCalledWith(200);
  });

  it('returns 503 and the Health body when DOWN', async () => {
    const health: Health = { ...base, status: 'DOWN', database: 'DOWN' };
    const { controller, response, status } = controllerReturning(health);

    await expect(controller.getHealth(response)).resolves.toEqual(health);
    expect(status).toHaveBeenCalledWith(503);
  });
});
