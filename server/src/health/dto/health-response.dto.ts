import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({
    description: 'Always "ok" when the API can serve requests',
    example: 'ok',
  })
  status!: 'ok';
}
