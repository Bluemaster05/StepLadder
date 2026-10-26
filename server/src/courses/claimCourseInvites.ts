import { Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { CourseInvite } from './entities/course-invite.entity';
import { CourseMembership } from './entities/course-membership.entity';
import { User } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';

const logger = new Logger('CourseInvites');

/**
 * Turns the course invites for the user's email into memberships, then deletes them. Only
 * students join courses this way; for anyone else the invites are dropped. Safe to call
 * again: courses the user is already in are skipped.
 */
export async function claimCourseInvites(
  em: EntityManager,
  user: Pick<User, 'id' | 'email' | 'roles'>,
): Promise<number> {
  const invites = await em.find(CourseInvite, { email: user.email });
  if (invites.length === 0) {
    return 0;
  }

  let joined = 0;
  if (hasRole(user, Role.STUDENT)) {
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
      joined++;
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
  return joined;
}
