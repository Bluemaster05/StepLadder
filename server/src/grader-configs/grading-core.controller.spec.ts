import { describe, it, expect } from 'vitest';
import { Reflector } from '@nestjs/core';
import { GRADING_CORE_VERSION } from '@stepladder/grading-core';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { GradingCoreController } from './grading-core.controller';

describe('GradingCoreController', () => {
  const controller = new GradingCoreController();

  it('returns the grading core version', () => {
    expect(controller.version()).toEqual({ version: GRADING_CORE_VERSION });
  });

  it('is public, so the desktop app can check it before signing in', () => {
    const isPublic = new Reflector().get<boolean>(
      IS_PUBLIC_KEY,
      Object.getOwnPropertyDescriptor(
        GradingCoreController.prototype,
        'version',
      )?.value as () => unknown,
    );
    expect(isPublic).toBe(true);
  });
});
