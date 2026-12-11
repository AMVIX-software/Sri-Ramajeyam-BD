import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  ApproveEarlyExitDto,
  CreateEarlyExitRequestDto,
  EarlyExitQueryDto,
  PreviewEarlyExitDto,
  RejectEarlyExitDto,
} from '@/modules/fund-chit/early-exit/dto/early-exit.dto';
import { EarlyExitService } from '@/modules/fund-chit/early-exit/early-exit.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Early Exit')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/early-exit')
export class EarlyExitController {
  constructor(private readonly earlyExitService: EarlyExitService) {}

  @Post('requests')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Submit an early exit request for an ACTIVE Fund Chit enrollment' })
  @ApiResponse({ status: 201, description: 'Early exit request submitted successfully' })
  async requestEarlyExit(
    @Body() dto: CreateEarlyExitRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.earlyExitService.requestEarlyExit(dto, actor);
    return { message: 'Early exit request submitted successfully', data };
  }

  @Get('requests')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List early exit requests (Member sees own only)' })
  @ApiResponse({ status: 200, description: 'Early exit requests retrieved successfully' })
  findAll(
    @Query() query: EarlyExitQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    return this.earlyExitService.findAll(query, actor);
  }

  @Post(':requestId/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Preview early exit refund calculation with completed-period interest cap & actual liabilities (Admin only)',
  })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of early exit request' })
  @ApiResponse({ status: 201, description: 'Early exit preview computed successfully' })
  async preview(
    @Param('requestId') requestId: string,
    @Body() dto: PreviewEarlyExitDto,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.earlyExitService.preview(requestId, dto);
    return { message: 'Early exit preview computed successfully', data };
  }

  @Post(':requestId/approve')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Approve early exit request with manual completed-period interest and create settlement (Admin only)',
  })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of early exit request' })
  @ApiResponse({ status: 201, description: 'Early exit approved and settlement created' })
  async approve(
    @Param('requestId') requestId: string,
    @Body() dto: ApproveEarlyExitDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.earlyExitService.approve(requestId, dto, actor.userId);
    return { message: 'Early exit approved and settlement created successfully', data };
  }

  @Post(':requestId/reject')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Reject an early exit request (Admin only)' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of early exit request' })
  @ApiResponse({ status: 201, description: 'Early exit request rejected' })
  async reject(
    @Param('requestId') requestId: string,
    @Body() dto: RejectEarlyExitDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.earlyExitService.reject(requestId, dto, actor.userId);
    return { message: 'Early exit request rejected', data };
  }
}
