import { Module } from '@nestjs/common';
import { GraderImagesModule } from '../grader-images/grader-images.module';
import { StepsModule } from '../steps/steps.module';
import { TransferController } from './transfer.controller';
import { TransferExportService } from './transfer-export.service';
import { TransferImportService } from './transfer-import.service';

@Module({
  imports: [StepsModule, GraderImagesModule],
  controllers: [TransferController],
  providers: [TransferExportService, TransferImportService],
})
export class TransferModule {}
