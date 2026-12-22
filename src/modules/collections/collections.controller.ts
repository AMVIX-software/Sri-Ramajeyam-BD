import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import {
  CollectionItemView,
  CollectionsService,
  CollectionSummaryView,
  MemberGroupedCollectionView,
} from '@/modules/collections/collections.service';
import { CollectionQueryDto } from '@/modules/collections/dto/collection-query.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Collections')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('collections')
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get()
  @ApiOperation({
    summary: 'List collection obligations with filters, search, and overdue status (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Collection obligations retrieved successfully' })
  findAll(@Query() query: CollectionQueryDto): Promise<PaginatedResult<CollectionItemView>> {
    return this.collectionsService.findAll(query);
  }

  @Get('member-grouped')
  @ApiOperation({
    summary:
      'List collection dues grouped strictly by memberId and groupId (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Member-grouped collections retrieved successfully' })
  getMemberGrouped(
    @Query() query: CollectionQueryDto,
  ): Promise<PaginatedResult<MemberGroupedCollectionView>> {
    return this.collectionsService.getMemberGrouped(query);
  }

  @Get('summary')
  @ApiOperation({
    summary:
      'Get collection financial summary distinguishing received cash vs allocated month dues (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Collection summary retrieved successfully' })
  async getSummary(
    @Query() query: CollectionQueryDto,
  ): Promise<{ message: string; data: CollectionSummaryView }> {
    const summary = await this.collectionsService.getSummary(query);
    return {
      message: 'Collection summary retrieved successfully',
      data: summary,
    };
  }

  @Get('groups/:groupId')
  @ApiOperation({ summary: 'List collection obligations for a specific group (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group collection obligations retrieved successfully' })
  findByGroup(
    @Param('groupId') groupId: string,
    @Query() query: CollectionQueryDto,
  ): Promise<PaginatedResult<CollectionItemView>> {
    return this.collectionsService.findByGroup(groupId, query);
  }

  @Get('members/:memberId')
  @ApiOperation({ summary: 'List collection obligations for a specific member (Admin only)' })
  @ApiParam({ name: 'memberId', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 200, description: 'Member collection obligations retrieved successfully' })
  findByMember(
    @Param('memberId') memberId: string,
    @Query() query: CollectionQueryDto,
  ): Promise<PaginatedResult<CollectionItemView>> {
    return this.collectionsService.findByMember(memberId, query);
  }
}
