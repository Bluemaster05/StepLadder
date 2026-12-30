import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { pageOf } from '../common/dto/page.dto';
import { User } from '../users/entities/user.entity';
import {
  CreateUserFeedbackDto,
  UserFeedbackDto,
  UserFeedbackListResponseDto,
  UserFeedbackQueryDto,
} from './dto/user-feedback.dto';
import { UserFeedback } from './entities/user-feedback.entity';
import { FeedbackType } from './enums/feedbackType.enum';
import { EventNotificationsService } from '../notifications/event-notifications.service';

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
  constructor(
    private readonly em: EntityManager,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  async create(userId: number, dto: CreateUserFeedbackDto): Promise<void> {
    const feedback = this.em.create(UserFeedback, {
      type: dto.type,
      message: dto.message,
      user: this.em.getReference(User, userId),
    });
    await this.em.persist(feedback).flush();
    await this.eventNotifications.notifyUserFeedback(userId, dto.message);
  }

  /** Newest first. */
  async list(
    query: UserFeedbackQueryDto,
  ): Promise<UserFeedbackListResponseDto> {
    const countOf = (type: FeedbackType) =>
      this.em.count(UserFeedback, { type });

    const [bugReports, featureRequests, suggestions, other] = await Promise.all(
      [
        countOf(FeedbackType.BUG_REPORT),
        countOf(FeedbackType.FEATURE_REQUEST),
        countOf(FeedbackType.SUGGESTION),
        countOf(FeedbackType.OTHER),
      ],
    );

    const counts = {
      all: bugReports + featureRequests + suggestions + other,
      BUG_REPORT: bugReports,
      FEATURE_REQUEST: featureRequests,
      SUGGESTION: suggestions,
      OTHER: other,
    };
    const { info, offset } = pageOf(query, counts[query.type ?? 'all']);
    const items = await this.em.find(
      UserFeedback,
      query.type ? { type: query.type } : {},
      {
        populate: ['user'],
        orderBy: { id: 'desc' },
        limit: info.pageSize,
        offset,
      },
    );
    return { ...info, items: items.map(toDto), counts };
  }

  async remove(id: number): Promise<void> {
    const deleted = await this.em.nativeDelete(UserFeedback, { id });
    if (deleted === 0) {
      throw new NotFoundException('Feedback not found');
    }
  }
}
