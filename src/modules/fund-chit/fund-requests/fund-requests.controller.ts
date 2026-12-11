import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  AcceptFundTermsDto,
  ApproveFundRequestDto,
  CreateFundRequestDto,
  DeclineFundTermsDto,
  FundRequestQueryDto,
  FundRequestReasonDto,
  ProposeFundTermsDto,
} from '@/modules/fund-chit/fund-requests/dto/fund-request.dto';
import {
  FundRequestsService,
  SafeFundRequest,
} from '@/modules/fund-chit/fund-requests/fund-requests.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Fund Requests')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/fund-requests')
export class FundRequestsController {
  constructor(private readonly requestsService: FundRequestsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Create a Fund Chit fund request for an ACTIVE enrollment' })
  @ApiResponse({ status: 201, description: 'Fund request created successfully' })
  async create(
    @Body() dto: CreateFundRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.create(dto, actor);
    return { message: 'Fund request created successfully', data };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all fund requests (Admin only)' })
  @ApiResponse({ status: 200, description: 'Fund requests retrieved successfully' })
  findAll(@Query() query: FundRequestQueryDto): Promise<PaginatedResult<SafeFundRequest>> {
    return this.requestsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member fund requests' })
  @ApiResponse({ status: 200, description: 'My fund requests retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundRequestQueryDto,
  ): Promise<PaginatedResult<SafeFundRequest>> {
    return this.requestsService.findMine(actor.userId, query);
  }

  @Get(':requestId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get fund request details by ID' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 200, description: 'Fund request retrieved successfully' })
  async findById(
    @Param('requestId') requestId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.findById(requestId, actor);
    return { message: 'Fund request retrieved successfully', data };
  }

  @Post(':requestId/propose')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin proposes fund amount and interest terms (Admin only)' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 201, description: 'Fund terms proposed; awaiting member acceptance' })
  async proposeTerms(
    @Param('requestId') requestId: string,
    @Body() dto: ProposeFundTermsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.proposeTerms(requestId, dto, actor.userId);
    return { message: 'Fund terms proposed; awaiting member acceptance', data };
  }

  @Post(':requestId/accept')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Member accepts proposed fund amount and interest terms' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 201, description: 'Proposed fund terms accepted' })
  async acceptTerms(
    @Param('requestId') requestId: string,
    @Body() dto: AcceptFundTermsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.acceptTerms(requestId, dto, actor);
    return { message: 'Proposed fund terms accepted successfully', data };
  }

  @Post(':requestId/decline')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Member declines proposed fund terms' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 201, description: 'Proposed fund terms declined' })
  async declineTerms(
    @Param('requestId') requestId: string,
    @Body() dto: DeclineFundTermsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.declineTerms(requestId, dto, actor);
    return { message: 'Proposed fund terms declined', data };
  }

  @Post(':requestId/approve')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Approve accepted fund request and issue Fund Agreement (Admin only)',
  })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 201, description: 'Fund request approved and agreement issued' })
  async approve(
    @Param('requestId') requestId: string,
    @Body() dto: ApproveFundRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundRequestsService['approve']>>;
  }> {
    const data = await this.requestsService.approve(requestId, dto, actor.userId);
    return { message: 'Fund request approved and agreement created', data };
  }

  @Post(':requestId/reject')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Reject a fund request (Admin only)' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 201, description: 'Fund request rejected' })
  async reject(
    @Param('requestId') requestId: string,
    @Body() dto: FundRequestReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.reject(requestId, dto, actor.userId);
    return { message: 'Fund request rejected', data };
  }

  @Post(':requestId/cancel')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Cancel an unapproved fund request' })
  @ApiParam({ name: 'requestId', description: 'MongoDB ObjectId of fund request' })
  @ApiResponse({ status: 201, description: 'Fund request cancelled' })
  async cancel(
    @Param('requestId') requestId: string,
    @Body() dto: FundRequestReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundRequest }> {
    const data = await this.requestsService.cancel(requestId, dto, actor);
    return { message: 'Fund request cancelled', data };
  }
}
