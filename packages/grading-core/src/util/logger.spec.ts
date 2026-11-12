import { describe, it, expect, afterEach, vi } from 'vitest';
import { captureLogs } from '../test-utils/captureLogs';
import { getLogger, resetLoggerFactory, setLoggerFactory } from './logger';

describe('logger', () => {
  afterEach(() => {
    resetLoggerFactory();
    vi.restoreAllMocks();
  });

  it('writes to the console until a factory is set', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const logger = getLogger('Spec');

    logger.warn('careful');
    logger.error('broke', 'stack here');

    expect(warn).toHaveBeenCalledWith('[Spec]', 'careful');
    expect(error).toHaveBeenCalledWith('[Spec]', 'broke', '\n', 'stack here');
  });

  it('uses a factory set after the logger was made', () => {
    const logger = getLogger('Early');
    const target = captureLogs();
    const factory = vi.fn(() => target);
    setLoggerFactory(factory);

    logger.log('hello');
    logger.debug('details');

    expect(factory).toHaveBeenCalledWith('Early');
    expect(target.log).toHaveBeenCalledWith('hello');
    expect(target.debug).toHaveBeenCalledWith('details');
  });

  it('passes a stack only when there is one, as Nest expects', () => {
    const target = captureLogs();
    const logger = getLogger('Spec');

    logger.error('no stack');
    logger.error('with stack', 'at x');

    expect(target.error.mock.calls).toEqual([
      ['no stack'],
      ['with stack', 'at x'],
    ]);
  });
});
