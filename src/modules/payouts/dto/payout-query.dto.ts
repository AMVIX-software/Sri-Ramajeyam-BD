import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';
import { PayoutType } from '@/modules/payouts/enums/payout.enum';

export class PayoutQueryDto {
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

  @ApiPropertyOptional({ enum: PayoutType })
  @IsOptional()
  @IsEnum(PayoutType)
  payoutType?: PayoutType;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2029-12-31' })
  @IsOptional()
  @IsDateString()
  toDate?: string;
}
