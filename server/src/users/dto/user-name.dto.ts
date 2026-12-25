import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** A user's name. Also the base of the DTOs that create a user. */
export class UserNameDto {
  @ApiProperty({
    description: 'The first name of the user (1 to 100 characters)',
    example: 'Ada',
  })
  @Transform(trim)
  @MaxLength(100)
  @IsNotEmpty()
  @IsString()
  firstName!: string;

  @ApiProperty({
    description: 'The last name of the user (1 to 100 characters)',
    example: 'Lovelace',
  })
  @Transform(trim)
  @MaxLength(100)
  @IsNotEmpty()
  @IsString()
  lastName!: string;
}
