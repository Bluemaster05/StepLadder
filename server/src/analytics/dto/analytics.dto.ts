import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsString, Max, Min } from 'class-validator';
import { PageInfoDto } from '../../common/dto/page.dto';
import {
  IsOptionalNotNull,
  MaxLength,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { StepStateEnum } from '../studentWork';

/** The client sends one a minute at most; anything longer is a clock jump or made up. */
const MAX_HEARTBEAT_SECONDS = 120;

export class RecordStepActivityDto {
  @ApiProperty({
    description:
      'Seconds of active time on the step since the last call. 0 when it was just opened.',
    minimum: 0,
    maximum: MAX_HEARTBEAT_SECONDS,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_HEARTBEAT_SECONDS)
  seconds!: number;
}

export class AnalyticsQueryDto {
  @ApiPropertyOptional({
    description:
      'IANA time zone for days and hours, e.g. America/New_York (default UTC)',
  })
  @IsString()
  @MaxLength(64)
  @IsOptionalNotNull()
  timeZone?: string;
}

export enum StudentProgressEnum {
  FINISHED = 'FINISHED',
  IN_PROGRESS = 'IN_PROGRESS',
  NOT_STARTED = 'NOT_STARTED',
}

/** Why a student may need help. */
export enum StudentFlagEnum {
  /** Three or more attempts on a step without finishing it. */
  STUCK = 'STUCK',
  /** Started, not finished, and nothing for a week. */
  INACTIVE = 'INACTIVE',
  /** The due date is close or past and they haven't started. */
  NOT_STARTED = 'NOT_STARTED',
  /** Well below the rest of the class. */
  LOW_GRADE = 'LOW_GRADE',
  /** Handed work in, or still has work left, after the due date. */
  LATE = 'LATE',
}

export enum InsightKindEnum {
  BOTTLENECK = 'BOTTLENECK',
  STUCK = 'STUCK',
  HARDEST = 'HARDEST',
  TIME_SINK = 'TIME_SINK',
  MANY_ATTEMPTS = 'MANY_ATTEMPTS',
  GRADING_ERRORS = 'GRADING_ERRORS',
  WEAK_SIGNAL = 'WEAK_SIGNAL',
  LAST_DAY_RUSH = 'LAST_DAY_RUSH',
  EARLY_START = 'EARLY_START',
  REVISITED = 'REVISITED',
  EASY = 'EASY',
}

export class NumberSummaryDto {
  @ApiProperty() count!: number;
  @ApiProperty() mean!: number;
  @ApiProperty() median!: number;
  @ApiProperty() stdDev!: number;
  @ApiProperty() min!: number;
  @ApiProperty() q1!: number;
  @ApiProperty() q3!: number;
  @ApiProperty() max!: number;
  @ApiProperty({ type: Number, nullable: true })
  skew!: number | null;
}

export class DistributionDto {
  @ApiProperty({ type: NumberSummaryDto, nullable: true })
  summary!: NumberSummaryDto | null;

  @ApiProperty({
    type: [Number],
    description: 'Ten bars: 0-9%, 10-19%, up to 90-100% and extra credit',
  })
  bins!: number[];
}

export class CorrelationDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: "Pearson's r. Null with fewer than 8 students",
  })
  r!: number | null;

  @ApiProperty() count!: number;
}

export class StepStatsDto {
  @ApiProperty() stepId!: number;
  @ApiProperty({ description: 'Its place among the published steps, from 1' })
  number!: number;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty() points!: number;
  @ApiProperty({ description: 'False for steps students only mark as done' })
  takesSubmission!: boolean;
  @ApiProperty() isAutograded!: boolean;

  @ApiProperty({ description: 'Students who opened it or handed something in' })
  opened!: number;
  @ApiProperty() attempted!: number;
  @ApiProperty({ description: 'Handed in and waiting to be graded' })
  waiting!: number;
  @ApiProperty() completed!: number;
  @ApiProperty({ description: '3 or more attempts and not finished' })
  stuck!: number;
  @ApiProperty({
    description:
      'Students who have not finished the assignment and worked on this step last',
  })
  stoppedHere!: number;
  @ApiProperty({ description: 'Students who came back to it after finishing' })
  returned!: number;

