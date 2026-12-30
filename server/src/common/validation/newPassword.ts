import { applyDecorators } from '@nestjs/common';
import { IsString, MinLength, ValidateBy } from 'class-validator';
import { MaxLength } from './validationDecorators';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/** What people trying one password on every account start with, of 8 characters or more. */
const COMMON_PASSWORDS = new Set([
  '00000000',
  '11111111',
  '12341234',
  '12345678',
  '123456789',
  '1234567890',
  '123123123',
  '1q2w3e4r',
  '1q2w3e4r5t',
  '1qaz2wsx',
  '87654321',
  '88888888',
  'aa123456',
  'abcd1234',
  'abc12345',
  'administrator',
  'asdfghjk',
  'asdfghjkl',
  'baseball',
  'changeme',
  'computer',
  'football',
  'iloveyou',
  'letmein1',
  'p@ssw0rd',
  'passw0rd',
  'password',
  'password!',
  'password1',
  'password1!',
  'password12',
  'password123',
  'password1234',
  'princess',
  'q1w2e3r4',
  'qwer1234',
  'qwerty12',
  'qwerty123',
  'qwertyui',
  'qwertyuiop',
  'stepladder',
  'student1',
  'student123',
  'sunshine',
  'superman',
  'teacher1',
  'teacher123',
  'trustno1',
  'welcome1',
  'welcome123',
]);

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase());
}

/**
 * A password someone is choosing. Not for one they are signing in with, which may be from
 * before these rules.
 */
export function IsNewPassword(): PropertyDecorator {
  return applyDecorators(
    ValidateBy({
      name: 'isNotCommonPassword',
      validator: {
        validate: (value) =>
          typeof value !== 'string' || !isCommonPassword(value),
        defaultMessage: () =>
          'This password is too common. Choose a stronger password.',
      },
    }),
    // Bounds the hashing work an oversized body can cause
    MaxLength(MAX_PASSWORD_LENGTH),
    MinLength(MIN_PASSWORD_LENGTH),
    IsString(),
  );
}
