import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { pageOf } from '../common/dto/page.dto';
import { containing } from '../common/functions/containing';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { assertCourseNotArchived } from '../courses/archivedCourse';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { stackOf } from '../logging/stackOf';
import { Step } from '../steps/entities/step.entity';
import { StepGradePolicyEnum } from '../steps/enums/stepGradePolicy.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { fullNameSql } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';
import { countedAttempts } from './countedAttempts';
import {
  CreateSimilarityFlagDto,
  SimilarityCompareFileQueryDto,
  SimilarityCompareQueryDto,
  SimilarityGroupsQueryDto,
  UpdateSimilarityGroupStatusDto,
} from './dto/similarity-query.dto';
import {
  SimilarityComparisonDto,
  SimilarityFileComparisonDto,
  SimilarityGroupDto,
  SimilarityGroupsDto,
  SimilarityMemberDto,
  SimilarityStudentDto,
  SimilaritySummaryDto,
  SimilarityUpdateResultDto,
  SolutionSimilarityDto,
  SolutionSimilarityFlagDto,
} from './dto/similarity.dto';
import {
  type Boilerplate,
  compareFiles,
  pairFiles,
  scorePair,
  wrapProse,
} from './engine/compareSubmissions';
import { extractContent } from './engine/extractContent';
import { fingerprint } from './engine/fingerprint';
import {
  DEFAULT_BOILERPLATE_PERCENT,
  DEFAULT_THRESHOLD_PERCENT,
} from './engine/limits';
import { boilerplateCutoff, NO_HASH_LIMIT } from './engine/scoreStep';
import { fromBytes } from './engine/sortedHashes';
import { SimilarityFlag } from './entities/similarity-flag.entity';
import { SimilarityFlagSourceEnum } from './enums/similarityFlagSource.enum';
import { SimilarityFlagStatusEnum } from './enums/similarityFlagStatus.enum';
import { SimilarityMatchTypeEnum } from './enums/similarityMatchType.enum';
import { SimilarityWarningEnum } from './enums/similarityWarning.enum';
import { lockStepFlags, regroupFlags } from './flagStore';
import { SimilarityQueueService } from './similarity-queue.service';

const FLAGS_PER_SOLUTION = 10;

// Pairs that belong together share a group id; a flag on one student is its own group
const GROUP_KEY = `coalesce(f."group_id", -f."id")`;

type Timestamp = Date | string;
const toIso = (value: Timestamp) => new Date(value).toISOString();
const marks = (values: readonly unknown[]) => values.map(() => '?').join(', ');

/** What the user may do in the course a step or assignment belongs to. */
interface StaffAccess {
  assignmentId: number;
  /** False for everyone once the course is archived. */
  canResolve: boolean;
  isArchived: boolean;
}

interface MemberRow {
  submission_id: number;
  solution_id: number;
  step_id: number;
  student_id: number;
  student_name: string;
  student_email: string;
  created_at: Timestamp;
  grade: number | null;
  content: string | null;
}

interface FlagRow {
  id: number;
  step_id: number;
  group_key: number;
  solution_a_id: number;
  solution_b_id: number | null;
  submission_a_id: number;
  submission_b_id: number | null;
  source: SimilarityFlagSourceEnum;
  match_type: SimilarityMatchTypeEnum;
  score: number | null;
  note: string | null;
  flagged_by_id: number | null;
  flagged_by_name: string | null;
  reviewed_by_name: string | null;
  reviewed_at: Timestamp | null;
  created_at: Timestamp;
}

/**
 * Similarity flags for the course's teacher and TAs. Every method checks that first: like
 * other course content, it is closed to everyone else, platform admins included.
 */
@Injectable()
export class SimilarityService {
  private readonly logger = new Logger(SimilarityService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly similarityQueue: SimilarityQueueService,
  ) {}

