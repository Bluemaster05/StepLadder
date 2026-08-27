import { ApiProperty } from "@nestjs/swagger";

export class ErrorResponseDto {
    @ApiProperty({ 
        description: 'The HTTP status code of the error response',
        example: 404
    })
    statusCode!: number;
    @ApiProperty({
        description: 'A message describing the error',
        example: 'Not Found'
    })
    message!: string | string[];
    @ApiProperty({
        description: 'The error message',
        example: 'Resource not found'
    })
    error!: string;
}