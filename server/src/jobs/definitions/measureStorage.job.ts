import { Injectable } from '@nestjs/common';
import { JobDefinition } from '../jobDefinition';
import { StorageService } from '../../storage/storage.service';
import { FileCategory } from '../../storage/storageSnapshot';

const MB = 1024 * 1024;

/**
 * Measures STORAGE_DIR (and asks the worker to measure Docker) for the storage page, so
 * it doesn't walk the disk on every load.
 */
@Injectable()
export class MeasureStorageJob implements JobDefinition {
  readonly key = 'measure-storage';
  readonly name = 'Measure storage';
  readonly description =
    'Adds up the files under the storage folder and the images in Docker for the Storage page.';
  readonly defaultEveryMinutes = 6 * 60;

  constructor(private readonly storage: StorageService) {}

  async run() {
    const snapshot = await this.storage.measureFiles();
    await this.storage.measureDocker();
    const categories = Object.values(FileCategory).map(
      (key) => snapshot.categories[key],
    );
    return {
      files: categories.reduce((t, c) => t + c.files, 0),
      megabytes: Math.round(categories.reduce((t, c) => t + c.bytes, 0) / MB),
    };
  }
}
