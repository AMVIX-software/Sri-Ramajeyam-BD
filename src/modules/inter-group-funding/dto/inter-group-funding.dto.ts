import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BorrowingInterestType } from '@/modules/borrowings/enums/borrowing.enum';

export class CreateInterGroupFundingDto {
  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  borrowingGroupId!: string;

  @ApiProperty({ example: '675700000000000000000003' })
  @IsMongoId()
  lendingGroupId!: string;

  @ApiProperty({
    example: 10000000,
    description: 'Approved inter-group facility limit in integer paise',
  })
  @IsInt()
  @Min(1)
  approvedPrincipalPaise!: number;

  @ApiProperty({ enum: BorrowingInterestType, example: BorrowingInterestType.PERCENTAGE })
  @IsEnum(BorrowingInterestType)
  interestType!: BorrowingInterestType;

  @ApiPropertyOptional({ example: 100, description: 'Monthly interest rate in bps (1% = 100)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  monthlyInterestRateBps?: number;

  @ApiPropertyOptional({ example: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  originalMonthlyInterestPaise?: number;

  @ApiPropertyOptional({ example: 'Inter-group liquidity bridge subject to regulatory approval' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  purpose?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  relatedPayoutRequestIds?: string[];
}
