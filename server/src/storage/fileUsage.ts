import { promises as fs } from 'fs';
import * as path from 'path';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  getActivityLogsDir,
  getAssignmentAttachmentsDir,
  getGradingFilesDir,
  getLabsDir,
  getStorageRoot,
  getSubmissionsDir,
  getUploadTempDir,
} from '../common/functions/storagePaths';
import {
  type AssignmentUsage,
  type ByteCount,
  type CourseUsage,
  diskSpace,
  FileCategory,
  type FilesSnapshot,
  type LabUsage,
  type OwnedUsage,
  type OwnUsage,
} from './storageSnapshot';

/** Every file under `dir` (relative path, with / separators) and its size. */
export async function walkFiles(dir: string): Promise<Map<string, number>> {
  const files = new Map<string, number>();
  async function walk(current: string, prefix: string) {
    let entries: import('fs').Dirent[];
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else if (entry.isFile()) {
        try {
          files.set(rel, (await fs.stat(full)).size);
        } catch {
          // Deleted while walking
        }
      }
    }
  }
  await walk(dir, '');
  return files;
}

function total(files: Map<string, number>): ByteCount {
  let bytes = 0;
  for (const size of files.values()) bytes += size;
  return { bytes, files: files.size };
}

const emptyOwned = (): OwnedUsage => ({
  gradingFiles: 0,
  labSamples: 0,
  labRuns: 0,
  attachments: 0,
  studentSubmissions: 0,
  activityLogs: 0,
});

const emptyOwn = (): OwnUsage => ({
  submissions: 0,
  labSamples: 0,
  attachments: 0,
  activityLogs: 0,
  labRuns: 0,
});

/** Where a course-level file belongs. */
interface CourseFileOwner {
  studentId: number | null;
  teacherId: number;
  courseId: number;
  assignmentId: number;
}

interface CourseRow {
  id: number;
  title: string;
  teacher_id: number;
}

interface AssignmentRow {
  id: number;
  title: string;
  course_id: number;
}

/**
 * Measure everything under STORAGE_DIR and work out who each file belongs to through the
 * row that points at it. Files no row points at count as unattributed.
 */
