import { IsEnum, IsNumber, IsString } from "class-validator";
import { Semester } from "../enums/semester.enum";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateCourseDto {
    @ApiProperty({
        description: 'The title of the course',
        example: 'Web Services'
    })
    @IsString()
    title!: string;

    @ApiPropertyOptional({
        description: 'The sequence number of the course',
        example: 465
    })
    @IsNumber()
    sequence_number?: number;

    @ApiPropertyOptional({
        description: 'The semester in which the course is offered',
        enum: Semester
    })
    @IsEnum(Semester)
    semester?: Semester;

    @ApiPropertyOptional({
        description: 'The year in which the course is offered',
        example: 2023
    })
    @IsNumber()
    year?: number;
}
