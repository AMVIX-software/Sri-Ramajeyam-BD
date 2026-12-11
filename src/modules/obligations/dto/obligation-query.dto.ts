import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ObligationPaymentStatus } from '@/modules/obligations/enums/obligation-payment-status.enum';

export class ObligationQueryDto {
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

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  monthNumber?: number;

  @ApiPropertyOptional({ example: '2026-12', description: 'YYYY-MM obligation month' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'obligationMonth must be in YYYY-MM format.',
  })
  obligationMonth?: string;

  @ApiPropertyOptional({ enum: ObligationPaymentStatus })
  @IsOptional()
  @IsEnum(ObligationPaymentStatus)
  paymentStatus?: ObligationPaymentStatus;

  @ApiPropertyOptional({
    description: 'Filter strictly overdue (true) or non-overdue (false) items',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value as boolean | undefined;
  })
  @IsBoolean()
  isOverdue?: boolean;
}
