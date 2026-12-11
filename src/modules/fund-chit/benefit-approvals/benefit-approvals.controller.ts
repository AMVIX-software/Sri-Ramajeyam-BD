import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { BenefitApprovalsService } from '@/modules/fund-chit/benefit-approvals/benefit-approvals.service';
import {
  GroupBenefitApprovalDto,
  IndividualBenefitApprovalDto,
  ReviseBenefitApprovalDto,
} from '@/modules/fund-chit/benefit-approvals/dto/benefit-approval.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Benefit Approvals')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/benefits')
export class BenefitApprovalsController {
  constructor(private readonly benefitsService: BenefitApprovalsService) {}

  @Post('individual-approval')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Approve individual member savings interest benefit (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Member benefit approved successfully' })
  async approveIndividual(
    @Body() dto: IndividualBenefitApprovalDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.benefitsService.approveIndividual(dto, actor.userId);
    return { message: 'Member savings benefit approved successfully', data };
  }

  @Post('group-approval-preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview group-level percentage benefit approval and profit performance (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Group benefit preview computed successfully' })
  async previewGroupApproval(@Body() dto: GroupBenefitApprovalDto): Promise<{
    message: string;
    data: Record<string, unknown>;
  }> {
    const data = await this.benefitsService.previewGroupApproval(dto);
    return { message: 'Group benefit approval preview computed successfully', data };
  }

  @Post('group-approval')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Apply group-level percentage benefit approval across term enrollments (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Group benefits approved successfully' })
  async approveGroupPercentage(
    @Body() dto: GroupBenefitApprovalDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.benefitsService.approveGroupPercentage(dto, actor.userId);
    return { message: 'Group savings benefits approved successfully', data };
  }

  @Post(':approvalId/revise')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Revise an approved member benefit before settlement starts (Admin only)',
  })
  @ApiParam({ name: 'approvalId', description: 'MongoDB ObjectId of benefit approval' })
  @ApiResponse({ status: 201, description: 'Benefit approval revised successfully' })
  async revise(
    @Param('approvalId') approvalId: string,
    @Body() dto: ReviseBenefitApprovalDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.benefitsService.revise(approvalId, dto, actor.userId);
    return { message: 'Member benefit approval revised successfully', data };
  }

  @Get(':approvalId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get member benefit approval by ID' })
  @ApiParam({ name: 'approvalId', description: 'MongoDB ObjectId of benefit approval' })
  @ApiResponse({ status: 200, description: 'Benefit approval retrieved successfully' })
  async findById(
    @Param('approvalId') approvalId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.benefitsService.findById(approvalId, actor);
    return { message: 'Member benefit approval retrieved successfully', data };
  }
}
