import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { PayoutQueryDto } from '@/modules/payouts/dto/payout-query.dto';
import { PayoutsService } from '@/modules/payouts/payouts.service';
import { SafePayout } from '@/modules/payouts/types/payout.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Payouts')
@ApiBearerAuth('JWT-auth')
@Controller('payouts')
export class PayoutsController {
  constructor(private readonly payoutsService: PayoutsService) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List completed payouts across groups (Admin only)' })
  @ApiResponse({ status: 200, description: 'Payouts retrieved successfully' })
  findAll(@Query() query: PayoutQueryDto): Promise<PaginatedResult<SafePayout>> {
    return this.payoutsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({ summary: 'List authenticated member own completed payouts' })
  @ApiResponse({ status: 200, description: 'Member payouts retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: PayoutQueryDto,
  ): Promise<PaginatedResult<SafePayout>> {
    return this.payoutsService.findMine(actor.userId, query);
  }

  @Get('enrollment/:enrollmentId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get payouts for a specific enrollment (Admin or owning Member)' })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment payouts retrieved successfully' })
  async findByEnrollment(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafePayout[] }> {
    const payouts = await this.payoutsService.findByEnrollment(enrollmentId, actor);
    return {
      message: 'Enrollment payouts retrieved successfully',
      data: payouts,
    };
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get completed payout record by ID (Admin or owning Member)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payout' })
  @ApiResponse({ status: 200, description: 'Payout retrieved successfully' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafePayout }> {
    const payout = await this.payoutsService.findById(id, actor);
    return {
      message: 'Payout retrieved successfully',
      data: payout,
    };
  }
}
