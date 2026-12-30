import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EntityManager,
  UniqueConstraintViolationException,
  wrap,
} from '@mikro-orm/postgresql';
import { raw, type EntityData } from '@mikro-orm/core';
import { isEmail } from 'class-validator';
import { CreateCourseDto } from './dto/create-course.dto';
import { CourseResponseDto } from './dto/course-response.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Course } from './entities/course.entity';
import { CreateCourseMemberDto } from './dto/create-course-member.dto';
import { UsersService } from '../users/users.service';
import { CourseMembership } from './entities/course-membership.entity';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { CourseRole } from './enums/course-role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { hasRole, Role } from '../users/enums/role.enum';
import { byName, fullNameSql, User } from '../users/entities/user.entity';
import { CourseInvite } from './entities/course-invite.entity';
import { SignUpDomainsService } from '../sign-up/sign-up-domains.service';
import { CourseVisit } from './entities/course-visit.entity';
import { CourseMute } from '../notifications/entities/course-mute.entity';
import { CourseInviteStatus } from './enums/course-invite-status.enum';
import { CourseInviteResultDto } from './dto/course-invite-result.dto';
import { EventNotificationsService } from '../notifications/event-notifications.service';
import { AccountEmailsService } from '../auth/account-emails.service';
import { containing } from '../common/functions/containing';
import { normalizeEmail } from '../common/functions/normalizeEmail';
import { orderByLastVisit } from './orderByLastVisit';
import { CourseMemberCountsDto } from './dto/course-member-counts.dto';
import { PlatformCourseTotalsDto } from './dto/platform-course-totals.dto';
import { StudentCandidatesDto } from './dto/student-candidates.dto';
import { assertCourseNotArchived } from './archivedCourse';

const MAX_STUDENT_CANDIDATES = 20;

@Injectable()
export class CoursesService {
  constructor(
    private readonly em: EntityManager,
    private readonly UsersService: UsersService,
    private readonly accountEmails: AccountEmailsService,
    private readonly signUpDomains: SignUpDomainsService,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  private toDto(course: Course, role?: CourseRole): CourseResponseDto {
    const teacher: unknown = course.teacher;
    let teacherId = 0;
    if (typeof teacher === 'number') {
      teacherId = teacher;
    } else if (
      typeof teacher === 'object' &&
      teacher !== null &&
      'id' in teacher
    ) {
      const id = teacher.id;
      if (typeof id === 'number') {
        teacherId = id;
      }
    }

    return {
      id: course.id,
      title: course.title,
      sequence_number: course.sequence_number,
      semester: course.semester,
      year: course.year,
      createdAt: course.createdAt!,
      updatedAt: course.updatedAt!,
      archivedAt: course.archivedAt ?? null,
      teacher_id: teacherId,
      role,
    };
  }

  async findCourseEntity(
    id: number,
    user: JwtPayload,
  ): Promise<{ course: Course; role?: CourseRole }> {
    if (hasRole(user, Role.TEACHER)) {
      const course = await this.em.findOne(
        Course,
        { id, teacher: { id: user.id } },
        { populate: ['teacher'] },
      );
      if (!course) {
        throw new NotFoundException(`Course with id ${id} not found`);
      }
      return { course, role: CourseRole.TEACHER };
    }

    if (hasRole(user, Role.PLATFORM_ADMIN)) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }

    const membership = await this.em.findOne(
      CourseMembership,
      { course: { id }, user: { id: user.id } },
      { populate: ['course', 'course.teacher'] },
    );

    if (!membership) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }

    const role =
      membership.role === CourseMembershipRole.TEACHING_ASSISTANT
        ? CourseRole.TEACHING_ASSISTANT
        : CourseRole.STUDENT;

