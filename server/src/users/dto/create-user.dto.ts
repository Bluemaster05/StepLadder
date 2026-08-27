import { IsEmail, IsEnum, IsString, MinLength } from 'class-validator';
import { Role } from '../enums/role.enum';
import { ApiProperty } from '@nestjs/swagger';

export class CreateUserDto {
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

    @ApiProperty({ 
        description: 'The role of the user',
        enum: Role
    })
    @IsEnum(Role)
    role!: Role;

}
