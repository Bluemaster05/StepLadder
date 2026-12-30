import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
import { MailSettingsService } from '../mail/mail-settings.service';
import { SignUpDomainDto, SignUpSettingsDto } from './dto/sign-up-domain.dto';
import { SignUpDomain } from './entities/sign-up-domain.entity';
import { domainOf, normalizeDomain, signUpRulesEnforced } from './signUpRules';

/** Keeps the list short enough to show whole. */
export const MAX_SIGN_UP_DOMAINS = 100;

/** Which email domains people may sign up with. */
@Injectable()
export class SignUpDomainsService {
  constructor(
    private readonly em: EntityManager,
    private readonly mailSettings: MailSettingsService,
  ) {}

  async settings(): Promise<SignUpSettingsDto> {
    const mail = await this.mailSettings.resolve();
    return {
      enforced: signUpRulesEnforced(),
      mailConfigured: mail.graph !== null || mail.host !== null,
      domains: await this.em.find(
        SignUpDomain,
        {},
        { orderBy: { domain: 'asc' } },
      ),
    };
  }

  async add(value: string): Promise<SignUpDomainDto> {
    const domain = normalizeDomain(value);
    if (!domain) {
      throw new BadRequestException(
        'Enter a valid domain, such as example.edu.',
      );
    }
    if ((await this.em.count(SignUpDomain)) >= MAX_SIGN_UP_DOMAINS) {
      throw new ConflictException(
        `You can allow at most ${MAX_SIGN_UP_DOMAINS} domains.`,
      );
    }
    const created = this.em.create(SignUpDomain, { domain });
    try {
      await this.em.persist(created).flush();
    } catch (err) {
      if (err instanceof UniqueConstraintViolationException) {
        throw new ConflictException(`${domain} is already allowed.`);
      }
      throw err;
    }
    return created;
  }

  async remove(id: number): Promise<void> {
    if ((await this.em.nativeDelete(SignUpDomain, { id })) === 0) {
      throw new NotFoundException('Domain not found');
    }
  }

  /** The emails that may not sign up here. With no domains allowed, that is all of them. */
  async refused(emails: string[]): Promise<Set<string>> {
    if (!signUpRulesEnforced() || emails.length === 0) return new Set();
    const rows = await this.em.find(SignUpDomain, {
      domain: { $in: [...new Set(emails.map(domainOf))] },
    });
    const allowed = new Set(rows.map((row) => row.domain));
    return new Set(emails.filter((email) => !allowed.has(domainOf(email))));
  }

  /** Throws 400 for an email that may not sign up here. */
  async assertAllowed(email: string): Promise<void> {
    if ((await this.refused([email])).size > 0) {
      throw new BadRequestException(
        'This email domain is not allowed. Use an approved school email address.',
      );
    }
  }
}
