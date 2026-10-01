import { Injectable } from '@nestjs/common';
import { promises as fs } from 'fs';
import path from 'path';
import dirExists from '../common/functions/dirExists';
import { getSubmissionsDir } from '../common/functions/storagePaths';

@Injectable()
export class SubmissionStorageService {
  private basePath = getSubmissionsDir();

  async createBasePathIfNotExists() {
    if (!(await dirExists(this.basePath))) {
      try {
        await fs.mkdir(this.basePath, { recursive: true });
      } catch (err) {
        console.error(`Error creating base path for submissions: ${err}`);
      }
    }
  }

  async saveFile(
    file: Express.Multer.File,
    stepId: number,
    userId: number,
  ): Promise<string> {
    await this.createBasePathIfNotExists();
    const filePath = path.join(
      this.basePath,
      `${stepId}_${userId}_${Date.now()}.zip`,
    );
    await fs.writeFile(filePath, file.buffer);
    const fileName = path.basename(filePath);
    return fileName;
  }
}
