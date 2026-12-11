import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  FundChitExpenseApprovalStatus,
  FundChitExpenseCategory,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class CreateFundChitExpenseDto {
  @ApiProperty({ example: '675700000000000000000020' })
  @IsMongoId()
  termId!: string;

  @ApiProperty({ enum: FundChitExpenseCategory, example: FundChitExpenseCategory.OPERATIONAL })
  @IsEnum(FundChitExpenseCategory)
  expenseCategory!: FundChitExpenseCategory;

  @ApiProperty({ example: 'Annual member meeting hall rental and ledger stationery' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  description!: string;

  @ApiProperty({
    example: 500000,
    description: 'Expense amount in integer paise (₹5,000 = 500000)',
  })
  @IsInt()
  @Min(1)
  expenseAmountPaise!: number;

  @ApiProperty({ example: '2026-12-10' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expenseDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  chequeCleared?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;
}

export class ApproveFundChitExpenseDto {
  @ApiPropertyOptional({ example: 'Approved by Managing Committee' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  approvalNotes?: string;
}

export class FundChitExpenseQueryDto {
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiPropertyOptional({ enum: FundChitExpenseApprovalStatus })
  @IsOptional()
  @IsEnum(FundChitExpenseApprovalStatus)
  approvalStatus?: FundChitExpenseApprovalStatus;
}
