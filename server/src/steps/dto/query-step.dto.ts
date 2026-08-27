import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional } from "class-validator";

export class QueryStepDto {
    @ApiPropertyOptional({ 
        description: 'The ID of the assignment to filter steps by',
        example: 1,
    })
    @Type(() => Number)
    @IsInt()
    @IsOptional()
    assignmentId?: number;
}