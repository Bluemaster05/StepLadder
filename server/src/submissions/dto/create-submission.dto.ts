import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsNumber, IsOptional, IsPositive, IsString } from "class-validator";

export class CreateSubmissionDto {
    @ApiPropertyOptional({
        description: `The content of the submission. 
        For file uploads, this field can be left empty as the file 
        will be saved and its path will be stored in the content field. 
        For text submissions, this field must be passed the submitted text.`,
        example: 'This is the content of the submission.'
    })
    @IsString()
    @IsOptional()
    content?: string;
    
    @ApiProperty({ 
        description: 'The ID of the step that the submission is for',
        example: 1
    })
    @Type(() => Number)
    @IsPositive()
    @IsNumber()
    step_id!: number;

    @ApiProperty({ 
        description: 'The file for the submission, if applicable. This should be a zip file containing the submitted files.',
        type: 'string',
        format: 'binary'
    })
    @IsOptional()
    file?: Express.Multer.File;
}
