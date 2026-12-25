import { ApiProperty } from '@nestjs/swagger';

export class CourseMemberCountsDto {
  @ApiProperty() students!: number;
  @ApiProperty() teachingAssistants!: number;
}
