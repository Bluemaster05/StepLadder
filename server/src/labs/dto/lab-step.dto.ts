import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { StepGraderStateEnum } from '../../grader-configs/enums/stepGraderState.enum';
import {
  IsOptionalNotNull,
  IsPositiveId,
  MaxLength,
} from '../../common/validation/validationDecorators';

const STATE_DESCRIPTION =
  "READY: its grader passed the grader check, so each submission runs in a container of its own. NOT_CHECKED: it never passed, so submissions wait. WAITING: the grader, build command or settings changed since it passed, so submissions wait for a new check. SINGLE_CONTAINER: the teacher chose to run student code in the grader's container, without a check.";

// ---------------- Request ----------------

/**
 * Put a lab's grader zip, build command and settings on a step. Two choices:
 * - target: an existing step (`stepId`) or a new draft step in an assignment (`assignmentId`)
 * - config: save the settings as a new config (`configName`), or point the step at an
 *   existing config (`configId`), optionally overwriting it with the lab's settings first
 */
export class SaveLabToStepDto {
  @ApiProperty({ enum: ['existing', 'new'] })
  @IsIn(['existing', 'new'])
  target!: 'existing' | 'new';

  @ApiPropertyOptional({ description: 'The step to update (target: existing)' })
  @ValidateIf((dto: SaveLabToStepDto) => dto.target === 'existing')
  @IsPositiveId()
  stepId?: number;

  @ApiPropertyOptional({
    description: 'The assignment to add a draft step to (target: new)',
  })
  @ValidateIf((dto: SaveLabToStepDto) => dto.target === 'new')
  @IsPositiveId()
  assignmentId?: number;

  @ApiPropertyOptional({
    description: "The new step's title (target: new); the lab's name if empty",
  })
  @IsOptionalNotNull()
  @IsString()
  @MaxLength(255)
  stepTitle?: string;

  @ApiProperty({ enum: ['new', 'existing'] })
  @IsIn(['new', 'existing'])
  config!: 'new' | 'existing';

  @ApiPropertyOptional({ description: 'Name of the new config (config: new)' })
  @ValidateIf((dto: SaveLabToStepDto) => dto.config === 'new')
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  configName?: string;

  @ApiPropertyOptional({ description: 'The config to use (config: existing)' })
  @ValidateIf((dto: SaveLabToStepDto) => dto.config === 'existing')
  @IsPositiveId()
  configId?: number;

  @ApiPropertyOptional({
    description:
      "Overwrite the existing config with the lab's settings first (config: existing). Every step using it grades with them after.",
  })
  @IsOptionalNotNull()
  @IsBoolean()
  updateConfig?: boolean;

  @ApiPropertyOptional({
    description:
      "Also set an existing step's points to the lab's. A new step always gets the lab's points.",
  })
  @IsOptionalNotNull()
  @IsBoolean()
  usePoints?: boolean;

  @ApiPropertyOptional({
    description:
      "Run the step's student code in the grader's container, so the grader can import it. Submissions are then graded without a grader check, and students can change their own scores. Left out, a step that does so keeps doing it until it gets a checked grader.",
  })
  @IsOptionalNotNull()
  @IsBoolean()
  singleContainer?: boolean;
}

// ---------------- Responses ----------------

export class LabStepConfigOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty() isSystemDefault!: boolean;
  @ApiProperty({ description: 'The config this lab was started from' })
  isLabSource!: boolean;
  @ApiProperty({
    description: 'The user may overwrite it with the lab settings',
  })
  canEdit!: boolean;
  @ApiProperty({ description: 'Autograded steps in your courses using it' })
  stepCount!: number;
  @ApiProperty({
    description:
      'Those that have passed the grader check, whose submissions wait for a new check when its settings change',
  })
  checkedStepCount!: number;
  @ApiProperty({
    type: [String],
    description:
      "Settings that differ from the lab's, by label; empty if the same",
  })
  differences!: string[];
}

export class LabStepOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty() order!: number;
  @ApiProperty() isDraft!: boolean;
  @ApiProperty() autograded!: boolean;
  @ApiProperty() hasGrader!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Config name, if autograded',
  })
  configName!: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Config id, if autograded (the app default when it has none)',
  })
  configId!: number | null;
  @ApiProperty() points!: number;
  @ApiProperty({ description: 'Students who have submitted to it' })
  submissionCount!: number;
  @ApiProperty({
    enum: StepGraderStateEnum,
    enumName: 'StepGraderStateEnum',
    description: STATE_DESCRIPTION,
  })
  graderState!: StepGraderStateEnum;
}

export class LabStepAssignmentOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
}

export class LabStepCourseOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
}

export class LabStepSuggestionDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() assignmentId!: number;
}

export class LabStepTargetsDto {
  @ApiProperty({ type: [LabStepConfigOptionDto] })
  configs!: LabStepConfigOptionDto[];
  @ApiProperty({
    type: [LabStepCourseOptionDto],
    description: 'Courses you teach, without archived ones',
  })
  courses!: LabStepCourseOptionDto[];
  @ApiProperty({
    type: LabStepSuggestionDto,
    nullable: true,
    description: 'The first assignment that has steps, to start from',
  })
  suggested!: LabStepSuggestionDto | null;
}

export class SavedLabToStepDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepTitle!: string;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() courseId!: number;
  @ApiProperty() created!: boolean;
  @ApiProperty() configId!: number;
  @ApiProperty() configName!: string;
  @ApiProperty({
    enum: StepGraderStateEnum,
    enumName: 'StepGraderStateEnum',
    description: STATE_DESCRIPTION,
  })
  graderState!: StepGraderStateEnum;
}
