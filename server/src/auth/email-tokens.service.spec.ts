import { BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { EmailTokensService, EMAIL_TOKEN_TTL_MS } from './email-tokens.service';
import { EmailToken, EmailTokenPurpose } from './entities/email-token.entity';
import { User } from '../users/entities/user.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

const sha256 = (token: string) =>
  crypto.createHash('sha256').update(token).digest('hex');

describe('EmailTokensService', () => {
  let em: MockEntityManager;
  let service: EmailTokensService;
  const user = Object.assign(new User(), { id: 7, email: 'ada@example.com' });
  const now = new Date('2026-12-21T12:00:00Z');

  beforeEach(() => {
    em = createMockEntityManager();
    service = new EmailTokensService(asEntityManager(em));
  });

  describe('create', () => {
    it('stores only a hash of the token, expiring by purpose', async () => {
      const token = await service.create(
        user,
        EmailTokenPurpose.RESET_PASSWORD,
        {
          now,
        },
      );

      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(em.create).toHaveBeenCalledWith(EmailToken, {
        user,
        purpose: EmailTokenPurpose.RESET_PASSWORD,
        tokenHash: sha256(token),
        newEmail: null,
        expiresAt: new Date(
          now.getTime() + EMAIL_TOKEN_TTL_MS[EmailTokenPurpose.RESET_PASSWORD],
        ),
      });
      expect(JSON.stringify(em.create.mock.calls)).not.toContain(token);
      expect(em.flush).toHaveBeenCalled();
    });

    it("drops the user's older unused links of the same purpose, and expired ones", async () => {
      await service.create(user, EmailTokenPurpose.VERIFY_EMAIL, { now });
      expect(em.nativeDelete).toHaveBeenCalledWith(EmailToken, {
        user: 7,
        $or: [
          { purpose: EmailTokenPurpose.VERIFY_EMAIL, usedAt: null },
          { expiresAt: { $lt: now } },
        ],
      });
    });

    it('gives each link a different token', async () => {
      const a = await service.create(user, EmailTokenPurpose.VERIFY_EMAIL);
      const b = await service.create(user, EmailTokenPurpose.VERIFY_EMAIL);
      expect(a).not.toBe(b);
    });
  });

  describe('consume', () => {
    const stored = (overrides: Partial<EmailToken> = {}) =>
      Object.assign(new EmailToken(), {
        id: 1,
        user,
        purpose: EmailTokenPurpose.RESET_PASSWORD,
        tokenHash: sha256('raw'),
        expiresAt: new Date(now.getTime() + 60_000),
        usedAt: null,
        ...overrides,
      });

    it('marks a good link used and returns it with its user', async () => {
      const token = stored();
      em.findOne.mockResolvedValue(token);

      await expect(
        service.consume(
          asEntityManager(em),
          'raw',
          [EmailTokenPurpose.RESET_PASSWORD],
          now,
        ),
      ).resolves.toBe(token);
      expect(em.findOne).toHaveBeenCalledWith(
        EmailToken,
        { tokenHash: sha256('raw') },
        expect.objectContaining({ lockMode: expect.anything() as unknown }),
      );
      expect(token.usedAt).toBe(now);
      expect(em.populate).toHaveBeenCalledWith(token, ['user']);
    });

    it.each([
      ['unknown', null],
      ['used', stored({ usedAt: new Date(0) })],
      ['expired', stored({ expiresAt: now })],
      [
        'for something else',
        stored({ purpose: EmailTokenPurpose.VERIFY_EMAIL }),
      ],
    ])('refuses a link that is %s', async (_label, token) => {
      em.findOne.mockResolvedValue(token);
      await expect(
        service.consume(
          asEntityManager(em),
          'raw',
          [EmailTokenPurpose.RESET_PASSWORD],
          now,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('reports a link sent in the last minute', async () => {
    em.count.mockResolvedValue(1);
    await expect(
      service.sentRecently(7, EmailTokenPurpose.VERIFY_EMAIL, now),
    ).resolves.toBe(true);
    expect(em.count).toHaveBeenCalledWith(EmailToken, {
      user: 7,
      purpose: EmailTokenPurpose.VERIFY_EMAIL,
      createdAt: { $gt: new Date(now.getTime() - 60_000) },
    });
  });
});