  @ApiProperty({
    type: NumberSummaryDto,
    nullable: true,
    description: 'Kept grades, as percentages of its points',
  })
  score!: NumberSummaryDto | null;

  @ApiProperty({
    type: NumberSummaryDto,
    nullable: true,
    description: 'Attempts per student who tried it',
  })
  attempts!: NumberSummaryDto | null;
  @ApiProperty() totalAttempts!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Percentage of the students who tried it that finished it on their first attempt',
  })
  firstTryPercent!: number | null;

  @ApiProperty({ type: NumberSummaryDto, nullable: true })
  minutes!: NumberSummaryDto | null;
  @ApiProperty({
    description: 'How many of those times were measured rather than estimated',
  })
  measuredTimes!: number;

  @ApiProperty() gradingErrors!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'How well its grade agrees with the rest of the assignment, from -1 to 1',
  })
  discrimination!: number | null;
}

export class StudentCellDto {
  @ApiProperty({ enum: StepStateEnum, enumName: 'StepStateEnum' })
  state!: StepStateEnum;
  @ApiProperty({ type: Number, nullable: true }) percent!: number | null;
  @ApiProperty() attempts!: number;
  @ApiProperty({ type: Number, nullable: true }) minutes!: number | null;
}

class AnalyticsPersonDto {
  @ApiProperty() id!: number;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty() email!: string;
}

export class AssignmentStudentDto extends AnalyticsPersonDto {
  @ApiProperty({ enum: StudentProgressEnum, enumName: 'StudentProgressEnum' })
  progress!: StudentProgressEnum;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "Share of the assignment's points. Null when nothing is graded",
  })
  percent!: number | null;
  @ApiProperty({ type: Number, nullable: true }) points!: number | null;
  @ApiProperty() completedSteps!: number;
  @ApiProperty() attempts!: number;
  @ApiProperty({ type: Number, nullable: true }) minutes!: number | null;

  @ApiProperty({ type: Date, nullable: true }) startedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) lastActiveAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) finishedAt!: Date | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Hours between starting and the due date. Negative when they started late',
  })
  leadHours!: number | null;

  @ApiProperty({
    enum: StudentFlagEnum,
    enumName: 'StudentFlagEnum',
    isArray: true,
  })
  flags!: StudentFlagEnum[];

  @ApiProperty({
    type: [StudentCellDto],
    description: 'One per step, in order',
  })
  cells!: StudentCellDto[];
}

export class ActivityDayDto {
  @ApiProperty({ description: 'YYYY-MM-DD: the day, or the first of the week' })
  date!: string;
  @ApiProperty() submissions!: number;
  @ApiProperty() students!: number;
  @ApiProperty() stepsCompleted!: number;
}

export class ActivityDto {
  @ApiProperty({ description: 'How many days each entry covers: 1 or 7' })
  bucketDays!: number;
  @ApiProperty({ type: [ActivityDayDto] }) days!: ActivityDayDto[];
  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'number' } },
    description:
      'Submissions by weekday (7 rows, Sunday first) and hour (24 columns)',
  })
  weekHours!: number[][];
}

export class InsightDto {
  @ApiProperty({ enum: InsightKindEnum, enumName: 'InsightKindEnum' })
  kind!: InsightKindEnum;
  @ApiProperty({ type: Number, nullable: true }) stepId!: number | null;
  @ApiProperty({
    description:
      'What it is about: students, a percentage, attempts or a correlation, by kind',
  })
  value!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'What to compare it with, for the kinds that have it',
  })
  compare!: number | null;
}

export class AnalyticsAssignmentDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty({ type: Date, nullable: true }) dueDate!: Date | null;
  @ApiProperty() isPublished!: boolean;
}

export class AssignmentAnalyticsDto {
  @ApiProperty({ type: AnalyticsAssignmentDto })
  assignment!: AnalyticsAssignmentDto;
  @ApiProperty() totalPoints!: number;

  @ApiProperty() studentCount!: number;
  @ApiProperty() startedCount!: number;
  @ApiProperty() finishedCount!: number;
  @ApiProperty({ description: 'Finished by the due date' })
  onTimeCount!: number;
  @ApiProperty() totalAttempts!: number;

