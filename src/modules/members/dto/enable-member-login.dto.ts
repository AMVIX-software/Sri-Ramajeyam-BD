import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class EnableMemberLoginDto {
  @ApiPropertyOptional({
    description:
      'Optional password (12–72 UTF-8 bytes) when provisioning a new login account. Members can also use OTP.',
    minLength: 12,
    maxLength: 72,
  })
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  password?: string;
}
