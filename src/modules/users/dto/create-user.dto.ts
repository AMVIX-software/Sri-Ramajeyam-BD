import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserStatus } from '@/modules/users/enums/user-status.enum';

export class CreateUserDto {
  @ApiProperty({ example: 'Aravindhan Murugan', description: 'Member full name' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({
    example: '+919876543210',
    description: 'Indian mobile number (10 digits or E.164 +91XXXXXXXXXX)',
  })
  @IsString()
  @IsNotEmpty()
  phoneNumber!: string;

  @ApiPropertyOptional({ example: 'member@example.invalid' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    description:
      'Optional initial password (12–72 UTF-8 bytes) if password login is enabled for this member',
    minLength: 12,
    maxLength: 72,
  })
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  password?: string;

  @ApiPropertyOptional({ enum: UserStatus, default: UserStatus.ACTIVE })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}
