import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';

export class MemberSearchQueryDto {
  @ApiPropertyOptional({
    description: 'Search prefix by member name, member code, or mobile number',
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  q?: string;

  @ApiPropertyOptional({
    description: 'Alias for q (search by name, memberCode, or phoneNumber)',
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  search?: string;

  @ApiPropertyOptional({ description: 'Opaque keyset pagination cursor from previous response' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;

  @ApiPropertyOptional({ enum: MemberStatus, default: MemberStatus.ACTIVE })
  @IsOptional()
  @IsEnum(MemberStatus)
  status?: MemberStatus = MemberStatus.ACTIVE;

  @ApiPropertyOptional({
    description: 'Optional Regular Chit group ID to include existing enrollment count per member',
  })
  @IsOptional()
  @IsMongoId()
  groupId?: string;
}
