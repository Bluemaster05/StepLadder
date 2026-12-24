import { describe, expect, it } from 'vitest';
import { apiFailure } from './apiFailure';
import { getApiErrorMessage, SERVER_UNREACHABLE_MESSAGE } from './errorMessage';

describe('apiFailure', () => {
  it('joins validation message arrays with newlines', () => {
    const res = apiFailure(
      {
        statusCode: 400,
        message: ['Title must be 50 characters or fewer.', 'Due date must be a valid date.'],
      },
      'Failed to create assignment'
    );

    expect(res).toEqual({
      success: false,
      data: null,
      error: {
        message: 'Title must be 50 characters or fewer.\nDue date must be a valid date.',
        code: '400',
      },
    });
  });

  it('handles unreachable server responses without a statusCode', () => {
    const res = apiFailure(
      { message: SERVER_UNREACHABLE_MESSAGE },
      'Failed to create assignment'
    );

    expect(res).toEqual({
      success: false,
      data: null,
      error: {
        message: SERVER_UNREACHABLE_MESSAGE,
        code: '0',
      },
    });
  });

  it('uses the fallback message and optional fallback status code when body is missing', () => {
    expect(apiFailure(undefined, 'Could not save', 502)).toEqual({
      success: false,
      data: null,
      error: {
        message: 'Could not save',
        code: '502',
      },
    });
  });

  it('ignores blank strings in message arrays and falls back cleanly', () => {
    expect(apiFailure({ statusCode: 400, message: ['   ', ''] }, 'Fallback')).toEqual({
      success: false,
      data: null,
      error: {
        message: 'Fallback',
        code: '400',
      },
    });
  });
});

describe('getApiErrorMessage', () => {
  it('returns string messages or joins array messages', () => {
    expect(getApiErrorMessage({ message: 'Not found' }, 'Fallback')).toBe('Not found');
    expect(getApiErrorMessage({ message: ['One.', 'Two.'] }, 'Fallback')).toBe('One. Two.');
    expect(getApiErrorMessage({ message: '   ' }, 'Fallback')).toBe('Fallback');
  });
});
