import { IsEmail, IsEnum, IsString, MinLength } from "class-validator";
import { Role } from "../../users/enums/role.enum";
import { ApiProperty } from "@nestjs/swagger";

export class RegisterDto {
    @ApiProperty({ 
        description: 'The email address of the user',
        example: 'user@example.com'
    })
    @IsEmail()
    email!: string;

    @ApiProperty({ 
        description: 'The password of the user',
        example: 'password123'
    })
    @MinLength(6)
    @IsString()
    password!: string;
}