  /** Throws unless the user teaches or TAs the course that `where` leads to. */
  private async staffAccess(
    user: JwtPayload,
    where: 'a."id" = ?' | 'st."id" = ?',
    id: number,
  ): Promise<StaffAccess> {
    const [row] = await this.em.execute<
      {
        assignment_id: number;
        teacher_id: number;
        archived_at: Timestamp | null;
        allow_ta: boolean;
        is_ta: boolean;
      }[]
    >(
      `select a."id" as "assignment_id", c."teacher_id", c."archived_at",
        a."allow_ta_similarity_resolution" as "allow_ta",
        exists (select 1 from "course_membership" m where m."course_id" = c."id"
          and m."user_id" = ? and m."role" = ?) as "is_ta"
      from "assignment" a
      join "course" c on c."id" = a."course_id"
      left join "step" st on st."assignment_id" = a."id"
      where ${where} limit 1`,
      [user.id, CourseMembershipRole.TEACHING_ASSISTANT, id],
    );
    if (!row) throw new NotFoundException('Not found');
    const isTeacher = hasRole(user, Role.TEACHER) && row.teacher_id === user.id;
    if (!isTeacher && !row.is_ta) {
      throw new ForbiddenException(
        'You do not have permission to access this resource',
      );
    }
    return {
      assignmentId: row.assignment_id,
      canResolve: row.archived_at === null && (isTeacher || row.allow_ta),
      isArchived: row.archived_at !== null,
    };
  }

  /** The same for a change to a step's flags, which an archived course doesn't take. */
  private async staffWriteAccess(
    user: JwtPayload,
    stepId: number,
  ): Promise<StaffAccess> {
    const access = await this.staffAccess(user, 'st."id" = ?', stepId);
    if (access.isArchived) assertCourseNotArchived({ archivedAt: new Date() });
    return access;
  }

  private async assertCanResolve(user: JwtPayload, stepId: number) {
    const { canResolve } = await this.staffWriteAccess(user, stepId);
    if (!canResolve) {
      throw new ForbiddenException(
        'Only the instructor can confirm or dismiss flags on this assignment.',
      );
    }
  }

  // --- Lists ---

  /** How much there is to review on each step, and how its last scan went. */
  async summary(
    user: JwtPayload,
    assignmentId: number,
  ): Promise<SimilaritySummaryDto> {
    const { canResolve, isArchived } = await this.staffAccess(
      user,
      'a."id" = ?',
      assignmentId,
    );
    const rows = await this.em.execute<
      {
        id: number;
        order: number;
        title: string | null;
        enabled: boolean;
        type: SubmissionTypeEnum;
        boilerplate_percent: number | null;
        open_count: number;
        scanned_at: Timestamp | null;
        student_count: number;
        partial_count: number;
        mostly_shared_count: number;
        applied_threshold: number;
        warning: SimilarityWarningEnum | null;
      }[]
    >(
      `select st."id", st."order", st."title", st."similarity_check_enabled" as "enabled",
        t."type", st."similarity_boilerplate_percent" as "boilerplate_percent",
        (select count(distinct ${GROUP_KEY})::int from "similarity_flag" f
          where f."step_id" = st."id" and f."status" = ?) as "open_count",
        s."scanned_at", s."student_count", s."partial_count", s."mostly_shared_count",
        s."applied_threshold", s."warning"
      from "step" st
      join "submission_type" t on t."id" = st."submission_type_id"
      left join "similarity_step_state" s on s."step_id" = st."id"
      where st."assignment_id" = ? order by st."order", st."id"`,
      [SimilarityFlagStatusEnum.OPEN, assignmentId],
    );
    const steps = rows.map((row) => {
      const boilerplatePercent =
        row.boilerplate_percent ?? DEFAULT_BOILERPLATE_PERCENT;
      return {
        stepId: row.id,
        stepOrder: row.order,
        stepTitle: row.title,
        isChecked: row.enabled && row.type !== SubmissionTypeEnum.None,
        openCount: row.open_count,
        scan:
          row.scanned_at !== null
            ? {
                scannedAt: toIso(row.scanned_at),
                studentCount: row.student_count,
                partialCount: row.partial_count,
                // Fewer than this can't have hidden their work from each other as starter code
                mostlySharedCount:
                  row.mostly_shared_count >
                  boilerplateCutoff(row.student_count, boilerplatePercent)
                    ? row.mostly_shared_count
                    : 0,
                boilerplatePercent,
                appliedThreshold:
                  row.applied_threshold ?? DEFAULT_THRESHOLD_PERCENT,
                warning: row.warning,
              }
            : null,
      };
    });
    return {
      openCount: steps.reduce((sum, step) => sum + step.openCount, 0),
      canResolve,
      isArchived,
      steps,
    };
  }

