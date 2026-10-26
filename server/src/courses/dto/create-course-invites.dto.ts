import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString } from 'class-validator';

export class CreateCourseInvitesDto {
  @ApiProperty({
    description:
      'Emails of students to add once they sign up (1 to 200). Each one is checked on its own, so one bad email does not stop the rest.',
    example: ['ada@example.com', 'alan@example.com'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  emails!: string[];
}
