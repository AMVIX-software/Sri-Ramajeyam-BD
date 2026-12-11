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
  ApproveFundChitExpenseDto,
  CreateFundChitExpenseDto,
  FundChitExpenseQueryDto,
} from '@/modules/fund-chit/expenses/dto/fund-chit-expense.dto';
import { FundChitExpensesService } from '@/modules/fund-chit/expenses/fund-chit-expenses.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Expenses')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('fund-chit/expenses')
export class FundChitExpensesController {
  constructor(private readonly expensesService: FundChitExpensesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a PENDING Fund Chit group expense (Admin only)' })
  @ApiResponse({ status: 201, description: 'Expense created successfully' })
  async create(
    @Body() dto: CreateFundChitExpenseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.expensesService.create(dto, actor.userId);
    return { message: 'Fund Chit expense created in PENDING status', data };
  }

  @Get()
  @ApiOperation({ summary: 'List Fund Chit group expenses (Admin only)' })
  @ApiResponse({ status: 200, description: 'Expenses retrieved successfully' })
  findAll(
    @Query() query: FundChitExpenseQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    return this.expensesService.findAll(query);
  }

  @Post(':expenseId/approve')
  @ApiOperation({ summary: 'Approve a PENDING Fund Chit expense (Admin only)' })
  @ApiParam({ name: 'expenseId', description: 'MongoDB ObjectId of expense' })
  @ApiResponse({ status: 201, description: 'Expense approved successfully' })
  async approve(
    @Param('expenseId') expenseId: string,
    @Body() dto: ApproveFundChitExpenseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.expensesService.approve(expenseId, dto, actor.userId);
    return { message: 'Fund Chit expense approved successfully', data };
  }

  @Post(':expenseId/post')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Post an APPROVED Fund Chit expense to ledger & cash atomically (Admin only)',
  })
  @ApiParam({ name: 'expenseId', description: 'MongoDB ObjectId of expense' })
  @ApiResponse({ status: 201, description: 'Expense posted successfully' })
  async post(
    @Param('expenseId') expenseId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.expensesService.post(expenseId, idempotencyKey, actor.userId);
    return { message: 'Fund Chit expense posted successfully', data };
  }
}
