import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  CreateFundingSourceDto,
  FundingSourceQueryDto,
  UpdateFundingSourceDto,
  UpdateFundingSourceStatusDto,
} from '@/modules/funding-sources/dto/funding-source.dto';
import {
  FundingSourcesService,
  SafeFundingSource,
} from '@/modules/funding-sources/funding-sources.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Funding Sources')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('funding-sources')
export class FundingSourcesController {
  constructor(private readonly sourcesService: FundingSourcesService) {}

  @Post()
  @ApiOperation({
    summary: 'Register an external funding source (Individual or Organization) (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Funding source created successfully' })
  async create(
    @Body() dto: CreateFundingSourceDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundingSource }> {
    const source = await this.sourcesService.create(dto, actor.userId);
    return {
      message: 'Funding source created successfully',
      data: source,
    };
  }

  @Get()
  @ApiOperation({
    summary: 'List funding sources with search, filters, and pagination (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Funding sources retrieved successfully' })
  findAll(@Query() query: FundingSourceQueryDto): Promise<PaginatedResult<SafeFundingSource>> {
    return this.sourcesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get funding source details and aggregate exposure (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of funding source' })
  @ApiResponse({ status: 200, description: 'Funding source retrieved successfully' })
  async findOne(@Param('id') id: string): Promise<{ message: string; data: SafeFundingSource }> {
    const source = await this.sourcesService.findById(id);
    return {
      message: 'Funding source retrieved successfully',
      data: source,
    };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update external funding source metadata (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of funding source' })
  @ApiResponse({ status: 200, description: 'Funding source updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateFundingSourceDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundingSource }> {
    const source = await this.sourcesService.update(id, dto, actor.userId);
    return {
      message: 'Funding source updated successfully',
      data: source,
    };
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate or deactivate external funding source (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of funding source' })
  @ApiResponse({ status: 200, description: 'Funding source status updated successfully' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateFundingSourceStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundingSource }> {
    const source = await this.sourcesService.updateStatus(id, dto, actor.userId);
    return {
      message: 'Funding source status updated successfully',
      data: source,
    };
  }
}