  /** Groups of similar work a page at a time: staff's own flags first, then the most alike. */
  async groups(
    user: JwtPayload,
    assignmentId: number,
    query: SimilarityGroupsQueryDto,
  ): Promise<SimilarityGroupsDto> {
    const access = await this.staffAccess(user, 'a."id" = ?', assignmentId);
    const status = query.status ?? SimilarityFlagStatusEnum.OPEN;
    const clauses = ['st."assignment_id" = ?', 'f."status" = ?'];
    const params: unknown[] = [assignmentId, status];
    if (query.stepId) {
      clauses.push('f."step_id" = ?');
      params.push(query.stepId);
    }
    const having: string[] = [];
    const havingParams: unknown[] = [];
    if (query.source === SimilarityFlagSourceEnum.MANUAL) {
      having.push('bool_or(f."source" = ?)');
      havingParams.push(SimilarityFlagSourceEnum.MANUAL);
    } else if (query.source === SimilarityFlagSourceEnum.AUTO) {
      having.push('not bool_and(f."source" = ?)');
      havingParams.push(SimilarityFlagSourceEnum.MANUAL);
    }
    const search = query.search?.trim();
    if (search) {
      having.push(
        `bool_or(f."solution_a_id" in (select "id" from "found") or f."solution_b_id" in (select "id" from "found"))`,
      );
    }
    const pattern = containing(search ?? '');
    const found = search
      ? {
          sql: `"found" as materialized (
            select sol."id" from "solution" sol
            join "step" st on st."id" = sol."step_id"
            join "user" u on u."id" = sol."user_id"
            where st."assignment_id" = ? and (u."email" ilike ? or ${fullNameSql('u')} ilike ?)
          ),`,
          params: [assignmentId, pattern, pattern],
        }
      : { sql: '', params: [] };
    const grouped = `with ${found.sql} "grouped" as (
        select f."step_id", ${GROUP_KEY} as "group_key", max(f."score") as "top_score",
          max(f."id") as "last_id"
        from "similarity_flag" f join "step" st on st."id" = f."step_id"
        where ${clauses.join(' and ')}
        group by f."step_id", ${GROUP_KEY}
        ${having.length > 0 ? `having ${having.join(' and ')}` : ''}
      )`;
    const allParams = [...found.params, ...params, ...havingParams];

    const [{ total }] = await this.em.execute<{ total: number }[]>(
      `${grouped} select count(*)::int as "total" from "grouped"`,
      allParams,
    );
    const { info, offset } = pageOf(query, total);
    const page = await this.em.execute<
      { step_id: number; group_key: number }[]
    >(
      `${grouped} select "step_id", "group_key" from "grouped"
      order by "top_score" desc nulls first, "last_id" desc limit ? offset ?`,
      [...allParams, info.pageSize, offset],
    );
    return {
      ...info,
      items: await this.toGroups(page, status, user, access),
    };
  }

