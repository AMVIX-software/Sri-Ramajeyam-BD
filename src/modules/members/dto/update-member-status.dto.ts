import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { MemberStatus } from '@/modules/members/enums/member-status.enum';

export class UpdateMemberStatusDto {
  @ApiProperty({ enum: MemberStatus, example: MemberStatus.INACTIVE })
  @IsEnum(MemberStatus)
  status!: MemberStatus;
}
