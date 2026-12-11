import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AllocationMethod } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class PrincipalRepaymentAllocationItemDto {
  @ApiProperty({ example: '675700000000000000000040' })
  @IsMongoId()
  fundAgreementId!: string;

  @ApiProperty({ example: 2500000 })
  @IsInt()
  @Min(1)
  repaymentAmountPaise!: number;
}

export class PreviewPrincipalRepaymentDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiPropertyOptional({
    description: 'Target single fundAgreementId when repaying a specific agreement',
  })
  @IsOptional()
  @IsMongoId()
  fundAgreementId?: string;

  @ApiProperty({ example: 2500000 })
  @IsInt()
  @Min(1)
  repaymentAmountPaise!: number;

  @ApiProperty({ example: '2027-02-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  repaymentDate!: string;

  @ApiPropertyOptional({
    enum: [AllocationMethod.MANUAL, AllocationMethod.OLDEST_FIRST],
    default: AllocationMethod.OLDEST_FIRST,
  })
  @IsOptional()
  @IsEnum(AllocationMethod)
  allocationMethod?: AllocationMethod = AllocationMethod.OLDEST_FIRST;

  @ApiPropertyOptional({ type: [PrincipalRepaymentAllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrincipalRepaymentAllocationItemDto)
  allocations?: PrincipalRepaymentAllocationItemDto[];
}

export class RecordPrincipalRepaymentDto extends PreviewPrincipalRepaymentDto {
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
