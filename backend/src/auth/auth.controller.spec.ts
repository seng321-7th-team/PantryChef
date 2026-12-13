import { Reflector } from '@nestjs/core';
import { AuthController } from './auth.controller';
import type { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from './decorators';

// Status 200, Cache-Control: no-store and the guards are checked end to end in
// test/http-pipeline.spec.ts.
describe('AuthController', () => {
  const auth = { login: jest.fn(), currentUser: jest.fn() };
  const controller = new AuthController(auth as unknown as AuthService);
  const reflector = new Reflector();

  it('passes the credentials to AuthService.login', async () => {
    auth.login.mockResolvedValue({ accessToken: 't' });

    await expect(controller.login({ username: 'waiter01', password: 'S3cure-Passw0rd' })).resolves.toEqual({
      accessToken: 't',
    });
    expect(auth.login).toHaveBeenCalledWith('waiter01', 'S3cure-Passw0rd');
  });

  it('passes the authenticated user to AuthService.currentUser', async () => {
    const user = { id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01', role: 'CHEF' as const, permissions: [] };
    auth.currentUser.mockResolvedValue({ id: user.id });

    await expect(controller.me(user)).resolves.toEqual({ id: user.id });
    expect(auth.currentUser).toHaveBeenCalledWith(user);
  });

  it('makes only POST /auth/login public', () => {
    expect(reflector.get(IS_PUBLIC_KEY, AuthController.prototype.login)).toBe(true);
    expect(reflector.get(IS_PUBLIC_KEY, AuthController.prototype.me)).toBeUndefined();
    expect(reflector.get(IS_PUBLIC_KEY, AuthController)).toBeUndefined();
  });
});
