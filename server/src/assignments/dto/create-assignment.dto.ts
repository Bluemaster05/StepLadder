import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsBoolean, IsDate, IsISO8601, IsNumber, IsString } from "class-validator";
import { IsOptional } from "class-validator";

export class CreateAssignmentDto {
    @ApiProperty({ 
        description: 'The title of the assignment',
        example: 'Assignment 1'
    })
    @IsString()
    title!: string;

    @ApiPropertyOptional({ 
        description: 'The date the assignment is due. Must be in ISO 8601 format.',
        example: '2023-01-01T00:00:00.000Z',
    })
    
    @IsISO8601()
    @IsOptional()
    due_date?: Date;
    
    @ApiProperty({ 
        description: 'The ID of the course the assignment belongs to',
        example: 1
    })
    @IsNumber()
    course_id!: number;

    @ApiProperty({ 
        description: 'Whether the assignment is visible to students',
        example: true
    })
    @IsBoolean()
    @IsOptional()
    visableToStudents?: boolean;
    
}
