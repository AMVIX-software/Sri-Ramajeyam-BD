import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { GenerateObligationsDto } from '@/modules/obligations/dto/generate-obligations.dto';
import { ObligationQueryDto } from '@/modules/obligations/dto/obligation-query.dto';
import { ObligationsService } from '@/modules/obligations/obligations.service';
import {
  ObligationGenerationSummary,
  SafeObligation,
} from '@/modules/obligations/types/obligation.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Obligations')
@ApiBearerAuth('JWT-auth')
@Controller('obligations')
export class ObligationsController {
  constructor(private readonly obligationsService: ObligationsService) {}

  @Post('generate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Idempotently generate monthly obligations for active groups (Admin only)',
    description:
      'Creates missing installment obligations up to the target or current Asia/Kolkata group month without duplicating existing records.',
  })
  @ApiResponse({ status: 201, description: 'Obligations generated successfully' })
  async generate(
    @Body() dto: GenerateObligationsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: ObligationGenerationSummary }> {
    const summary = await this.obligationsService.generateObligations(dto, actor.userId);
    return {
      message: 'Obligation generation completed successfully',
      data: summary,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List monthly obligations with filters and pagination (Admin only)' })
  @ApiResponse({ status: 200, description: 'Obligations retrieved successfully' })
  findAll(@Query() query: ObligationQueryDto): Promise<PaginatedResult<SafeObligation>> {
    return this.obligationsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({ summary: 'List authenticated member own monthly obligations' })
  @ApiResponse({ status: 200, description: 'Member obligations retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ObligationQueryDto,
  ): Promise<PaginatedResult<SafeObligation>> {
    return this.obligationsService.findMine(actor.userId, query);
  }

  @Get('enrollment/:enrollmentId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List obligations for a specific enrollment (Admin only)' })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment obligations retrieved successfully' })
  findByEnrollment(
    @Param('enrollmentId') enrollmentId: string,
    @Query() query: ObligationQueryDto,
  ): Promise<PaginatedResult<SafeObligation>> {
    return this.obligationsService.findByEnrollment(enrollmentId, query);
  }

  @Get('member/:memberId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List obligations for a specific member (Admin only)' })
  @ApiParam({ name: 'memberId', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 200, description: 'Member obligations retrieved successfully' })
  findByMember(
    @Param('memberId') memberId: string,
    @Query() query: ObligationQueryDto,
  ): Promise<PaginatedResult<SafeObligation>> {
    return this.obligationsService.findByMember(memberId, query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get obligation details by ID (Admin or owning Member)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of monthly obligation' })
  @ApiResponse({ status: 200, description: 'Obligation retrieved successfully' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeObligation }> {
    const obligation = await this.obligationsService.findById(id, actor);
    return {
      message: 'Monthly obligation retrieved successfully',
      data: obligation,
    };
  }
}
