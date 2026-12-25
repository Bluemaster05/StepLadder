import { Injectable, Logger } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';
import { promises as fs } from 'fs';
import path from 'path';
import dirExists from '../common/functions/dirExists';
import {
  getGradingFilesDir,
  uniqueZipName,
} from '../common/functions/storagePaths';
import { moveUploadedFile } from '../common/uploads/moveUploadedFile';

@Injectable()
export class StepsGradingStorageService {
  private readonly basePath = getGradingFilesDir();
  private readonly logger = new Logger(StepsGradingStorageService.name);

  async createBasePathIfNotExists() {
    if (!(await dirExists(this.basePath))) {
      try {
        await fs.mkdir(this.basePath, { recursive: true });
      } catch (err) {
        this.logger.error(
          'Error creating base path for grading files',
          stackOf(err),
        );
      }
    }
  }

  /** Keeps an upload as a step's grading file. The one it replaces stays; see removeFile. */
  async saveFile(
    file: Pick<Express.Multer.File, 'path'>,
    stepId: number,
  ): Promise<string> {
    await this.createBasePathIfNotExists();
    const fileName = uniqueZipName(String(stepId));
    await moveUploadedFile(file, path.join(this.basePath, fileName));
    return fileName;
  }

  /**
   * Deletes a grading file no step uses any more. Call once the step's new file is saved in
   * the database, so a failed or simultaneous save can't leave a step without its grader.
   */
  async removeFile(fileName: string): Promise<void> {
    await fs
      .rm(path.join(this.basePath, path.basename(fileName)), { force: true })
      .catch((err: unknown) =>
        this.logger.warn(
          `Could not delete grading file ${fileName}`,
          stackOf(err),
        ),
      );
  }
}
