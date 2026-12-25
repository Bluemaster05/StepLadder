import { ApiProperty } from '@nestjs/swagger';
import { PageInfoDto } from '../../common/dto/page.dto';
import { SimilarityFlagStatusEnum } from '../enums/similarityFlagStatus.enum';
import { SimilarityMatchTypeEnum } from '../enums/similarityMatchType.enum';
import { SimilarityWarningEnum } from '../enums/similarityWarning.enum';

export class SimilarityScanDto {
  @ApiProperty() scannedAt!: string;

  @ApiProperty({ description: 'Students whose work was compared' })
  studentCount!: number;

  @ApiProperty({
    description:
      'Submissions with files left out for being too large or too many',
  })
  partialCount!: number;

  @ApiProperty({
    description:
      'Submissions that are nearly all shared by much of the class, so nothing was left to compare. 0 unless there are enough of them to be a solution that went around.',
  })
  mostlySharedCount!: number;

  @ApiProperty({ description: 'The starter code cutoff used, in percent' })
  boilerplatePercent!: number;

  @ApiProperty({ description: 'The threshold used, in percent' })
  appliedThreshold!: number;

  @ApiProperty({
    enum: SimilarityWarningEnum,
    enumName: 'SimilarityWarningEnum',
    nullable: true,
  })
  warning!: SimilarityWarningEnum | null;
}

export class SimilarityStepSummaryDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty({ type: String, nullable: true }) stepTitle!: string | null;

  @ApiProperty({ description: 'Whether submissions on the step are compared' })
  isChecked!: boolean;

  @ApiProperty({ description: 'Groups and single flags waiting for review' })
  openCount!: number;

  @ApiProperty({
    type: SimilarityScanDto,
    nullable: true,
    description: 'Null until the step is scanned',
  })
  scan!: SimilarityScanDto | null;
}

export class SimilaritySummaryDto {
  @ApiProperty() openCount!: number;

  @ApiProperty({ description: 'Whether the user may confirm and dismiss' })
  canResolve!: boolean;

  @ApiProperty({
    description:
      'The course is archived: flags can be looked at but not changed',
  })
  isArchived!: boolean;

  @ApiProperty({ type: [SimilarityStepSummaryDto] })
  steps!: SimilarityStepSummaryDto[];
}

export class SimilarityMemberDto {
  @ApiProperty() solutionId!: number;
  @ApiProperty() submissionId!: number;
  @ApiProperty() studentId!: number;
  @ApiProperty() studentName!: string;
  @ApiProperty() studentEmail!: string;
  @ApiProperty() submittedAt!: string;
  @ApiProperty({ type: Number, nullable: true }) grade!: number | null;
}

export class SimilarityGroupMemberDto extends SimilarityMemberDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Their strongest match in the group, in percent',
  })
  topScore!: number | null;
}

export class SimilarityPairRefDto {
  @ApiProperty() flagId!: number;
  @ApiProperty() submissionAId!: number;
  @ApiProperty() submissionBId!: number;
}

export class SimilarityNoteDto {
  @ApiProperty() flagId!: number;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who flagged it. Null if their account is gone.',
  })
  flaggedByName!: string | null;

  @ApiProperty({ type: [String] }) studentNames!: string[];
  @ApiProperty() createdAt!: string;

  @ApiProperty({ description: 'Whether the user may take the flag back' })
  canRemove!: boolean;
}

export class SimilarityGroupDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty({ type: String, nullable: true }) stepTitle!: string | null;

  @ApiProperty({
    description:
      'Names the group within its step and status. Changes when students are added or cleared.',
  })
  groupKey!: number;

  @ApiProperty({
    enum: SimilarityFlagStatusEnum,
    enumName: 'SimilarityFlagStatusEnum',
  })
  status!: SimilarityFlagStatusEnum;

  @ApiProperty({
    enum: SimilarityMatchTypeEnum,
    enumName: 'SimilarityMatchTypeEnum',
    description: 'Of the strongest match',
  })
  matchType!: SimilarityMatchTypeEnum;

  @ApiProperty({ type: Number, nullable: true }) topScore!: number | null;

  @ApiProperty({
    type: [SimilarityGroupMemberDto],
    description: 'First submitted first',
  })
  members!: SimilarityGroupMemberDto[];

  @ApiProperty({
    type: SimilarityPairRefDto,
    nullable: true,
    description: 'The strongest match; null for a flag on one student',
  })
  topPair!: SimilarityPairRefDto | null;

  @ApiProperty({
    type: [SimilarityNoteDto],
    description: 'Flags staff added themselves',
  })
  staffFlags!: SimilarityNoteDto[];

  @ApiProperty({ type: String, nullable: true })
  reviewedByName!: string | null;

  @ApiProperty({ type: String, nullable: true }) reviewedAt!: string | null;
}

