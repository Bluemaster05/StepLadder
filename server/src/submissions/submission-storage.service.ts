import { Injectable, Logger } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';
import { promises as fs } from 'fs';
import path from 'path';
import dirExists from '../common/functions/dirExists';
import { getSubmissionsDir } from '../common/functions/storagePaths';
import { moveUploadedFile } from '../common/uploads/moveUploadedFile';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { storedSubmissionFileName } from './submissionFiles';

@Injectable()
export class SubmissionStorageService {
  private basePath = getSubmissionsDir();
  private readonly logger = new Logger(SubmissionStorageService.name);

  async createBasePathIfNotExists() {
    if (!(await dirExists(this.basePath))) {
      try {
        await fs.mkdir(this.basePath, { recursive: true });
      } catch (err) {
        this.logger.error(
          'Error creating base path for submissions',
          stackOf(err),
        );
      }
    }
  }

  async saveFile(
    file: Express.Multer.File,
    stepId: number,
    userId: number,
    type: SubmissionTypeEnum = SubmissionTypeEnum.FileUpload,
  ): Promise<string> {
    await this.createBasePathIfNotExists();
    const filePath = path.join(
      this.basePath,
      storedSubmissionFileName(type, stepId, userId, file.originalname ?? ''),
    );
    await moveUploadedFile(file, filePath);
    const fileName = path.basename(filePath);
    return fileName;
  }
}
