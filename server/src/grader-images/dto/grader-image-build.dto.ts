import { ApiProperty } from '@nestjs/swagger';
import {
  GraderImageBuildStatusEnum,
  GraderImageKindEnum,
} from '../enums/graderImageBuild.enum';
import { PageInfoDto } from '../../common/dto/page.dto';
import { GraderConfigUsageStepDto } from '../../grader-configs/dto/grader-config.dto';

export class GraderImageBuildSummaryDto {
  @ApiProperty() id!: number;
  @ApiProperty() tag!: string;

  @ApiProperty({ enum: GraderImageKindEnum, enumName: 'GraderImageKindEnum' })
  kind!: GraderImageKindEnum;

  @ApiProperty({
    enum: GraderImageBuildStatusEnum,
    enumName: 'GraderImageBuildStatusEnum',
  })
  status!: GraderImageBuildStatusEnum;

  @ApiProperty({ type: String, nullable: true }) error!: string | null;

  @ApiProperty({
    description:
      'The failure came from the server, not the command, so it is tried again on the next run',
  })
  retryable!: boolean;
  @ApiProperty({ type: Number, nullable: true }) sizeBytes!: number | null;

  @ApiProperty({ type: String, format: 'date-time' }) queuedAt!: string;

  @ApiProperty({
    description:
      'Place in line among the image builds waiting: 1 is next. Null unless status is QUEUED.',
    example: 3,
    type: Number,
    nullable: true,
  })
  queuePosition!: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastUsedAt!: string | null;
}

export class GraderImageBuildDto extends GraderImageBuildSummaryDto {
  @ApiProperty() dockerfile!: string;
  @ApiProperty({ type: String, nullable: true }) log!: string | null;
  @ApiProperty() logTruncated!: boolean;
}

export class GraderConfigStepBuildDto extends GraderConfigUsageStepDto {
  @ApiProperty({ description: 'The step has a grading file uploaded' })
  hasGradingFile!: boolean;

  @ApiProperty({
    type: GraderImageBuildSummaryDto,
    nullable: true,
    description:
      "The image the step's runs use (its grader image, or the config's setup image); null until it is first queued",
  })
  build!: GraderImageBuildSummaryDto | null;
}

export class GraderConfigBuildsDto extends PageInfoDto {
  @ApiProperty({
    description:
      'The config has a setup command, or a step using it has a build command, so runs use built images',
  })
  usesSetupImages!: boolean;

  @ApiProperty({
    type: GraderImageBuildSummaryDto,
    nullable: true,
    description: "The setup command's image; null without a setup command",
  })
  setupImage!: GraderImageBuildSummaryDto | null;

  @ApiProperty({
    type: [GraderConfigStepBuildDto],
    description: 'One page of the steps whose runs use a built image',
  })
  steps!: GraderConfigStepBuildDto[];

  @ApiProperty({
    description: 'An image is still queued or building, on any page',
  })
  unfinished!: boolean;
}

export class StepGraderBuildDto {
  @ApiProperty({ nullable: true, type: Number })
  graderConfigId!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The step's build command (kept out of step responses, which students also get)",
  })
  buildCommand!: string | null;

  @ApiProperty() usesSetupImages!: boolean;

  @ApiProperty({ type: GraderImageBuildSummaryDto, nullable: true })
  build!: GraderImageBuildSummaryDto | null;
}
