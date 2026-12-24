import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { User } from '../users/entities/user.entity';
import {
  CreateUserFeedbackDto,
  UserFeedbackDto,
  UserFeedbackListResponseDto,
  UserFeedbackQueryDto,
} from './dto/user-feedback.dto';
import { UserFeedback } from './entities/user-feedback.entity';
import { FeedbackType } from './enums/feedbackType.enum';

const DEFAULT_PAGE_SIZE = 25;

function toDto(feedback: UserFeedback): UserFeedbackDto {
  const { id, type, message, user, createdAt } = feedback;
  return {
    id,
    type,
    message,
    user: user
      ? {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
        }
      : null,
    createdAt,
  };
}

@Injectable()
export class UserFeedbackService {
  constructor(private readonly em: EntityManager) {}

  async create(userId: number, dto: CreateUserFeedbackDto): Promise<void> {
    const feedback = this.em.create(UserFeedback, {
      type: dto.type,
      message: dto.message,
      user: this.em.getReference(User, userId),
    });
    await this.em.persist(feedback).flush();
  }

  /** Newest first. */
  async list(
    query: UserFeedbackQueryDto,
  ): Promise<UserFeedbackListResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const countOf = (type: FeedbackType) =>
      this.em.count(UserFeedback, { type });

    const [items, bugReports, featureRequests, suggestions, other] =
      await Promise.all([
        this.em.find(UserFeedback, query.type ? { type: query.type } : {}, {
          populate: ['user'],
          orderBy: { id: 'desc' },
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
        countOf(FeedbackType.BUG_REPORT),
        countOf(FeedbackType.FEATURE_REQUEST),
        countOf(FeedbackType.SUGGESTION),
        countOf(FeedbackType.OTHER),
      ]);

    const counts = {
      all: bugReports + featureRequests + suggestions + other,
      BUG_REPORT: bugReports,
      FEATURE_REQUEST: featureRequests,
      SUGGESTION: suggestions,
      OTHER: other,
    };
    const total = counts[query.type ?? 'all'];
    return {
      items: items.map(toDto),
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      counts,
    };
  }
}
