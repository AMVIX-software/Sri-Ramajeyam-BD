import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';

export class GenerateObligationsDto {
  @ApiPropertyOptional({
    description:
      'Target active FIXED_CHIT group ObjectId. When omitted, processes all active FIXED_CHIT groups.',
  })
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional({
    example: 5,
    minimum: 1,
    maximum: 120,
    description:
      'Optional inclusive month number (1..durationMonths) up to which applicable obligations should exist. Defaults to current Asia/Kolkata group month.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  upToMonthNumber?: number;
}
