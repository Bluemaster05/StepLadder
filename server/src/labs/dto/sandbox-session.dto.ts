import { ApiProperty } from '@nestjs/swagger';
import { IsInt } from 'class-validator';
import {
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
} from '../enums/sandboxSession.enum';

export class StartSandboxSessionDto {
  @ApiProperty({ description: 'The sample whose workspace the shell opens on' })
  @IsInt()
  sampleId!: number;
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

export class SandboxRunStartedDto {
  @ApiProperty()
  runId!: number;
}