export async function measureFiles(em: EntityManager): Promise<FilesSnapshot> {
  const conn = em.getConnection();
  const root = getStorageRoot();

  const owned: Record<string, OwnedUsage> = {};
  const own: Record<string, OwnUsage> = {};
  const addOwned = (userId: number, key: keyof OwnedUsage, bytes: number) => {
    (owned[userId] ??= emptyOwned())[key] += bytes;
  };
  const addOwn = (userId: number, key: keyof OwnUsage, bytes: number) => {
    (own[userId] ??= emptyOwn())[key] += bytes;
  };

  const courses = new Map<number, CourseUsage>();
  for (const row of await conn.execute<CourseRow[]>(
    `select "id", "title", "teacher_id" from "course"`,
  )) {
    courses.set(row.id, {
      id: row.id,
      title: row.title,
      teacherId: row.teacher_id,
      submissionsBytes: 0,
      activityLogsBytes: 0,
      attachmentsBytes: 0,
      gradingFilesBytes: 0,
    });
  }
  const assignments = new Map<number, AssignmentUsage>();
  for (const row of await conn.execute<AssignmentRow[]>(
    `select "id", "title", "course_id" from "assignment"`,
  )) {
    const course = courses.get(row.course_id);
    if (!course) continue;
    assignments.set(row.id, {
      id: row.id,
      title: row.title,
      courseId: row.course_id,
      teacherId: course.teacherId,
      bytes: 0,
    });
  }
  const addCourse = (
    owner: CourseFileOwner,
    key: keyof Omit<CourseUsage, 'id' | 'title' | 'teacherId'>,
    bytes: number,
  ) => {
    const course = courses.get(owner.courseId);
    if (course) course[key] += bytes;
    const assignment = assignments.get(owner.assignmentId);
    if (assignment) assignment.bytes += bytes;
  };

  // Course files through submission → solution → step → assignment → course
  const submissionOwners = new Map<string, CourseFileOwner>();
  for (const row of await conn.execute<
    {
      content: string;
      user_id: number;
      teacher_id: number;
      course_id: number;
      assignment_id: number;
    }[]
  >(
    `select s."content", sol."user_id", c."teacher_id", c."id" as "course_id", a."id" as "assignment_id"
      from "submission" s
      join "solution" sol on sol."id" = s."solution_id"
      join "step" st on st."id" = sol."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where s."content" is not null and length(s."content") < 512`,
  )) {
    submissionOwners.set(path.basename(row.content), {
      studentId: row.user_id,
      teacherId: row.teacher_id,
      courseId: row.course_id,
      assignmentId: row.assignment_id,
    });
  }

  const activityOwners = new Map<string, CourseFileOwner>();
  for (const row of await conn.execute<
    {
      activity_file_name: string;
      user_id: number;
      teacher_id: number;
      course_id: number;
      assignment_id: number;
    }[]
  >(
    `select r."activity_file_name", sol."user_id", c."teacher_id", c."id" as "course_id", a."id" as "assignment_id"
      from "grading_run" r
      join "submission" s on s."id" = r."submission_id"
      join "solution" sol on sol."id" = s."solution_id"
      join "step" st on st."id" = sol."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where r."activity_file_name" is not null`,
  )) {
    activityOwners.set(path.basename(row.activity_file_name), {
      studentId: row.user_id,
      teacherId: row.teacher_id,
      courseId: row.course_id,
      assignmentId: row.assignment_id,
    });
  }

  // Grading files: a step's grader first, then a lab's, then a run's copy of either
  const gradingOwners = new Map<
    string,
    { teacherId: number; course?: CourseFileOwner }
  >();
  for (const row of await conn.execute<
    {
      grading_file_name: string;
      teacher_id: number;
      course_id: number;
      assignment_id: number;
    }[]
  >(
    `select st."grading_file_name", c."teacher_id", c."id" as "course_id", a."id" as "assignment_id"
      from "step" st
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where st."grading_file_name" is not null`,
  )) {
    gradingOwners.set(path.basename(row.grading_file_name), {
      teacherId: row.teacher_id,
      course: {
        studentId: null,
        teacherId: row.teacher_id,
        courseId: row.course_id,
        assignmentId: row.assignment_id,
      },
    });
  }
  const labs = new Map<number, LabUsage>();
  for (const row of await conn.execute<
    {
      id: number;
      name: string;
      owner_id: number;
      grader_file_name: string | null;
    }[]
  >(`select "id", "name", "owner_id", "grader_file_name" from "lab"`)) {
    labs.set(row.id, {
      id: row.id,
      name: row.name,
      ownerId: row.owner_id,
      samplesBytes: 0,
      runsBytes: 0,
      runs: 0,
      oldRuns: 0,
      oldRunsBytes: 0,
    });
    const name = row.grader_file_name && path.basename(row.grader_file_name);
    if (name && !gradingOwners.has(name)) {
      gradingOwners.set(name, { teacherId: row.owner_id });
    }
  }
  for (const row of await conn.execute<
    { grader_file_name: string; teacher_id: number }[]
  >(
    `select distinct r."grader_file_name", c."teacher_id"
      from "grading_run" r
      join "submission" s on s."id" = r."submission_id"
      join "solution" sol on sol."id" = s."solution_id"
      join "step" st on st."id" = sol."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where r."grader_file_name" is not null
    union
    select distinct r."grader_file_name", l."owner_id" as "teacher_id"
      from "lab_run" r join "lab" l on l."id" = r."lab_id"
      where r."grader_file_name" is not null`,
  )) {
    const name = path.basename(row.grader_file_name);
    if (!gradingOwners.has(name)) {
      gradingOwners.set(name, { teacherId: row.teacher_id });
    }
  }

  // Lab runs: which lab each belongs to, and which are old (not their sample's newest)
  const labRuns = new Map<number, { labId: number; old: boolean }>();
  for (const row of await conn.execute<
    { id: number; lab_id: number; rank: string | number; finished: boolean }[]
  >(
    `select "id", "lab_id",
        row_number() over (partition by "sample_id" order by "queued_at" desc, "id" desc) as "rank",
        "status" in ('GRADED', 'ERROR') as "finished"
      from "lab_run"`,
  )) {
    labRuns.set(row.id, {
      labId: row.lab_id,
      old: row.finished && Number(row.rank) > 1,
    });
  }

  const attachmentUploaders = new Map<string, number>();
  for (const row of await conn.execute<
    { assignment_id: number; stored_name: string; uploaded_by_id: number }[]
  >(
    `select "assignment_id", "stored_name", "uploaded_by_id" from "assignment_attachment"
      where "stored_name" is not null and "uploaded_by_id" is not null`,
  )) {
    attachmentUploaders.set(
      `${row.assignment_id}/${row.stored_name}`,
      row.uploaded_by_id,
    );
  }

  let unattributedBytes = 0;

  // ---- Walk each folder ----
  const submissions = await walkFiles(getSubmissionsDir());
  for (const [name, size] of submissions) {
    const owner = submissionOwners.get(path.basename(name));
    if (!owner) {
      unattributedBytes += size;
      continue;
    }
    addOwned(owner.teacherId, 'studentSubmissions', size);
    if (owner.studentId) addOwn(owner.studentId, 'submissions', size);
    addCourse(owner, 'submissionsBytes', size);
  }

  const activityLogs = await walkFiles(getActivityLogsDir());
  for (const [name, size] of activityLogs) {
    const owner = activityOwners.get(path.basename(name));
    if (!owner) {
      unattributedBytes += size;
      continue;
    }
    addOwned(owner.teacherId, 'activityLogs', size);
    if (owner.studentId) addOwn(owner.studentId, 'activityLogs', size);
    addCourse(owner, 'activityLogsBytes', size);
  }

  const gradingFiles = await walkFiles(getGradingFilesDir());
  for (const [name, size] of gradingFiles) {
    const owner = gradingOwners.get(path.basename(name));
    if (!owner) {
      unattributedBytes += size;
      continue;
    }
    addOwned(owner.teacherId, 'gradingFiles', size);
    if (owner.course) addCourse(owner.course, 'gradingFilesBytes', size);
  }

  const attachments = await walkFiles(getAssignmentAttachmentsDir());
  for (const [name, size] of attachments) {
    const assignment = assignments.get(Number(name.split('/')[0]));
    if (!assignment) {
      unattributedBytes += size;
      continue;
    }
    addOwned(assignment.teacherId, 'attachments', size);
    addOwn(
      attachmentUploaders.get(name) ?? assignment.teacherId,
      'attachments',
      size,
    );
    addCourse(
      {
        studentId: null,
        teacherId: assignment.teacherId,
        courseId: assignment.courseId,
        assignmentId: assignment.id,
      },
      'attachmentsBytes',
      size,
    );
  }

  // labs/<labId>/samples/... and labs/runs/<runId>/...
  const labFiles = await walkFiles(getLabsDir());
  const labSamples = new Map<string, number>();
  const labRunFiles = new Map<string, number>();
  const runsSeen = new Set<number>();
  for (const [name, size] of labFiles) {
    const [first, second] = name.split('/');
    if (first === 'runs') {
      labRunFiles.set(name, size);
      const runId = Number(second);
      const run = labRuns.get(runId);
      const lab = run && labs.get(run.labId);
      if (!run || !lab) {
        unattributedBytes += size;
        continue;
      }
      lab.runsBytes += size;
      if (!runsSeen.has(runId)) {
        runsSeen.add(runId);
        lab.runs++;
        if (run.old) lab.oldRuns++;
      }
      if (run.old) lab.oldRunsBytes += size;
      addOwned(lab.ownerId, 'labRuns', size);
      addOwn(lab.ownerId, 'labRuns', size);
    } else {
      labSamples.set(name, size);
      const lab = labs.get(Number(first));
      if (!lab) {
        unattributedBytes += size;
        continue;
      }
      lab.samplesBytes += size;
      addOwned(lab.ownerId, 'labSamples', size);
      addOwn(lab.ownerId, 'labSamples', size);
    }
  }
  // Runs that left no files still count, so "old runs" matches what deleting removes
  for (const [runId, run] of labRuns) {
    if (runsSeen.has(runId)) continue;
    const lab = labs.get(run.labId);
    if (!lab) continue;
    lab.runs++;
    if (run.old) lab.oldRuns++;
  }

  const uploadTmp = await walkFiles(getUploadTempDir());
  for (const size of uploadTmp.values()) unattributedBytes += size;

  // Anything else under the root
  const known = new Set(
    [
      getSubmissionsDir(),
      getActivityLogsDir(),
      getGradingFilesDir(),
      getAssignmentAttachmentsDir(),
      getLabsDir(),
      getUploadTempDir(),
    ].map((dir) => path.relative(root, dir).split(path.sep)[0]),
  );
  const other = new Map<string, number>();
  const topLevel = await fs
    .readdir(root, { withFileTypes: true })
    .catch(() => []);
  for (const entry of topLevel) {
    if (known.has(entry.name)) continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      for (const [name, size] of await walkFiles(full)) {
        other.set(`${entry.name}/${name}`, size);
      }
    } else if (entry.isFile()) {
      other.set(entry.name, (await fs.stat(full).catch(() => null))?.size ?? 0);
    }
  }
  for (const size of other.values()) unattributedBytes += size;

  return {
    storageRoot: root,
    disk: await diskSpace(root),
    categories: {
      [FileCategory.SUBMISSIONS]: total(submissions),
      [FileCategory.GRADING_FILES]: total(gradingFiles),
      [FileCategory.LAB_SAMPLES]: total(labSamples),
      [FileCategory.LAB_RUNS]: total(labRunFiles),
      [FileCategory.ACTIVITY_LOGS]: total(activityLogs),
      [FileCategory.ATTACHMENTS]: total(attachments),
      [FileCategory.UPLOAD_TMP]: total(uploadTmp),
      [FileCategory.OTHER]: total(other),
    },
    unattributedBytes,
    owned,
    own,
    labs: [...labs.values()],
    courses: [...courses.values()],
    assignments: [...assignments.values()],
  };
}