  private async toGroups(
    page: { step_id: number; group_key: number }[],
    status: SimilarityFlagStatusEnum,
    user: JwtPayload,
    { canResolve, isArchived }: StaffAccess,
  ): Promise<SimilarityGroupDto[]> {
    if (page.length === 0) return [];
    const flags = await this.em.execute<FlagRow[]>(
      `select f."id", f."step_id", ${GROUP_KEY} as "group_key", f."solution_a_id",
        f."solution_b_id", f."submission_a_id", f."submission_b_id", f."source",
        f."match_type", f."score", f."note", f."flagged_by_id",
        ${fullNameSql('by')} as "flagged_by_name",
        ${fullNameSql('reviewer')} as "reviewed_by_name", f."reviewed_at", f."created_at"
      from "similarity_flag" f
      left join "user" by on by."id" = f."flagged_by_id"
      left join "user" reviewer on reviewer."id" = f."reviewed_by_id"
      where f."status" = ?
        and (f."step_id", ${GROUP_KEY}) in (${page.map(() => '(?, ?)').join(', ')})
      order by f."score" desc nulls last, f."id"`,
      [status, ...page.flatMap((row) => [row.step_id, row.group_key])],
    );
    const members = await this.members([
      ...new Set(
        flags.flatMap((f) =>
          f.submission_b_id
            ? [f.submission_a_id, f.submission_b_id]
            : [f.submission_a_id],
        ),
      ),
    ]);
    const steps = await this.em.execute<
      { id: number; order: number; title: string | null }[]
    >(
      `select "id", "order", "title" from "step" where "id" in (${marks(page)})`,
      page.map((row) => row.step_id),
    );
    const stepById = new Map(steps.map((step) => [step.id, step]));
    const byGroup = new Map<string, FlagRow[]>();
    for (const flag of flags) {
      const key = `${flag.step_id}:${flag.group_key}`;
      const own = byGroup.get(key);
      if (own) own.push(flag);
      else byGroup.set(key, [flag]);
    }

    return page.flatMap(({ step_id, group_key }) => {
      const own = byGroup.get(`${step_id}:${group_key}`);
      const step = stepById.get(step_id);
      // Changed by someone else between the two queries
      if (!own || !step) return [];
      const [top] = own;
      const inGroup = new Map<
        number,
        SimilarityMemberDto & { topScore: number | null }
      >();
      for (const flag of own) {
        for (const id of [flag.submission_a_id, flag.submission_b_id]) {
          const member = id === null ? undefined : members.get(id);
          // Flags are strongest first, so the first score seen is the highest
          if (member && !inGroup.has(member.solution_id)) {
            inGroup.set(member.solution_id, {
              ...toMember(member),
              topScore: flag.score,
            });
          }
        }
      }
      const reviewed = own.find((flag) => flag.reviewed_at);
      const nameOf = (id: number | null) =>
        id === null ? undefined : members.get(id)?.student_name;
      return [
        {
          stepId: step.id,
          stepOrder: step.order,
          stepTitle: step.title,
          groupKey: group_key,
          status,
          matchType: top.match_type,
          topScore: top.score,
          members: [...inGroup.values()].sort((a, b) =>
            a.submittedAt < b.submittedAt ? -1 : 1,
          ),
          topPair:
            top.submission_b_id === null
              ? null
              : {
                  flagId: top.id,
                  submissionAId: top.submission_a_id,
                  submissionBId: top.submission_b_id,
                },
          staffFlags: own
            .filter((flag) => flag.source === SimilarityFlagSourceEnum.MANUAL)
            .map((flag) => ({
              flagId: flag.id,
              note: flag.note,
              flaggedByName: flag.flagged_by_name || null,
              studentNames: [
                nameOf(flag.submission_a_id),
                nameOf(flag.submission_b_id),
              ].filter((name) => name !== undefined),
              createdAt: toIso(flag.created_at),
              canRemove:
                canResolve || (!isArchived && flag.flagged_by_id === user.id),
            })),
          reviewedByName: reviewed?.reviewed_by_name || null,
          reviewedAt: reviewed?.reviewed_at
            ? toIso(reviewed.reviewed_at)
            : null,
        },
      ];
    });
  }

  private async members(
    submissionIds: number[],
    withContent = false,
  ): Promise<Map<number, MemberRow>> {
    const rows = await this.em.execute<MemberRow[]>(
      `select s."id" as "submission_id", sol."id" as "solution_id", sol."step_id",
        u."id" as "student_id", ${fullNameSql('u')} as "student_name",
        u."email" as "student_email", s."created_at", s."grade",
        ${withContent ? 's."content"' : 'null'} as "content"
      from "submission" s
      join "solution" sol on sol."id" = s."solution_id"
      join "user" u on u."id" = sol."user_id"
      where s."id" in (${marks(submissionIds)})`,
      submissionIds,
    );
    return new Map(rows.map((row) => [row.submission_id, row]));
  }

  /** What the grader shows next to one student's work. */
  async forSolution(
    user: JwtPayload,
    solutionId: number,
  ): Promise<SolutionSimilarityDto> {
    const [solution] = await this.em.execute<{ step_id: number }[]>(
      'select "step_id" from "solution" where "id" = ?',
      [solutionId],
    );
    if (!solution) throw new NotFoundException('Submission not found');
    await this.staffAccess(user, 'st."id" = ?', solution.step_id);

    const rows = await this.em.execute<
      {
        id: number;
        status: SimilarityFlagStatusEnum;
        match_type: SimilarityMatchTypeEnum;
        score: number | null;
        note: string | null;
        submission_id: number;
        other_submission_id: number | null;
        other_name: string | null;
        total: number;
      }[]
    >(
      `select f."id", f."status", f."match_type", f."score", f."note",
        case when f."solution_a_id" = ? then f."submission_a_id" else f."submission_b_id" end as "submission_id",
        case when f."solution_a_id" = ? then f."submission_b_id" else f."submission_a_id" end as "other_submission_id",
        ${fullNameSql('u')} as "other_name", (count(*) over ())::int as "total"
      from "similarity_flag" f
      left join "solution" other on other."id" =
        case when f."solution_a_id" = ? then f."solution_b_id" else f."solution_a_id" end
      left join "user" u on u."id" = other."user_id"
      where (f."solution_a_id" = ? or f."solution_b_id" = ?) and f."status" in (?, ?)
      order by f."score" desc nulls first, f."id" limit ?`,
      [
        solutionId,
        solutionId,
        solutionId,
        solutionId,
        solutionId,
        SimilarityFlagStatusEnum.OPEN,
        SimilarityFlagStatusEnum.CONFIRMED,
        FLAGS_PER_SOLUTION,
      ],
    );
    return {
      total: rows[0]?.total ?? 0,
      flags: rows.map((row): SolutionSimilarityFlagDto => ({
        flagId: row.id,
        status: row.status,
        matchType: row.match_type,
        score: row.score,
        note: row.note,
        submissionId: row.submission_id,
        otherSubmissionId: row.other_submission_id,
        otherStudentName: row.other_name,
      })),
    };
  }

