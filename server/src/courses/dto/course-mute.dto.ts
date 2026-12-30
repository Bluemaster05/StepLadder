import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class CourseMuteDto {
  @ApiProperty({
    description: "Whether the user muted the course's notifications",
  })
  @IsBoolean()
  muted!: boolean;
}
