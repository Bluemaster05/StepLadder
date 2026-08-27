import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsNumber, IsOptional, IsPositive, IsString } from "class-validator";
import { type Express } from 'express';

export class CreateStepDto {
    @ApiProperty({ 
        description: 'The title of the step',
        example: 'Step 1: Introduction'
    })
    @IsString()
    title!: string;

    @ApiPropertyOptional({ 
        description: 'The HTML content of the step',
        example: '<p>This is the introduction step.</p>'
    })
    @IsString()
    @IsOptional()
    step_html?: string;

    @ApiProperty({ 
        description: 'The points for the step',
        example: 10
    })
    @Type(() => Number)
    @IsNumber()
    points!: number;

    @ApiProperty({ 
        description: 'The maximum number of attempts for the step',
        example: 3
    })
    @Type(() => Number)
    @IsInt()
    max_attempts!: number;

    @ApiProperty({ 
        description: 'The order of the step in the assignment',
        example: 1
    })
    @Type(() => Number)
    @IsInt()
    order!: number;

    @ApiPropertyOptional({ 
        description: 'The name of the grading file',
        example: 'grading.zip'
    })

    @ApiProperty({ 
        description: 'The ID of the submission type for the step',
        example: 1
    })
    @Type(() => Number)
    @IsPositive()
    @IsNumber()
    submission_type_id!: number;
    
    @ApiProperty({ 
        description: 'The ID of the grading type for the step',
        example: 1
    })
    @Type(() => Number)
    @IsPositive()
    @IsNumber()
    grading_type_id!: number;

    @ApiProperty({ 
        description: 'The ID of the assignment for the step',
        example: 1
    })
    @Type(() => Number)
    @IsPositive()
    @IsNumber()
    assignment_id!: number;

    @ApiPropertyOptional({ 
        description: 'The file for the step, if applicable. This should be a zip file containing any necessary grading files.',
        type: 'string',
        format: 'binary'
    })
    @IsOptional()
    file?: Express.Multer.File;
}