export class SimilarityGroupsDto extends PageInfoDto {
  @ApiProperty({ type: [SimilarityGroupDto] })
  items!: SimilarityGroupDto[];
}

export class SolutionSimilarityFlagDto {
  @ApiProperty() flagId!: number;

  @ApiProperty({
    enum: SimilarityFlagStatusEnum,
    enumName: 'SimilarityFlagStatusEnum',
  })
  status!: SimilarityFlagStatusEnum;

  @ApiProperty({
    enum: SimilarityMatchTypeEnum,
    enumName: 'SimilarityMatchTypeEnum',
  })
  matchType!: SimilarityMatchTypeEnum;

  @ApiProperty({ type: Number, nullable: true }) score!: number | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;

  @ApiProperty({ description: "This solution's attempt that was compared" })
  submissionId!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The other student's attempt; null for a flag on one student",
  })
  otherSubmissionId!: number | null;

  @ApiProperty({ type: String, nullable: true })
  otherStudentName!: string | null;
}

export class SolutionSimilarityDto {
  @ApiProperty({ description: 'Open and confirmed flags on this student' })
  total!: number;

  @ApiProperty({
    type: [SolutionSimilarityFlagDto],
    description: 'The strongest 10',
  })
  flags!: SolutionSimilarityFlagDto[];
}

export class SimilarityStudentDto {
  @ApiProperty() solutionId!: number;
  @ApiProperty() studentName!: string;
  @ApiProperty() studentEmail!: string;
}

export class SimilarityFilePairDto {
  @ApiProperty() fileA!: string;
  @ApiProperty() fileB!: string;

  @ApiProperty({
    description: 'How much of the shorter file is in the other, in percent',
  })
  score!: number;

  @ApiProperty() matchedTokens!: number;
  @ApiProperty() isIdentical!: boolean;
}

export class SimilarityComparisonFlagDto {
  @ApiProperty() flagId!: number;

  @ApiProperty({
    enum: SimilarityFlagStatusEnum,
    enumName: 'SimilarityFlagStatusEnum',
  })
  status!: SimilarityFlagStatusEnum;

  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class SimilarityComparisonDto {
  @ApiProperty({ type: SimilarityMemberDto }) a!: SimilarityMemberDto;
  @ApiProperty({ type: SimilarityMemberDto }) b!: SimilarityMemberDto;

  @ApiProperty({
    description:
      'How much of the shorter submission is in the other, in percent',
  })
  score!: number;

  @ApiProperty({ description: 'How much of both is shared, in percent' })
  overlap!: number;

  @ApiProperty({
    description:
      'False when there is no text to show, e.g. for PDFs and images, which are only the same or not',
  })
  hasText!: boolean;

  @ApiProperty({ description: 'Some files were too large or too many' })
  isPartial!: boolean;

  @ApiProperty({
    type: [SimilarityFilePairDto],
    description: 'Files that share something, most shared first',
  })
  files!: SimilarityFilePairDto[];

  @ApiProperty({ type: SimilarityComparisonFlagDto, nullable: true })
  flag!: SimilarityComparisonFlagDto | null;

  @ApiProperty() canResolve!: boolean;
}

export class SimilarityLineRangeDto {
  @ApiProperty({ description: 'First line, from 1' }) start!: number;
  @ApiProperty({ description: 'Last line, included' }) end!: number;

  @ApiProperty({
    description: 'The same number in both files says which lines match',
  })
  block!: number;

  @ApiProperty({
    description: 'Shared by much of the class, so not counted as a match',
  })
  isCommon!: boolean;
}

export class SimilarityFileSideDto {
  @ApiProperty() path!: string;
  @ApiProperty() text!: string;

  @ApiProperty({ type: [SimilarityLineRangeDto] })
  ranges!: SimilarityLineRangeDto[];
}

export class SimilarityFileComparisonDto {
  @ApiProperty({ type: SimilarityFileSideDto }) a!: SimilarityFileSideDto;
  @ApiProperty({ type: SimilarityFileSideDto }) b!: SimilarityFileSideDto;
}

export class SimilarityUpdateResultDto {
  @ApiProperty({ description: 'Flags changed' }) updated!: number;
}
