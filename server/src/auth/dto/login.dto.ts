import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString } from "class-validator";

export class LoginDto {
    @ApiProperty({ 
        description: 'The email address of the user',
        example: 'user@example.com'
    })
    @IsEmail()
    @IsString()
    email!: string;
    
    @ApiProperty({ 
        description: 'The password of the user',
        example: 'password123'
    })
    @IsString()
    password!: string;
}