import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  CorrectCycleDateDto,
  GenerateFundChitCalendarDto,
  PreviewFundChitCalendarDto,
} from '@/modules/fund-chit/calendar/dto/fund-chit-calendar.dto';
import {
  FundChitCalendarService,
  SafeFundChitCycle,
} from '@/modules/fund-chit/calendar/fund-chit-calendar.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Calendar')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit')
export class FundChitCalendarController {
  constructor(private readonly calendarService: FundChitCalendarService) {}

  @Post('calendar/preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview proposed Amavasai / Pournami / Monthly collection calendar without DB writes',
  })
  @ApiResponse({ status: 201, description: 'Calendar preview generated successfully' })
  preview(@Body() dto: PreviewFundChitCalendarDto): {
    message: string;
    data: ReturnType<FundChitCalendarService['preview']>;
  } {
    const data = this.calendarService.preview(dto);
    return { message: 'Fund Chit calendar preview generated successfully', data };
  }

  @Post('terms/:termId/calendar/generate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Generate and save collection calendar for a DRAFT Fund Chit term' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 201, description: 'Term collection calendar generated successfully' })
  async generateForTerm(
    @Param('termId') termId: string,
    @Body() dto: GenerateFundChitCalendarDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitCycle[] }> {
    const data = await this.calendarService.generateForTerm(termId, dto, actor.userId);
    return { message: 'Term collection calendar generated successfully', data };
  }

  @Get('terms/:termId/calendar')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Retrieve collection calendar cycles for a Fund Chit term' })
  @ApiParam({ name: 'termId', description: 'MongoDB ObjectId of Fund Chit term' })
  @ApiResponse({ status: 200, description: 'Term collection calendar retrieved successfully' })
  async getByTerm(
    @Param('termId') termId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitCycle[] }> {
    const data = await this.calendarService.getByTerm(termId, actor);
    return { message: 'Term collection calendar retrieved successfully', data };
  }

  @Post('cycles/:cycleId/correction-preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Preview impact of correcting a cycle collection date (Admin only)' })
  @ApiParam({ name: 'cycleId', description: 'MongoDB ObjectId of collection cycle' })
  @ApiResponse({ status: 201, description: 'Cycle correction preview computed successfully' })
  async previewCorrection(
    @Param('cycleId') cycleId: string,
    @Body() dto: CorrectCycleDateDto,
  ): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitCalendarService['previewCorrection']>>;
  }> {
    const data = await this.calendarService.previewCorrection(cycleId, dto);
    return { message: 'Cycle correction preview computed successfully', data };
  }

  @Post('cycles/:cycleId/correct')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Apply audited collection date correction to a cycle (Admin only)' })
  @ApiParam({ name: 'cycleId', description: 'MongoDB ObjectId of collection cycle' })
  @ApiResponse({ status: 201, description: 'Cycle collection date corrected successfully' })
  async correctCycleDate(
    @Param('cycleId') cycleId: string,
    @Body() dto: CorrectCycleDateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitCycle }> {
    const data = await this.calendarService.correctCycleDate(cycleId, dto, actor.userId);
    return { message: 'Cycle collection date corrected successfully', data };
  }

  @Get('cycles/:cycleId/history')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get audited date correction history for a collection cycle' })
  @ApiParam({ name: 'cycleId', description: 'MongoDB ObjectId of collection cycle' })
  @ApiResponse({ status: 200, description: 'Cycle correction history retrieved successfully' })
  async getHistory(@Param('cycleId') cycleId: string): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitCalendarService['getHistory']>>;
  }> {
    const data = await this.calendarService.getHistory(cycleId);
    return { message: 'Cycle correction history retrieved successfully', data };
  }
}
