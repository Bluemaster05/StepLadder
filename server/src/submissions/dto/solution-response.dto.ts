import { ApiProperty } from "@nestjs/swagger";

export class SolutionResponseDto {
    @ApiProperty({ 
        description: 'The ID of the solution',
        example: 1,
    })
    id!: number
    @ApiProperty({ 
        description: 'The number of attempts used for the solution',
        example: 3,
    })
    attempts!: number
    @ApiProperty({ 
        description: 'The ID of the user associated with the solution',
        example: 1,
    })
    user!: number;
    @ApiProperty({ 
        description: 'The ID of the step associated with the solution',
        example: 1,
    })
    step!: number;
}