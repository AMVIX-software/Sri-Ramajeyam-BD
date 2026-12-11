import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';
import { PayoutRequestStatus } from '@/modules/payout-requests/enums/payout-request-status.enum';

export class PayoutRequestQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Filter by Group ObjectId' })
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Filter by Member ObjectId' })
  @IsOptional()
  @IsMongoId()
  memberId?: string;

  @ApiPropertyOptional({ description: 'Filter by Enrollment ObjectId' })
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional({ enum: PayoutRequestStatus })
  @IsOptional()
  @IsEnum(PayoutRequestStatus)
  status?: PayoutRequestStatus;
}
