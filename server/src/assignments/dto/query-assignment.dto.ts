import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional } from "class-validator";

export class AssignmentQueryDto {
    @ApiPropertyOptional({ 
        description: 'The ID of the course to filter assignments by',
        example: 1
    })
    @Type(() => Number)
    @IsInt()
    @IsOptional()
    courseId?: number;
}