import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StepProgressEntryDto {
  @ApiProperty({ description: 'Step ID' })
  stepId!: number;

  @ApiProperty({ description: 'Step order' })
  order!: number;

  @ApiProperty({
    description: 'Whether this step is complete for the current user',
  })
  isComplete!: boolean;

  @ApiProperty({
    description: 'Whether this step is currently unlocked for the student',
  })
  isUnlocked!: boolean;
}

export class StepProgressInfoDto {
  @ApiProperty({ description: 'Total number of steps in the assignment' })
  totalSteps!: number;

  @ApiProperty({
    description:
      'Current active step index (0-based). The step the student should work on next.',
  })
  currentStepIndex!: number;

  @ApiProperty({ description: 'Whether the student has completed all steps' })
  isComplete!: boolean;

  @ApiProperty({ description: 'Percentage of steps completed (0-100)' })
  progressPercent!: number;

  @ApiPropertyOptional({
    description: 'Next step ID after the current step, or null if on last step',
    nullable: true,
  })
  nextStepId?: number | null;

  @ApiProperty({
    description: 'Per-step completion status',
    type: [StepProgressEntryDto],
  })
  steps!: StepProgressEntryDto[];
}
