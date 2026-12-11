import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Explicit allowlist of editable user profile fields.
 * Role, status, passwordHash, and phoneNumber cannot be updated here.
 */
export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Aravindhan M' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: 'updated@example.invalid', nullable: true })
  @IsOptional()
  @IsEmail()
  email?: string | null;
}
