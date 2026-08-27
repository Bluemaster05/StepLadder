import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { SolutionResponseDto } from "./solution-response.dto";

export class SubmissionResponseDto {
    @ApiProperty({ 
        description: 'The unique identifier of the submission',
        example: 1
    })
    id!: number;
    
    @ApiProperty({ 
        description: `The content of the submission. 
        For file submissions, this will be the file path., 
        for text submissions, this will be the submitted text.`,
        example: '1_2_17777939.zip'
    })
    content!: string;
    @ApiPropertyOptional({ 
        description: 'The grade for the submission',
        example: 85
    })
    grade?: number;
    @ApiPropertyOptional({ 
        description: 'HTML feedback for the submission',
        example: '<p>Your submission was well done.</p>'
    })
    feedbackHtml?: string;
    @ApiProperty({ 
        description: 'The date and time when the submission was created',
        example: '2023-10-01T12:00:00Z'
    })
    createdAt!: Date;
    @ApiProperty({ 
        description: 'The date and time when the submission was last updated',
        example: '2023-10-01T12:00:00Z'
    })
    updatedAt!: Date;
    @ApiProperty({ 
        description: 'The solution associated with the submission',
        type: SolutionResponseDto
    })
    solution!: SolutionResponseDto
}