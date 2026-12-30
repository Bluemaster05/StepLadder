import { Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { CourseInvite } from './entities/course-invite.entity';
import { CourseMembership } from './entities/course-membership.entity';
import { User } from '../users/entities/user.entity';
import { courseMemberPath } from '../notifications/clientPaths';
import {
  saveInAppNotifications,
  type InAppNotification,
} from '../notifications/in-app-notifications.service';
import { inAppMessages } from '../notifications/inAppMessages';
import { NotificationType } from '../notifications/notificationTypes';
import { hasRole, Role } from '../users/enums/role.enum';

const logger = new Logger('CourseInvites');

/**
 * Turns the course invites for the user's email into memberships, then deletes them. Safe to
 * call again: courses the user is already in are skipped. The user is notified in the app of
 * each course they join.
 *
 * Only students join courses this way, and only once they have verified their email:
 * otherwise anyone could sign up with an invited student's email and get into the course.
 * Anyone else's invites are left alone, so an email given to a staff account by mistake
 * doesn't lose them, unless `dropIfNotStudent` is set (a new account made as staff, which
 * the invites were never meant for).
 */
export async function claimCourseInvites(
  em: EntityManager,
  user: Pick<User, 'id' | 'email' | 'roles' | 'emailVerifiedAt'>,
  { dropIfNotStudent = false } = {},
): Promise<number> {
  const isStudent = hasRole(user, Role.STUDENT);
  if (isStudent ? !user.emailVerifiedAt : !dropIfNotStudent) {
    return 0;
  }
  // Archived courses are read-only, so their invites stay untouched while archived
  const invites = await em.find(
    CourseInvite,
    { email: user.email, course: { archivedAt: null } },
    { populate: ['course'] },
  );
  if (invites.length === 0) {
    return 0;
  }

  const joined: InAppNotification[] = [];
  if (isStudent) {
    const existing = await em.find(CourseMembership, {
      user: user.id,
      course: { $in: invites.map((invite) => invite.course.id) },
    });
    const enrolled = new Set(existing.map((m) => m.course.id));
    for (const invite of invites) {
      if (enrolled.has(invite.course.id)) {
        continue;
      }
      em.create(CourseMembership, {
        course: invite.course,
        user: em.getReference(User, user.id),
        role: invite.role,
      });
      joined.push({
        ...inAppMessages.courseAdded(invite.course.title, invite.role),
        userId: user.id,
        courseId: invite.course.id,
        link: courseMemberPath(invite.course.id, invite.role),
      });
    }
  } else {
    logger.log(
      `Dropped ${invites.length} course invite(s) for ${user.email}: the account is not a student`,
    );
  }

  for (const invite of invites) {
    em.remove(invite);
  }
  await em.flush();
  if (joined.length > 0) {
    await saveInAppNotifications(em, NotificationType.COURSE_ADDED, joined);
  }
  return joined.length;
}
