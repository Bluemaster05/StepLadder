import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';
import { promises as fs } from 'fs';
import path from 'path';
import dirExists from '../common/functions/dirExists';
import { getGradingFilesDir } from '../common/functions/storagePaths';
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

  async saveFile(
    file: Pick<Express.Multer.File, 'path'>,
    stepId: number,
  ): Promise<string> {
    await this.createBasePathIfNotExists();
    const filePath = path.join(this.basePath, `${stepId}_${Date.now()}.zip`);
    if (await this.fileExists(stepId)) {
      await this.deleteFile(stepId);
    }
    await moveUploadedFile(file, filePath);
    const fileName = path.basename(filePath);
    return fileName;
  }

  async getPath(stepId: number): Promise<string> {
    await this.createBasePathIfNotExists();
    const files = await fs.readdir(this.basePath);
    const file = files.find(
      (f) => f.startsWith(`${stepId}_`) && f.endsWith('.zip'),
    );

    if (!file) {
      throw new NotFoundException(`Grading file for step ${stepId} not found`);
    }

    return path.join(this.basePath, file);
  }

  async fileExists(stepId: number): Promise<boolean> {
    await this.createBasePathIfNotExists();
    const files = await fs.readdir(this.basePath);
    return files.some((f) => f.startsWith(`${stepId}_`) && f.endsWith('.zip'));
  }

  async deleteFile(stepId: number): Promise<void> {
    await this.createBasePathIfNotExists();
    const filePath = await this.getPath(stepId);
    await fs.unlink(filePath);
  }
}
