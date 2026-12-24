import { ApiProperty } from '@nestjs/swagger';

export class AgentToolCallDto {
  @ApiProperty() id!: number;
  @ApiProperty({ description: 'The MCP tool, e.g. run_samples' }) tool!: string;
  @ApiProperty({ description: "The access token's name" }) tokenName!: string;
  @ApiProperty({
    description: 'The arguments, with long text shortened',
    nullable: true,
    type: 'object',
    additionalProperties: true,
  })
  args!: unknown;
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'null while the call is still going',
  })
  ok!: boolean | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The start of what the tool sent back, or its error',
  })
  result!: string | null;
  @ApiProperty({ type: Number, nullable: true }) durationMs!: number | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class AgentActivityDto {
  @ApiProperty({ type: () => [AgentToolCallDto], description: 'Newest first' })
  items!: AgentToolCallDto[];
  @ApiProperty({
    type: () => [AgentToolCallDto],
    description: 'The current state of the calls asked for in refresh',
  })
  updated!: AgentToolCallDto[];
  @ApiProperty({
    description:
      'There are older calls than these; ask for them with before (the last id)',
  })
  hasMore!: boolean;
}
