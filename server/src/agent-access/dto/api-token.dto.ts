import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsString, MinLength } from 'class-validator';
import { TOKEN_LIFETIMES_DAYS } from '../agentTokens';
import { MaxLength } from '../../common/validation/decorators';

export class CreateApiTokenDto {
  @ApiProperty({ example: 'Claude Code on my laptop' })
  // Trimmed before checking, so a name of only spaces is refused
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ enum: TOKEN_LIFETIMES_DAYS, example: 90 })
  @Type(() => Number)
  @IsInt()
  @IsIn([...TOKEN_LIFETIMES_DAYS])
  expiresInDays!: number;
}

export class ApiTokenDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ description: "The token's first characters" }) prefix!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastUsedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revokedAt!: string | null;
  @ApiProperty({ description: 'Not revoked and not expired' })
  active!: boolean;
}

export class CreatedApiTokenDto extends ApiTokenDto {
  @ApiProperty({ description: 'The token itself. Shown only this once.' })
  token!: string;
}

export class AgentAccessInfoDto {
  @ApiProperty({ description: 'An admin allows agent access' })
  enabled!: boolean;
  @ApiProperty({ description: "The MCP server's address" })
  mcpUrl!: string;
  @ApiProperty({ type: [ApiTokenDto] }) tokens!: ApiTokenDto[];
  @ApiProperty() maxTokens!: number;
  @ApiProperty({ type: [Number] }) lifetimesDays!: number[];
}