    return { course: membership.course, role };
  }

  async create(
    createCourseDto: CreateCourseDto,
    user: JwtPayload,
  ): Promise<CourseResponseDto> {
    const teacher = this.em.getReference(User, user.id);
    const course = this.em.create(Course, {
      ...createCourseDto,
      teacher,
    });
    this.em.persist(course);
    await this.em.flush();
    return this.toDto(course, CourseRole.TEACHER);
  }

  /**
   * The user's courses, most recently opened first. Archived courses are left out, unless
   * `archived` is true: then only archived courses are returned, in no set order.
   */
  async findAll(
    user: JwtPayload,
    archived = false,
  ): Promise<CourseResponseDto[]> {
    const archivedAt = archived ? { $ne: null } : null;

    if (hasRole(user, Role.TEACHER)) {
      const courses = await this.em.find(
        Course,
        { teacher: { id: user.id }, archivedAt },
        { populate: ['teacher'] },
      );
      const ordered = archived
        ? courses
        : await orderByLastVisit(this.em, user.id, courses, (course) => ({
            id: course.id,
            addedAt: course.createdAt!,
          }));
      return ordered.map((course) => this.toDto(course, CourseRole.TEACHER));
    }

    if (hasRole(user, Role.PLATFORM_ADMIN)) {
      return [];
    }

    const memberships = await this.em.find(
      CourseMembership,
      { user: { id: user.id }, course: { archivedAt } },
      { populate: ['course', 'course.teacher'] },
    );

    const ordered = archived
      ? memberships
      : await orderByLastVisit(this.em, user.id, memberships, (m) => ({
          id: m.course.id,
          addedAt: m.createdAt,
        }));
    return ordered.map((m) => {
      const role =
        m.role === CourseMembershipRole.TEACHING_ASSISTANT
          ? CourseRole.TEACHING_ASSISTANT
          : CourseRole.STUDENT;
      return this.toDto(m.course, role);
    });
  }

  /** How many archived courses the user has, without loading them. */
  async countArchived(user: JwtPayload): Promise<number> {
    const archivedAt = { $ne: null };
    if (hasRole(user, Role.TEACHER)) {
      return await this.em.count(Course, { teacher: user.id, archivedAt });
    }
    return await this.em.count(CourseMembership, {
      user: user.id,
      course: { archivedAt },
    });
  }

  /** Counts across every course, archived ones included, for the admin dashboard. */
  async getPlatformTotals(): Promise<PlatformCourseTotalsDto> {
    const [
      activeCourses,
      archivedCourses,
      visibleAssignments,
      hiddenAssignments,
      studentEnrollments,
      teachingAssistantEnrollments,
    ] = await Promise.all([
      this.em.count(Course, { archivedAt: null }),
      this.em.count(Course, { archivedAt: { $ne: null } }),
      this.em.count(Assignment, { visableToStudents: true }),
      this.em.count(Assignment, { visableToStudents: false }),
      this.em.count(CourseMembership, { role: CourseMembershipRole.STUDENT }),
      this.em.count(CourseMembership, {
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      }),
    ]);
    return {
      activeCourses,
      archivedCourses,
      visibleAssignments,
      hiddenAssignments,
      studentEnrollments,
      teachingAssistantEnrollments,
    };
  }

  /**
   * Students matching the search who aren't in the course yet, for enrolling them. Only
   * the first few: a teacher narrows the search rather than reading every account.
   */
  async findStudentCandidates(
    courseId: number,
    search: string,
    user: JwtPayload,
  ): Promise<StudentCandidatesDto> {
    await this.findCourseEntity(courseId, user);
    const pattern = containing(search);
    const students = await this.em.find(
      User,
      {
        roles: { $contains: [Role.STUDENT] },
        courseMemberships: { $none: { course: courseId } },
        $or: [
          { email: { $ilike: pattern } },
          { [raw(fullNameSql)]: { $ilike: pattern } },
        ],
      },
      {
        orderBy: [...byName(), { id: 'asc' }],
        limit: MAX_STUDENT_CANDIDATES + 1,
      },
    );
    return {
      items: students
        .slice(0, MAX_STUDENT_CANDIDATES)
        .map(({ id, email, firstName, lastName }) => ({
          id,
          email,
          firstName,
          lastName,
        })),
      hasMore: students.length > MAX_STUDENT_CANDIDATES,
    };
  }

  async findOne(id: number, user: JwtPayload): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    return this.toDto(course, role);
  }

  /** Notes that the user opened the course just now, for the order of their course lists. */
  async recordVisit(id: number, user: JwtPayload): Promise<void> {
    // 404s unless it is one of their courses
    await this.findCourseEntity(id, user);
    await this.em.upsert(
      CourseVisit,
      { user: user.id, course: id, visitedAt: new Date() },
      { onConflictFields: ['user', 'course'] },
    );
  }

  /** Whether the user muted the course's notifications. */
  async isMuted(id: number, user: JwtPayload): Promise<boolean> {
    await this.findCourseEntity(id, user);
    const own = { user: user.id, course: id };
    return (await this.em.count(CourseMute, own)) > 0;
  }

  /** Mutes or unmutes the course for the user only. */
  async setMuted(id: number, muted: boolean, user: JwtPayload): Promise<void> {
    await this.findCourseEntity(id, user);
    const own = { user: user.id, course: id };
    if (muted) {
      await this.em.upsert(
        CourseMute,
        { ...own, createdAt: new Date() },
        { onConflictFields: ['user', 'course'], onConflictAction: 'ignore' },
      );
    } else {
      await this.em.nativeDelete(CourseMute, own);
    }
  }

  async findAllMembers(id: number, user: JwtPayload) {
    const { role } = await this.findCourseEntity(id, user);

    if (role !== CourseRole.TEACHER && role !== CourseRole.TEACHING_ASSISTANT) {
      throw new ForbiddenException(
        'You do not have permission to view members of this course',
      );
    }

    const course = await this.em.findOne(
      Course,
      { id },
      { populate: ['memberships', 'memberships.user'] },
    );
    if (!course) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }
    return course.memberships.getItems();
  }

  /** How many students and TAs each course has. A course with neither is left out. */
  async memberCounts(
    courseIds: number[],
  ): Promise<Map<number, CourseMemberCountsDto>> {
    if (courseIds.length === 0) return new Map();
    const rows = await this.em.execute<
      (CourseMemberCountsDto & { course_id: number })[]
    >(
      `select "course_id",
        count(*) filter (where "role" = '${CourseMembershipRole.STUDENT}')::int as "students",
        count(*) filter (where "role" = '${CourseMembershipRole.TEACHING_ASSISTANT}')::int as "teachingAssistants"
      from "course_membership" where "course_id" in (${courseIds.map(() => '?').join(', ')})
      group by "course_id"`,
      courseIds,
    );
    return new Map(
      rows.map(({ course_id, students, teachingAssistants }) => [
        course_id,
        { students, teachingAssistants },
      ]),
    );
  }

  /** One course's counts, for its teacher and TAs. */
  async countMembers(
    id: number,
    user: JwtPayload,
  ): Promise<CourseMemberCountsDto> {
    const { role } = await this.findCourseEntity(id, user);
    if (role !== CourseRole.TEACHER && role !== CourseRole.TEACHING_ASSISTANT) {
      throw new ForbiddenException(
        'You do not have permission to view members of this course',
      );
    }
    const counts = await this.memberCounts([id]);
    return counts.get(id) ?? { students: 0, teachingAssistants: 0 };
  }

  async findOneMember(membershipId: number, user: JwtPayload) {
    const membership = await this.em.findOne(
      CourseMembership,
      { id: membershipId },
      { populate: ['user', 'course'] },
    );
    if (!membership) {
      throw new NotFoundException(`Membership not found`);
    }
    await this.findCourseEntity(membership.course.id, user);
    return membership;
  }

  async addMember(
    courseId: number,
    createCourseMember: CreateCourseMemberDto,
    user: JwtPayload,
  ) {
    const { course } = await this.findCourseEntity(courseId, user);
    assertCourseNotArchived(course);
    const UserEntity = await this.UsersService.findOne(
      createCourseMember.userId,
    );

    if (hasRole(UserEntity, Role.PLATFORM_ADMIN)) {
      throw new ConflictException(
        'Platform admins cannot be assigned to course memberships',
      );
    }
    // The answer holds the account, so this would show a teacher anyone's
    if (!hasRole(UserEntity, Role.STUDENT)) {
      throw new ConflictException(
        'Only student accounts can be added to a course',
      );
    }

    const existingMembership = await this.em.findOne(CourseMembership, {
      course: { id: courseId },
      user: { id: createCourseMember.userId },
    });
    if (existingMembership) {
      throw new ConflictException(
        `User with id ${createCourseMember.userId} is already a member of course with id ${courseId}`,
      );
    }

    const membership = this.em.create(CourseMembership, {
      course,
      user: UserEntity,
      role: createCourseMember.role,
    });
    try {
      await this.em.persist(membership).flush();
    } catch (error) {
      if (error instanceof UniqueConstraintViolationException) {
        throw new ConflictException(
          `User with id ${createCourseMember.userId} is already a member of course with id ${courseId}`,
        );
      }
      throw error;
    }
    await this.eventNotifications.notifyCourseAdded(
      createCourseMember.userId,
      courseId,
      membership.role,
    );
    return membership;
  }

  async updateMember(
    membershipId: number,
    role: CourseMembershipRole,
    user: JwtPayload,
  ) {
    const membership = await this.findOneMember(membershipId, user);
    assertCourseNotArchived(membership.course);
    const isChange = membership.role !== role;
    wrap(membership).assign({ role });
    await this.em.flush();
    if (isChange) {
      await this.eventNotifications.notifyCourseRoleChanged(
        membership.user.id,
        membership.course.id,
        role,
      );
    }
    return membership;
  }

  async removeMember(membershipId: number, user: JwtPayload) {
    const membership = await this.findOneMember(membershipId, user);
    assertCourseNotArchived(membership.course);
    await this.em.remove(membership).flush();
    return membership;
  }

  async findAllInvites(id: number, user: JwtPayload) {
    const { role } = await this.findCourseEntity(id, user);
    if (role !== CourseRole.TEACHER && role !== CourseRole.TEACHING_ASSISTANT) {
      throw new ForbiddenException(
        'You do not have permission to view invites for this course',
      );
    }
    return await this.em.find(
      CourseInvite,
      { course: id },
      { orderBy: { email: 'asc' } },
    );
  }

  /**
   * Invites each email to the course, to join as a student when an account is made with it.
   * Emails that already have an account are refused: those students are added directly.
   * Each newly invited email is sent a link to make an account.
   */
  async inviteByEmail(
    courseId: number,
    emails: string[],
    user: JwtPayload,
  ): Promise<CourseInviteResultDto[]> {
    const { course } = await this.findCourseEntity(courseId, user);
    assertCourseNotArchived(course);

    // The first time each email appears, normalized; repeats in the same list are dropped
    const entries = new Map<string, string>();
    for (const raw of emails) {
      const email = normalizeEmail(raw);
      if (email && !entries.has(email)) {
        entries.set(email, raw.trim());
      }
    }
    const valid = new Set(
      [...entries.keys()].filter(
        (email) => email.length <= 255 && isEmail(email),
      ),
    );

    const refused = await this.signUpDomains.refused([...valid]);
    const [users, invites] = await Promise.all([
      this.em.find(User, { email: { $in: [...valid] } }, { fields: ['email'] }),
      this.em.find(
        CourseInvite,
        { course: courseId, email: { $in: [...valid] } },
        { fields: ['email'] },
      ),
    ]);
    const hasAccount = new Set(users.map((u) => u.email));
    const invited = new Set(invites.map((i) => i.email));
    const inviter = this.em.getReference(User, user.id);
    const newlyInvited: string[] = [];

    const results = [...entries].map(([email, sent]) => {
      let status: CourseInviteStatus;
      if (!valid.has(email)) {
        status = CourseInviteStatus.INVALID;
      } else if (hasAccount.has(email)) {
        status = CourseInviteStatus.HAS_ACCOUNT;
      } else if (invited.has(email)) {
        status = CourseInviteStatus.ALREADY_INVITED;
      } else if (refused.has(email)) {
        status = CourseInviteStatus.DOMAIN_NOT_ALLOWED;
      } else {
        status = CourseInviteStatus.INVITED;
        this.em.create(CourseInvite, { course, email, invitedBy: inviter });
        newlyInvited.push(email);
      }
      return { email: sent, status };
    });

    try {
      await this.em.flush();
    } catch (err) {
      // Another request invited one of these emails between the check and the save
      if (err instanceof UniqueConstraintViolationException) {
        throw new ConflictException(
          'Some of these emails were just invited by another request. Reload and try again.',
        );
      }
      throw err;
    }

    if (newlyInvited.length > 0) {
      const teacher = await this.em.findOne(User, { id: user.id });
      await this.accountEmails.sendCourseInvites(
        newlyInvited,
        course.title,
        teacher?.fullName ?? null,
      );
    }
    return results;
  }

  async removeInvite(inviteId: number, user: JwtPayload) {
    const invite = await this.em.findOne(CourseInvite, { id: inviteId });
    if (!invite) {
      throw new NotFoundException('Invite not found');
    }
    // 404s unless this is the teacher's own course
    const { course } = await this.findCourseEntity(invite.course.id, user);
    assertCourseNotArchived(course);
    await this.em.remove(invite).flush();
    return invite;
  }

  async update(
    id: number,
    updateCourseDto: UpdateCourseDto,
    user: JwtPayload,
  ): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    assertCourseNotArchived(course);
    // Only the fields that were sent: the DTO also holds the others, as undefined
    const changes: EntityData<Course> = {};
    const { title, sequence_number, semester, year } = updateCourseDto;
    if (title !== undefined) changes.title = title;
    if (sequence_number !== undefined)
      changes.sequence_number = sequence_number;
    if (semester !== undefined) changes.semester = semester;
    if (year !== undefined) changes.year = year;
    wrap(course).assign(changes);
    await this.em.flush();
    return this.toDto(course, role);
  }

  /** Archives the teacher's course, or brings it back when `archived` is false. */
  async setArchived(
    id: number,
    archived: boolean,
    user: JwtPayload,
  ): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    if (role !== CourseRole.TEACHER) {
      throw new ForbiddenException(
        'Only the teacher of this course can archive it',
      );
    }
    if (archived && !course.archivedAt) {
      course.archivedAt = new Date();
    } else if (!archived) {
      course.archivedAt = null;
    }
    await this.em.flush();
    return this.toDto(course, role);
  }

  async remove(id: number, user: JwtPayload): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    assertCourseNotArchived(course);
    try {
      this.em.remove(course);
      await this.em.flush();
      return this.toDto(course, role);
    } catch {
      throw new ConflictException(
        `Course with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