  /** Students with work on the step, to pick who a submission looks like. One class at most. */
  async students(
    user: JwtPayload,
    stepId: number,
  ): Promise<SimilarityStudentDto[]> {
    await this.staffAccess(user, 'st."id" = ?', stepId);
    return this.em.execute<SimilarityStudentDto[]>(
      `select sol."id" as "solutionId", ${fullNameSql('u')} as "studentName",
        u."email" as "studentEmail"
      from "solution" sol
      join "step" st on st."id" = sol."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course_membership" m on m."course_id" = a."course_id"
        and m."user_id" = sol."user_id" and m."role" = ?
      join "user" u on u."id" = sol."user_id"
      where sol."step_id" = ?
        and exists (select 1 from "submission" s where s."solution_id" = sol."id")
      order by "studentName", u."email"`,
      [CourseMembershipRole.STUDENT, stepId],
    );
  }

  // --- Comparing two submissions ---

  private async comparedPair(
    user: JwtPayload,
    { submissionAId, submissionBId }: SimilarityCompareQueryDto,
  ) {
    const members = await this.members([submissionAId, submissionBId], true);
    const a = members.get(submissionAId);
    const b = members.get(submissionBId);
    if (!a || !b) throw new NotFoundException('Submission not found');
    const access = await this.staffAccess(user, 'st."id" = ?', a.step_id);
    // A step the user can see must not open work on one they can't
    if (a.step_id !== b.step_id || a.solution_id === b.solution_id) {
      throw new BadRequestException(
        'Select submissions from two different students on the same step.',
      );
    }
    const [step] = await this.em.execute<{ type: SubmissionTypeEnum }[]>(
      `select t."type" from "step" st
      join "submission_type" t on t."id" = st."submission_type_id" where st."id" = ?`,
      [a.step_id],
    );
    return { a, b, access, type: step.type };
  }

  private async boilerplateOf(stepId: number): Promise<Boilerplate> {
    const [state] = await this.em.execute<
      { boilerplate: Uint8Array; hash_limit: number }[]
    >(
      'select "boilerplate", "hash_limit" from "similarity_step_state" where "step_id" = ?',
      [stepId],
    );
    return state
      ? { hashes: fromBytes(state.boilerplate), hashLimit: state.hash_limit }
      : { hashes: new Uint32Array(0), hashLimit: NO_HASH_LIMIT };
  }

  private async read(
    type: SubmissionTypeEnum,
    submission: MemberRow,
    onlyFile?: string,
  ) {
    try {
      return await extractContent(type, submission.content ?? '', onlyFile);
    } catch {
      throw new NotFoundException(
        `${submission.student_name}'s submission file is no longer available.`,
      );
    }
  }

  async compare(
    user: JwtPayload,
    query: SimilarityCompareQueryDto,
  ): Promise<SimilarityComparisonDto> {
    const { a, b, access, type } = await this.comparedPair(user, query);
    const boilerplate = await this.boilerplateOf(a.step_id);
    const [printA, printB] = [
      await fingerprint(await this.read(type, a)),
      await fingerprint(await this.read(type, b)),
    ];
    const [low, high] = [a, b].sort((x, y) => x.solution_id - y.solution_id);
    const [flag] = await this.em.execute<
      { id: number; status: SimilarityFlagStatusEnum; note: string | null }[]
    >(
      `select "id", "status", "note" from "similarity_flag"
      where "step_id" = ? and "solution_a_id" = ? and "solution_b_id" = ?`,
      [a.step_id, low.solution_id, high.solution_id],
    );
    return {
      a: toMember(a),
      b: toMember(b),
      ...scorePair(printA, printB, boilerplate),
      hasText: printA.tokenCount > 0 && printB.tokenCount > 0,
      isPartial: printA.isPartial || printB.isPartial,
      files: await pairFiles(printA, printB, boilerplate.hashes),
      flag: flag
        ? { flagId: flag.id, status: flag.status, note: flag.note }
        : null,
      canResolve: access.canResolve,
    };
  }

