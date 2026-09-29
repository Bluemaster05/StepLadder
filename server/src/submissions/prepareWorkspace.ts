import { promises as fs, createReadStream } from 'fs';
import * as path from 'path';
import * as unzipper from 'unzipper';
import * as os from 'os';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';

export function getJobDir(submissionId: number) {
  return path.join(os.tmpdir(), `submission-${submissionId}`);
}

export async function prepareWorkspace(
  submissionId: number,
  type: SubmissionTypeEnum,
  content: string,
  instructorCodeName: string,
  totalPoints: number,
) {
  const jobDir = getJobDir(submissionId);
  const studentDir = path.join(jobDir, 'student');
  const teachersDir = path.join(jobDir, 'teachers');
  const outDir = path.join(jobDir, 'out');

  await fs.mkdir(studentDir, { recursive: true });
  await fs.mkdir(teachersDir, { recursive: true });
  await fs.mkdir(outDir, { recursive: true });

  if (
    type === SubmissionTypeEnum.PlainText ||
    type === SubmissionTypeEnum.RichText
  ) {
    await fs.writeFile(path.join(studentDir, 'answer.txt'), content);
  }

  // Helper function to flatten single-folder nesting
  const flattenSingleFolderNesting = async (dir: string) => {
    const items = await fs.readdir(dir);
    if (items.length === 1) {
      const nested = path.join(dir, items[0]);
      const stat = await fs.stat(nested);
      if (stat.isDirectory()) {
        // Move contents up one level
        const nestedItems = await fs.readdir(nested);
        for (const item of nestedItems) {
          await fs.rename(path.join(nested, item), path.join(dir, item));
        }
        await fs.rmdir(nested);
        // Recursively flatten again in case of multiple levels
        await flattenSingleFolderNesting(dir);
      }
    }
  };

  if (type === SubmissionTypeEnum.FileUpload) {
    await createReadStream(path.join(__dirname, '../../submissions', content))
      .pipe(unzipper.Extract({ path: studentDir })) // PLEASE COME BACK AND PROTECT FROM ZIP SLIP
      .promise();

    await flattenSingleFolderNesting(studentDir);
  }

  const gradingFilePath = path.join(
    __dirname,
    '../../gradingfiles',
    instructorCodeName,
  );
  console.log('Reading grading file from:', gradingFilePath);
  await createReadStream(gradingFilePath)
    .pipe(unzipper.Extract({ path: teachersDir })) // PLEASE COME BACK AND PROTECT FROM ZIP SLIP
    .promise();

  await flattenSingleFolderNesting(teachersDir);

  // List extracted files for debugging
  const teacherFiles = await fs.readdir(teachersDir);
  console.log('Extracted teacher files:', teacherFiles);

  const assignmentMetadata = {
    points: totalPoints,
    studentWorkPath: '../student',
  };

  await fs.writeFile(
    path.join(teachersDir, 'assignment.json'),
    JSON.stringify(assignmentMetadata, null, 2),
  );

  return jobDir;
}
