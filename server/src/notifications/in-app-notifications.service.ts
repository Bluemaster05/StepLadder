import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
import { stackOf } from '../logging/stackOf';
import { Notification } from './entities/notification.entity';
import { NotificationPreference } from './entities/notification-preference.entity';
import { NotificationSent } from './entities/notification-sent.entity';
import { courseMutes } from './courseMutes';
import { NotificationType, notificationTypeInfo } from './notificationTypes';
import type { InAppText } from './inAppMessages';
import {
  NotificationListDto,
  NotificationListQueryDto,
  UnreadNotificationCountDto,
} from './dto/notification.dto';

const DEFAULT_PAGE_SIZE = 20;
// An email and an in-app notification about the same thing are each recorded as sent
const IN_APP_KEY = 'in-app:';
const MAX_BODY = 300;

export interface InAppNotification extends InAppText {
  userId: number;
  courseId?: number;
  dueAt?: Date | null;
  /** A path in the client */
  link?: string;
  /** Names what it is about when it may only go out once, like NotificationSent.key */
  onceKey?: string;
}

/** Adds notifications in the caller's transaction. Everything else uses `deliver`. */
export async function saveInAppNotifications(
  em: EntityManager,
  type: NotificationType,
  notifications: InAppNotification[],
): Promise<Set<number>> {
  const userIds = [...new Set(notifications.map((n) => n.userId))];
  const keys = [
    ...new Set(
      notifications.flatMap(({ onceKey }) =>
        onceKey === undefined ? [] : [IN_APP_KEY + onceKey],
      ),
    ),
  ];
  const saved = await em.find(NotificationPreference, {
    user: { $in: userIds },
    type,
  });
  const sent =
    keys.length === 0
      ? []
      : await em.find(NotificationSent, {
          user: { $in: userIds },
          type,
          key: { $in: keys },
        });
  const choice = new Map(saved.map((p) => [p.user.id, p.inAppEnabled]));
  const wasSent = new Set(sent.map((s) => `${s.user.id} ${s.key}`));
  const { defaultEnabled, mutedWithCourse } = notificationTypeInfo(type);
  const courseIds = new Set(notifications.flatMap((n) => n.courseId ?? []));
  const muted = await courseMutes(
    em,
    userIds,
    mutedWithCourse ? [...courseIds] : [],
  );
  const wanted = notifications.filter(
    ({ userId, courseId, onceKey }) =>
      (choice.get(userId) ?? defaultEnabled) &&
      !(courseId !== undefined && muted.has(userId, courseId)) &&
      !(
        onceKey !== undefined &&
        wasSent.has(`${userId} ${IN_APP_KEY}${onceKey}`)
      ),
  );
  if (wanted.length === 0) return new Set<number>();

  const now = new Date();
  const once = wanted.flatMap(({ userId, onceKey }) =>
    onceKey === undefined
      ? []
      : [{ user: userId, type, key: IN_APP_KEY + onceKey, sentAt: now }],
  );
  if (once.length > 0) await em.insertMany(NotificationSent, once);
  await em.insertMany(
    Notification,
    wanted.map((n) => ({
      user: n.userId,
      type,
      course: n.courseId ?? null,
      title: n.title,
      body: n.body ? shorten(n.body) : null,
      dueAt: n.dueAt ?? null,
      link: n.link ?? null,
      createdAt: now,
    })),
  );
  return new Set(wanted.map((n) => n.userId));
}

/** The notifications in the app: adding them, and each user's own list. */
@Injectable()
export class InAppNotificationsService {
  private readonly logger = new Logger(InAppNotificationsService.name);

  constructor(private readonly em: EntityManager) {}

  /**
   * Adds notifications to their users' lists, leaving out users who turned `type` off or
   * muted the course, and ones with a `onceKey` that already went. Returns the ids of the
   * users who got one.
   */
  async deliver(
    type: NotificationType,
    notifications: InAppNotification[],
  ): Promise<Set<number>> {
    if (notifications.length === 0) return new Set();
    // One transaction, so none is recorded as sent without being in the list
    const save = () =>
      this.em
        .fork()
        .transactional((em) => saveInAppNotifications(em, type, notifications));
    try {
      return await save();
    } catch (err) {
      // Another process sent one of these at the same moment. Now its record is there to see
      if (!(err instanceof UniqueConstraintViolationException)) throw err;
      return await save();
    }
  }

  /** The same for a side task: a failure is logged, and nobody got one. */
  async tryDeliver(
    type: NotificationType,
    notifications: InAppNotification[],
  ): Promise<Set<number>> {
    try {
      return await this.deliver(type, notifications);
    } catch (err) {
      this.logger.error(`Could not add ${type} notifications`, stackOf(err));
      return new Set();
    }
  }

  /** The user's notifications, newest first. */
  async list(
    userId: number,
    { before, unreadOnly, limit = DEFAULT_PAGE_SIZE }: NotificationListQueryDto,
  ): Promise<NotificationListDto> {
    const rows = await this.em.find(
      Notification,
      {
        user: userId,
        ...(before !== undefined && { id: { $lt: before } }),
        ...(unreadOnly && { readAt: null }),
      },
      { populate: ['course'], orderBy: { id: 'desc' }, limit: limit + 1 },
    );
    const page = rows.slice(0, limit);
    return {
      items: page.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body ?? null,
        courseTitle: n.course?.title ?? null,
        dueAt: n.dueAt ?? null,
        link: n.link ?? null,
        isRead: !!n.readAt,
        createdAt: n.createdAt,
      })),
      nextBefore: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  async unreadCount(userId: number): Promise<UnreadNotificationCountDto> {
    const count = await this.em.count(Notification, {
      user: userId,
      readAt: null,
    });
    const [newest] = await this.em.find(
      Notification,
      { user: userId },
      { fields: ['id'], orderBy: { id: 'desc' }, limit: 1 },
    );
    return { count, newestId: newest?.id ?? null };
  }

  /** Marks one of the user's notifications as read. Reading it again changes nothing. */
  async markRead(userId: number, id: number): Promise<void> {
    const own = { id, user: userId };
    const changed = await this.em.nativeUpdate(
      Notification,
      { ...own, readAt: null },
      { readAt: new Date() },
    );
    if (changed === 0 && (await this.em.count(Notification, own)) === 0) {
      throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(userId: number): Promise<void> {
    await this.em.nativeUpdate(
      Notification,
      { user: userId, readAt: null },
      { readAt: new Date() },
    );
  }
}

function shorten(text: string): string {
  return text.length <= MAX_BODY ? text : `${text.slice(0, MAX_BODY - 1)}…`;
}
