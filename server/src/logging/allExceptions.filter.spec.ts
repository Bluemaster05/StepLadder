import { BadRequestException } from '@nestjs/common';
import { toErrorResponse } from './allExceptions.filter';

const pgError = (code: string) =>
  Object.assign(new Error('driver text'), { code });

describe('toErrorResponse', () => {
  it.each(['22021', '22003', '22007', '22P02'])(
    'answers Postgres data error %s with a 400 that hides the driver text',
    (code) => {
      const { status, body } = toErrorResponse(pgError(code));
      expect(status).toBe(400);
      expect(JSON.stringify(body)).not.toContain('driver text');
    },
  );

  it('finds the code on the cause of a wrapped error', () => {
    const err = new Error('wrapped', { cause: pgError('22003') });
    expect(toErrorResponse(err).status).toBe(400);
  });

  it('keeps other database errors a 500', () => {
    expect(toErrorResponse(pgError('42P01')).status).toBe(500);
  });

  it('leaves a written message alone', () => {
    expect(toErrorResponse(new BadRequestException('Why')).body).toMatchObject({
      message: 'Why',
    });
  });
});