  @ApiProperty({
    type: DistributionDto,
    description: 'Everyone with a graded step, finished or not',
  })
  grades!: DistributionDto;
  @ApiProperty({
    type: DistributionDto,
    description: 'Only students who finished every step',
  })
  finishedGrades!: DistributionDto;
  @ApiProperty({
    type: NumberSummaryDto,
    nullable: true,
    description: 'Minutes on the whole assignment, for those who finished',
  })
  minutes!: NumberSummaryDto | null;

  @ApiProperty({ type: [StepStatsDto] }) steps!: StepStatsDto[];
  @ApiProperty({ type: [AssignmentStudentDto] })
  students!: AssignmentStudentDto[];
  @ApiProperty({ type: ActivityDto }) activity!: ActivityDto;

  @ApiProperty({ type: CorrelationDto }) leadVsGrade!: CorrelationDto;
  @ApiProperty({ type: CorrelationDto }) minutesVsGrade!: CorrelationDto;
  @ApiProperty({ type: CorrelationDto }) attemptsVsGrade!: CorrelationDto;

  @ApiProperty({ type: [InsightDto], description: 'Most pressing first' })
  insights!: InsightDto[];
}

export class TimelineEventDto {
  @ApiProperty() at!: Date;
  @ApiProperty() stepId!: number;
  @ApiProperty({ type: Number, nullable: true }) percent!: number | null;
  @ApiProperty({ description: 'This is what finished the step' })
  completedStep!: boolean;
}

export class TimelineRowDto extends AnalyticsPersonDto {
  @ApiProperty({ type: [TimelineEventDto] }) events!: TimelineEventDto[];
}

export class TimelineDto extends PageInfoDto {
  @ApiProperty({
    type: Date,
    nullable: true,
    description: "The whole class's first event, so pages share one scale",
  })
  from!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) to!: Date | null;
  @ApiProperty({ type: [TimelineRowDto] }) items!: TimelineRowDto[];
}

export class AttemptBarDto {
  @ApiProperty() attempts!: number;
  @ApiProperty({ description: 'Finished the step on this attempt' })
  completed!: number;
  @ApiProperty({ description: 'Made this many attempts and has not finished' })
  notCompleted!: number;
}

export class AttemptProgressDto {
  @ApiProperty({ description: 'Which attempt, from 1' }) attempt!: number;
  @ApiProperty({ description: 'Students who made it' }) students!: number;
  @ApiProperty({ type: Number, nullable: true })
  meanPercent!: number | null;
  @ApiProperty({
    description:
      'Percentage of everyone who tried the step that had finished by this attempt',
  })
  completedPercent!: number;
}

export class RangeBinDto {
  @ApiProperty() from!: number;
  @ApiProperty({ type: Number, nullable: true }) to!: number | null;
  @ApiProperty() count!: number;
}

export class ErrorReasonDto {
  @ApiProperty() reason!: string;
  @ApiProperty() attempts!: number;
  @ApiProperty() students!: number;
}

export class FeedbackThemeDto {
  @ApiProperty() text!: string;
  @ApiProperty() students!: number;
  @ApiProperty() attempts!: number;
  @ApiProperty({
    description:
      'Students whose newest graded attempt still has it, so it was never fixed',
  })
  unresolved!: number;
}

export class StepStudentDto extends AnalyticsPersonDto {
  @ApiProperty({ enum: StepStateEnum, enumName: 'StepStateEnum' })
  state!: StepStateEnum;
  @ApiProperty() attempts!: number;
  @ApiProperty() isStuck!: boolean;
  @ApiProperty({ type: Number, nullable: true }) firstPercent!: number | null;
  @ApiProperty({ type: Number, nullable: true }) percent!: number | null;
  @ApiProperty({ type: Number, nullable: true }) minutes!: number | null;
  @ApiProperty() isMeasured!: boolean;
  @ApiProperty({
    type: [Number],
    description: 'Grades of the newest 20 graded attempts, oldest first',
  })
  trail!: number[];
  @ApiProperty({ type: Date, nullable: true }) lastActiveAt!: Date | null;
}

export class StepAnalyticsDto {
  @ApiProperty({ type: AnalyticsAssignmentDto })
  assignment!: AnalyticsAssignmentDto;
  @ApiProperty() studentCount!: number;
  @ApiProperty() stepCount!: number;
  @ApiProperty({ type: Number, nullable: true })
  previousStepId!: number | null;
  @ApiProperty({ type: Number, nullable: true }) nextStepId!: number | null;
  @ApiProperty({ type: StepStatsDto }) step!: StepStatsDto;

