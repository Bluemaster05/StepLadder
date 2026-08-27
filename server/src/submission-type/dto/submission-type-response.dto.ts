import { ApiProperty } from "@nestjs/swagger";
import { SubmissionTypeEnum } from "../enums/SubmissionType.enum";

export class SubmissionTypeResponseDto {
    @ApiProperty({ 
        description: 'The unique identifier of the submission type',
        example: 1
    })
    id!: number;
    @ApiProperty({ 
        description: 'The name of the submission type',
        enum: SubmissionTypeEnum
    })
    type!: SubmissionTypeEnum;
}