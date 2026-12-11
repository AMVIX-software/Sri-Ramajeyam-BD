import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ApprovePayoutRequestDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Must be true when the enrollment has outstanding installment dues',
  })
  @IsOptional()
  @IsBoolean()
  duesOverrideApproved?: boolean;

  @ApiPropertyOptional({
    example: 'Outstanding installments reviewed and payout approved by admin',
    description: 'Mandatory when duesOverrideApproved is true or pending dues exist',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  duesOverrideReason?: string;
}
