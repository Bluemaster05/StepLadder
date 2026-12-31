import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum } from 'class-validator';
import {
  IsOptionalNotNull,
  IsPositiveId,
} from '../../common/validation/validationDecorators';
import {
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
} from '../enums/sandboxSession.enum';
import { GraderConfigSnapshotDto } from '../../grading-runs/dto/grading-run.dto';
import { GraderImageBuildStatusEnum } from '../../grader-images/enums/graderImageBuild.enum';

export class StartSandboxSessionDto {
  @ApiProperty({ description: 'The sample whose workspace the shell opens on' })
  @IsPositiveId()
  sampleId!: number;

  @ApiPropertyOptional({
    enum: SandboxStageEnum,
    enumName: 'SandboxStageEnum',
    description: 'The step to start at; the workspace laid out when left out',
  })
  @IsEnum(SandboxStageEnum)
  @IsOptionalNotNull()
  stage?: SandboxStageEnum;

  @ApiPropertyOptional({
    description:
      'Run the submission in a container of its own. Terminals can open in either one.',
  })
  @IsBoolean()
  @IsOptionalNotNull()
  isolated?: boolean;
}

export class ChangeSandboxStageDto {
  @ApiProperty({ enum: SandboxStageEnum, enumName: 'SandboxStageEnum' })
  @IsEnum(SandboxStageEnum)
  stage!: SandboxStageEnum;
}

export class SandboxSessionDto {
  @ApiProperty()
  id!: number;

  @ApiProperty()
  labId!: number;

  @ApiProperty()
  sampleId!: number;

  @ApiProperty()
  sampleName!: string;

  @ApiProperty({
    enum: SandboxSessionStatusEnum,
    enumName: 'SandboxSessionStatusEnum',
  })
  status!: SandboxSessionStatusEnum;

  @ApiProperty()
  startedAt!: Date;

  @ApiProperty()
  lastActivityAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  endedAt!: Date | null;

  @ApiProperty({
    enum: SandboxSessionEndReasonEnum,
    enumName: 'SandboxSessionEndReasonEnum',
    nullable: true,
  })
  endReason!: SandboxSessionEndReasonEnum | null;

  @ApiProperty({ type: String, nullable: true })
  error!: string | null;

  @ApiProperty({
    enum: SandboxStageEnum,
    enumName: 'SandboxStageEnum',
    description: 'The step the container is at, or is moving to while CHANGING',
  })
  stage!: SandboxStageEnum;

  @ApiProperty({
    description: 'The submission runs in a container of its own',
  })
  isolated!: boolean;

  @ApiProperty({
    description: 'The settings have a setup command (a setup step)',
  })
  hasSetupStep!: boolean;

  @ApiProperty({ description: 'The lab has a build command (a build step)' })
  hasBuildStep!: boolean;

  @ApiProperty({
    type: () => GraderConfigSnapshotDto,
    nullable: true,
    description: 'The settings the session runs with, platform caps applied',
  })
  configSnapshot!: GraderConfigSnapshotDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Which upload of the grader zip it runs with',
  })
  graderFileName!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  lastRunId!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The access token's name when a coding agent started it",
  })
  agentName!: string | null;

  @ApiProperty({ description: 'A session ends after this long without use' })
  idleMinutes!: number;

  @ApiProperty({ description: 'And after this long no matter what' })
  maxMinutes!: number;
}

export class ActiveSandboxSessionDto {
  @ApiProperty({ type: SandboxSessionDto, nullable: true })
  session!: SandboxSessionDto | null;

  @ApiProperty({ description: 'Whether admins allow playground shells' })
  shellEnabled!: boolean;
}

export class SandboxImageLogDto {
  @ApiProperty() tag!: string;

  @ApiProperty({
    enum: GraderImageBuildStatusEnum,
    enumName: 'GraderImageBuildStatusEnum',
  })
  status!: GraderImageBuildStatusEnum;

  @ApiProperty({ type: String, nullable: true }) log!: string | null;
  @ApiProperty() logTruncated!: boolean;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: string | null;
}

export class SandboxImageLogsDto {
  @ApiProperty({ type: () => SandboxImageLogDto, nullable: true })
  setup!: SandboxImageLogDto | null;

  @ApiProperty({ type: () => SandboxImageLogDto, nullable: true })
  build!: SandboxImageLogDto | null;
}

/** One command run in a session's container by an agent (shell_exec). */
export class ShellCommandResultDto {
  @ApiProperty({ type: Number, nullable: true }) exitCode!: number | null;
  @ApiProperty() timedOut!: boolean;
  @ApiProperty() durationMs!: number;
  @ApiProperty() stdout!: string;
  @ApiProperty() stdoutTruncated!: boolean;
  @ApiProperty() stderr!: string;
  @ApiProperty() stderrTruncated!: boolean;
}
