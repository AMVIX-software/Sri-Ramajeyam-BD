import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class IndividualBenefitApprovalDto {
  @ApiProperty({ example: '675700000000000000000080' })
  @IsMongoId()
  maturityCalculationId!: string;

  @ApiProperty({ example: 1100000, description: 'Approved benefit in integer paise' })
  @IsInt()
  @Min(0)
  approvedBenefitPaise!: number;

  @ApiProperty({ example: 'Approved ₹11,000 benefit based on group interest earnings' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Explicit confirmation required when total approved benefits exceed distributable profit',
  })
  @IsOptional()
  @IsBoolean()
  confirmProfitShortfall?: boolean;

  @ApiPropertyOptional({
    example: 'Shortfall covered by external standby borrowing until interest collections arrive',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  fundingPlan?: string;
}

export class GroupBenefitApprovalDto {
  @ApiProperty({ example: '675700000000000000000020' })
  @IsMongoId()
  termId!: string;

  @ApiProperty({
    example: 8500,
    description: 'Distribution percentage in basis points (8500 = 85%, 10000 = 100%)',
  })
  @IsInt()
  @Min(0)
  @Max(10000)
  distributionPercentageBps!: number;

  @ApiProperty({ example: 'Approved 85% distribution across matured term enrollments' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmProfitShortfall?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  fundingPlan?: string;
}

export class ReviseBenefitApprovalDto {
  @ApiProperty({ example: 1150000 })
  @IsInt()
  @Min(0)
  approvedBenefitPaise!: number;

  @ApiProperty({ example: 'Individual override after group percentage approval' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmProfitShortfall?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  fundingPlan?: string;
}
