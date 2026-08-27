import { ApiProperty } from "@nestjs/swagger";

export class CSRFTokenResponseDto {
    @ApiProperty({
        description: 'The generated CSRF token',
        example: 'abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567',
    })
    token!: string;
}