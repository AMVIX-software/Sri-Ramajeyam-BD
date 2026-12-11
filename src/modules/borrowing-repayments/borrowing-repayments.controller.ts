import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  BorrowingRepaymentsService,
  SafePrincipalRepayment,
} from '@/modules/borrowing-repayments/borrowing-repayments.service';
import {
  PrincipalRepaymentQueryDto,
  RepayPrincipalDto,
} from '@/modules/borrowing-repayments/dto/repay-principal.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Borrowing Repayments')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('borrowings')
export class BorrowingRepaymentsController {
  constructor(private readonly repaymentsService: BorrowingRepaymentsService) {}

  @Get(':id/repayments')
  @ApiOperation({ summary: 'List principal repayments for a borrowing agreement (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Principal repayments retrieved successfully' })
  findAll(
    @Param('id') id: string,
    @Query() query: PrincipalRepaymentQueryDto,
  ): Promise<PaginatedResult<SafePrincipalRepayment>> {
    return this.repaymentsService.findAllForBorrowing(id, query);
  }

  @Post(':id/repay-principal')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Record partial or full principal repayment atomically (reduces interest from following calendar month, Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Principal repayment recorded successfully' })
  async repayPrincipal(
    @Param('id') id: string,
    @Body() dto: RepayPrincipalDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafePrincipalRepayment }> {
    const repayment = await this.repaymentsService.repayPrincipal(
      id,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return {
      message: 'Principal repayment recorded successfully',
      data: repayment,
    };
  }
}