  async compareFile(
    user: JwtPayload,
    query: SimilarityCompareFileQueryDto,
  ): Promise<SimilarityFileComparisonDto> {
    const { a, b, type } = await this.comparedPair(user, query);
    const fileA = (await this.read(type, a, query.fileA)).files.find(
      (file) => file.path === query.fileA,
    );
    const fileB = (await this.read(type, b, query.fileB)).files.find(
      (file) => file.path === query.fileB,
    );
    if (!fileA || !fileB) throw new NotFoundException('File not found');
    for (const file of [fileA, fileB]) {
      if (file.kind === 'TEXT') file.text = wrapProse(file.text);
    }
    const ranges = await compareFiles(
      fileA,
      fileB,
      await this.boilerplateOf(a.step_id),
    );
    return {
      a: { path: fileA.path, text: fileA.text, ranges: ranges.a },
      b: { path: fileB.path, text: fileB.text, ranges: ranges.b },
    };
  }

  // --- Changes ---

  async createFlag(
    user: JwtPayload,
    stepId: number,
    dto: CreateSimilarityFlagDto,
  ): Promise<SimilarityUpdateResultDto> {
    const { canResolve } = await this.staffWriteAccess(user, stepId);
    const note = dto.note?.trim() || null;
    const { solutionAId, solutionBId } = dto;
    if (solutionBId === undefined && !note) {
      throw new BadRequestException(
        'Add a note or select another student to compare.',
      );
    }
    if (solutionAId === solutionBId) {
      throw new BadRequestException('Select two different students.');
    }
    const [step] = await this.em.execute<
      { grade_policy: StepGradePolicyEnum }[]
    >('select "grade_policy" from "step" where "id" = ?', [stepId]);
    const ids =
      solutionBId === undefined
        ? [solutionAId]
        : [solutionAId, solutionBId].sort((x, y) => x - y);
    const attempts = await countedAttempts(
      this.em,
      { id: stepId, gradePolicy: step.grade_policy },
      ids,
    );
    if (attempts.size !== ids.length) {
      throw new NotFoundException(
        'One of the selected students has no submission on this step or is no longer in the course.',
      );
    }
    const [solutionA, solutionB = null] = ids;
    const values = {
      source: SimilarityFlagSourceEnum.MANUAL,
      status: SimilarityFlagStatusEnum.OPEN,
      note,
      flaggedBy: user.id,
      reviewedBy: null,
      reviewedAt: null,
    };

    await this.em.transactional(async (em) => {
      await lockStepFlags(em, stepId);
      const known =
        solutionB === null
          ? null
          : await em.findOne(SimilarityFlag, {
              step: stepId,
              solutionA,
              solutionB,
            });
      // Flagging it again would undo a decision only some may make
      if (known?.reviewedAt && !canResolve) {
        throw new ConflictException(
          'This pair has already been reviewed. Ask the instructor to reopen the flag.',
        );
      }
      if (known) {
        em.assign(known, values);
      } else {
        em.persist(
          em.create(SimilarityFlag, {
            step: stepId,
            solutionA,
            solutionB,
            submissionA: attempts.get(solutionA)!,
            submissionB: solutionB === null ? null : attempts.get(solutionB)!,
            matchType: SimilarityMatchTypeEnum.MANUAL,
            ...values,
          }),
        );
      }
      await em.flush();
      await regroupFlags(em, stepId);
    });
    return { updated: 1 };
  }

  private async findFlag(id: number): Promise<SimilarityFlag> {
    const flag = await this.em.findOne(SimilarityFlag, { id });
    if (!flag) throw new NotFoundException('Flag not found');
    return flag;
  }

