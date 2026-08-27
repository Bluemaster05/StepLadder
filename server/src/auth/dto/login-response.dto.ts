import { ApiProperty } from "@nestjs/swagger";

export class LoginResponseDto {
    @ApiProperty({
        description: 'A message indicating the result of the login attempt',
        example: 'Login successful',
    })
    message!: string;
}