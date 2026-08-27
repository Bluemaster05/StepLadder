import { ApiProperty } from "@nestjs/swagger";
import { IsNumber, IsPositive, IsString } from "class-validator";

export class UpdateSubmissionDto {
    @ApiProperty({ 
        description: 'The grade for the submission',
        example: 85
    })
    @IsPositive()
    @IsNumber()
    grade!: number;

    @ApiProperty({ 
        description: 'Feedback for the submission in HTML format',
        example: '<p>Good work!</p>'
    })
    @IsString()
    feedback_html?: string;
}
