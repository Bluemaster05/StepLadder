import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import type { GraderSettings } from '../grader-configs/graderConfigValues';
import { settingsDifferences } from './labStepSettings';

const base: GraderSettings = {
  image: 'python:3.12-slim',
  networkAccess: NetworkAccessEnum.NONE,
  timeoutSeconds: 60,
  memoryMb: 512,
  inputFilePath: 'input.json',
  outputFilePath: 'output.json',
  reportFilePath: null,
  studentDir: 'student',
  graderDir: 'grader',
  textAnswerFileName: 'answer.txt',
  setupCommand: null,
  command: 'python grader/grade.py',
  workingDir: '.',
  unwrapSingleFolder: true,
  recordActivity: false,
  recordFileOpens: false,
};

describe('settingsDifferences', () => {
  it('finds nothing when a config grades like the lab', () => {
    expect(settingsDifferences(base, { ...base })).toEqual([]);
  });

  it('ignores differences that normalize away', () => {
    expect(
      settingsDifferences(base, {
        ...base,
        setupCommand: '   ',
        textAnswerFileName: ' answer.txt ',
        recordActivity: undefined,
      }),
    ).toEqual([]);
  });

  it('names each setting that differs, in form order', () => {
    expect(
      settingsDifferences(base, {
        ...base,
        command: 'bash grader/run.sh',
        timeoutSeconds: 120,
        image: 'node:22-slim',
      }),
    ).toEqual(['Image', 'Time limit', 'Grader command']);
  });
});