  @ApiProperty({ type: DistributionDto }) firstGrades!: DistributionDto;
  @ApiProperty({ type: DistributionDto }) finalGrades!: DistributionDto;
  @ApiProperty({
    type: [AttemptBarDto],
    description: 'The last entry also counts everyone who made more attempts',
  })
  attemptBars!: AttemptBarDto[];
  @ApiProperty({ type: [AttemptProgressDto] })
  attemptProgress!: AttemptProgressDto[];
  @ApiProperty({ type: [RangeBinDto] }) minutesBins!: RangeBinDto[];

  @ApiProperty({
    type: NumberSummaryDto,
    nullable: true,
    description: 'Minutes between a graded attempt and the next one',
  })
  retryGap!: NumberSummaryDto | null;
  @ApiProperty({ description: 'Retries within two minutes of the last result' })
  quickRetries!: number;
  @ApiProperty() retries!: number;
  @ApiProperty({
    type: NumberSummaryDto,
    nullable: true,
    description: 'Minutes from handing in to getting a grade',
  })
  gradingWait!: NumberSummaryDto | null;
  @ApiProperty({ type: CorrelationDto }) minutesVsGrade!: CorrelationDto;

  @ApiProperty({ type: [ErrorReasonDto], description: 'Most common first' })
  errors!: ErrorReasonDto[];
  @ApiProperty({
    type: [FeedbackThemeDto],
    description:
      'Feedback lines on attempts that lost points, by how many students got them',
  })
  feedback!: FeedbackThemeDto[];
  @ApiProperty({ type: ActivityDto }) activity!: ActivityDto;
  @ApiProperty({ type: [StepStudentDto] }) students!: StepStudentDto[];
}

export class CourseAssignmentStatsDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty({ type: Date, nullable: true }) dueDate!: Date | null;
  @ApiProperty() totalPoints!: number;
  @ApiProperty() stepCount!: number;
  @ApiProperty() startedCount!: number;
  @ApiProperty() finishedCount!: number;
  @ApiProperty() onTimeCount!: number;
  @ApiProperty() totalAttempts!: number;
  @ApiProperty({
    description: 'Students with a flag other than LATE',
  })
  flaggedCount!: number;
  @ApiProperty({ type: NumberSummaryDto, nullable: true })
  grades!: NumberSummaryDto | null;
  @ApiProperty({ type: NumberSummaryDto, nullable: true })
  minutes!: NumberSummaryDto | null;
}

export class CourseCellDto {
  @ApiProperty({ enum: StudentProgressEnum, enumName: 'StudentProgressEnum' })
  progress!: StudentProgressEnum;
  @ApiProperty({ type: Number, nullable: true }) percent!: number | null;
  @ApiProperty({ type: Number, nullable: true }) minutes!: number | null;
}

export class CourseStudentDto extends AnalyticsPersonDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Points earned over points possible, on graded assignments that are finished or due',
  })
  percent!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Their newest graded assignment against the average of the ones before, in percentage points',
  })
  trend!: number | null;
  @ApiProperty({ type: Number, nullable: true }) minutes!: number | null;
  @ApiProperty() finishedCount!: number;
  @ApiProperty({ type: Date, nullable: true }) lastActiveAt!: Date | null;
  @ApiProperty({
    enum: StudentFlagEnum,
    enumName: 'StudentFlagEnum',
    isArray: true,
  })
  flags!: StudentFlagEnum[];
  @ApiProperty({
    type: [CourseCellDto],
    description: 'One per assignment, in order',
  })
  cells!: CourseCellDto[];
}

export class CourseAnalyticsDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() studentCount!: number;
  @ApiProperty() totalAttempts!: number;
  @ApiProperty({ type: DistributionDto }) grades!: DistributionDto;
  @ApiProperty({
    type: [CourseAssignmentStatsDto],
    description: 'Published assignments, by due date',
  })
  assignments!: CourseAssignmentStatsDto[];
  @ApiProperty({ type: [CourseStudentDto] }) students!: CourseStudentDto[];
  @ApiProperty({ type: ActivityDto }) activity!: ActivityDto;
  @ApiProperty({ type: CorrelationDto }) minutesVsGrade!: CorrelationDto;
}
