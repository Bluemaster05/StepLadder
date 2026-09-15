import { ApiProperty } from '@nestjs/swagger';

export class RefreshResponseDto {
  @ApiProperty({
    description: 'A message indicating the result of the refresh attempt',
    example: 'Token refreshed',
  })
  message!: string;
}
