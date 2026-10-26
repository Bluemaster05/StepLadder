import { Test, TestingModule } from '@nestjs/testing';
import { type Request } from 'express';
import { vi } from 'vitest';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';

describe('UsersController', () => {
  let controller: UsersController;
  let service: UsersService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [UsersService],
    })
      // Mock the database and any services the test doesn't provide
      .useMocker(() => ({}))
      .compile();

    controller = module.get<UsersController>(UsersController);
    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('updatePassword', () => {
    const admin = { id: 100, email: 'admin@example.com', roles: [] };
    const requestWith = (cookies: Record<string, unknown>) =>
      ({ cookies }) as unknown as Request;

    it("passes on the admin's refresh token so their session can be kept", async () => {
      const spy = vi
        .spyOn(service, 'updatePassword')
        .mockResolvedValue(new User());
      await controller.updatePassword(
        100,
        { password: 'newpass1' },
        admin,
        requestWith({ refresh_token: 'raw-token' }),
      );
      expect(spy).toHaveBeenCalledWith(100, 'newpass1', admin, 'raw-token');
    });

    it('passes no token when the cookie is missing', async () => {
      const spy = vi
        .spyOn(service, 'updatePassword')
        .mockResolvedValue(new User());
      await controller.updatePassword(
        100,
        { password: 'newpass1' },
        admin,
        requestWith({}),
      );
      expect(spy).toHaveBeenCalledWith(100, 'newpass1', admin, undefined);
    });
  });
});
