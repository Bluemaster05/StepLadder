import { Module } from '@nestjs/common';
import { GraderImagesModule } from '../grader-images/grader-images.module';
import {
  AdminStorageController,
  StorageController,
} from './storage.controller';
import { StorageService } from './storage.service';

/** The storage page. Docker is measured by the worker (see DockerStorageService). */
@Module({
  imports: [GraderImagesModule],
  controllers: [AdminStorageController, StorageController],
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
