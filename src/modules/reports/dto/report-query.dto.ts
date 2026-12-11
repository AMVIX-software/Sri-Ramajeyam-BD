import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, IsString, Matches } from 'class-validator';
import {
  BorrowingAgreementStatus,
  BorrowingSourceType,
  InterestPaymentStatus,
} from '@/modules/borrowings/enums/borrowing.enum';

export class BorrowingReportQueryDto {
  @ApiPropertyOptional({ description: 'Filter by borrowing or lending Group ObjectId' })
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Filter by FundingSource ObjectId' })
  @IsOptional()
  @IsMongoId()
  fundingSourceId?: string;

  @ApiPropertyOptional({ description: 'Filter by Borrowing ObjectId' })
  @IsOptional()
  @IsMongoId()
  borrowingId?: string;

  @ApiPropertyOptional({ enum: BorrowingSourceType })
  @IsOptional()
  @IsEnum(BorrowingSourceType)
  sourceType?: BorrowingSourceType;

  @ApiPropertyOptional({ enum: BorrowingAgreementStatus })
  @IsOptional()
  @IsEnum(BorrowingAgreementStatus)
  agreementStatus?: BorrowingAgreementStatus;

  @ApiPropertyOptional({ enum: InterestPaymentStatus })
  @IsOptional()
  @IsEnum(InterestPaymentStatus)
  interestStatus?: InterestPaymentStatus;

  @ApiPropertyOptional({ example: '2027-01', description: 'Calendar month YYYY-MM' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-06-30' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate?: string;
}
