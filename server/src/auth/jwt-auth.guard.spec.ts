import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

describe('JwtAuthGuard', () => {
  const handler = () => undefined;
  class FakeController {}
  const context = {
    getHandler: () => handler,
    getClass: () => FakeController,
  } as unknown as ExecutionContext;

  // The passport AuthGuard('jwt') prototype that `super.canActivate` resolves to
  const proto: unknown = Reflect.getPrototypeOf(JwtAuthGuard.prototype);
  const hasCanActivate = (
    value: unknown,
  ): value is { canActivate: (ctx: ExecutionContext) => unknown } =>
    typeof value === 'object' && value !== null && 'canActivate' in value;
  if (!hasCanActivate(proto)) throw new Error('AuthGuard prototype not found');
  const parentProto = proto;

  let reflector: Reflector;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new JwtAuthGuard(reflector);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns true for @Public routes without running passport', () => {
    const getMeta = vi
      .spyOn(reflector, 'getAllAndOverride')
      .mockReturnValue(true);
    const superCanActivate = vi.spyOn(parentProto, 'canActivate');

    expect(guard.canActivate(context)).toBe(true);
    expect(getMeta).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
      handler,
      FakeController,
    ]);
    expect(superCanActivate).not.toHaveBeenCalled();
  });

  it.each([undefined, false])(
    'delegates to the passport jwt guard when isPublic is %s',
    (isPublic) => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(isPublic);
      const superCanActivate = vi
        .spyOn(parentProto, 'canActivate')
        .mockReturnValue('delegated');

      expect(guard.canActivate(context)).toBe('delegated');
      expect(superCanActivate).toHaveBeenCalledWith(context);
    },
  );

  it('propagates rejections from the passport guard', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    vi.spyOn(parentProto, 'canActivate').mockRejectedValue(
      new Error('Unauthorized'),
    );

    await expect(guard.canActivate(context)).rejects.toThrow('Unauthorized');
  });
});