  /**
   * Takes back a flag staff added: the one who added it, or whoever may dismiss it anyway. If
   * a scan found the match too, that stays.
   */
  async removeFlag(
    user: JwtPayload,
    flagId: number,
  ): Promise<SimilarityUpdateResultDto> {
    const flag = await this.findFlag(flagId);
    const stepId = flag.step.id;
    const { canResolve } = await this.staffWriteAccess(user, stepId);
    if (!canResolve && flag.flaggedBy?.id !== user.id) {
      throw new ForbiddenException('You can only remove flags you added.');
    }
    if (flag.source !== SimilarityFlagSourceEnum.MANUAL) {
      throw new ConflictException(
        'This match was found automatically. Dismiss it instead.',
      );
    }
    await this.em.transactional(async (em) => {
      await lockStepFlags(em, stepId);
      if (flag.matchType === SimilarityMatchTypeEnum.MANUAL) {
        await em.nativeDelete(SimilarityFlag, { id: flagId });
      } else {
        await em.nativeUpdate(
          SimilarityFlag,
          { id: flagId },
          {
            source: SimilarityFlagSourceEnum.AUTO,
            note: null,
            flaggedBy: null,
          },
        );
      }
      await regroupFlags(em, stepId);
    });
    return { updated: 1 };
  }

  async setFlagStatus(
    user: JwtPayload,
    flagId: number,
    status: SimilarityFlagStatusEnum,
  ): Promise<SimilarityUpdateResultDto> {
    const flag = await this.findFlag(flagId);
    await this.assertCanResolve(user, flag.step.id);
    return this.review(
      user,
      flag.step.id,
      () => Promise.resolve([flagId]),
      status,
    );
  }

  /** Reviews a whole group at once, or only one student's matches in it. */
  async setGroupStatus(
    user: JwtPayload,
    stepId: number,
    groupKey: number,
    { status, from, solutionId }: UpdateSimilarityGroupStatusDto,
  ): Promise<SimilarityUpdateResultDto> {
    await this.assertCanResolve(user, stepId);
    const only =
      solutionId === undefined
        ? ''
        : 'and (f."solution_a_id" = ? or f."solution_b_id" = ?)';
    return this.review(
      user,
      stepId,
      async (em) => {
        const rows = await em.execute<{ id: number }[]>(
          `select f."id" from "similarity_flag" f
          where f."step_id" = ? and f."status" = ? and ${GROUP_KEY} = ? ${only}`,
          [
            stepId,
            from,
            groupKey,
            ...(solutionId === undefined ? [] : [solutionId, solutionId]),
          ],
        );
        if (rows.length === 0) {
          throw new NotFoundException(
            'This group has changed. Refresh the page to see the latest status.',
          );
        }
        return rows.map((row) => row.id);
      },
      status,
    );
  }

  private async review(
    user: JwtPayload,
    stepId: number,
    flagIds: (em: EntityManager) => Promise<number[]>,
    status: SimilarityFlagStatusEnum,
  ): Promise<SimilarityUpdateResultDto> {
    const isReviewed = status !== SimilarityFlagStatusEnum.OPEN;
    return this.em.transactional(async (em) => {
      await lockStepFlags(em, stepId);
      const updated = await em.nativeUpdate(
        SimilarityFlag,
        { id: { $in: await flagIds(em) } },
        {
          status,
          reviewedBy: isReviewed ? user.id : null,
          reviewedAt: isReviewed ? new Date() : null,
          updatedAt: new Date(),
        },
      );
      await regroupFlags(em, stepId);
      return { updated };
    });
  }

  async requestScan(user: JwtPayload, stepId: number): Promise<void> {
    await this.staffWriteAccess(user, stepId);
    const isChecked = await this.em.count(Step, {
      id: stepId,
      similarityCheckEnabled: true,
      submissionType: { type: { $ne: SubmissionTypeEnum.None } },
    });
    if (!isChecked) {
      throw new ConflictException('Similarity checking is off for this step.');
    }
    try {
      await this.similarityQueue.requestScan(stepId);
    } catch (err) {
      this.logger.error('Failed to queue a similarity scan', stackOf(err));
      throw new ServiceUnavailableException(
        'Similarity checks are unavailable right now. Try again later.',
      );
    }
  }
}

function toMember(row: MemberRow): SimilarityMemberDto {
  return {
    solutionId: row.solution_id,
    submissionId: row.submission_id,
    studentId: row.student_id,
    studentName: row.student_name,
    studentEmail: row.student_email,
    submittedAt: toIso(row.created_at),
    grade: row.grade,
  };
}
