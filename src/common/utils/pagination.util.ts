import { PaginationMeta } from '@/common/types/api-response.types';
import { PaginationQuery } from '@/common/types/pagination.types';

export function normalizePagination(page = 1, limit = 10, maxLimit = 100): PaginationQuery {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  const safeLimit =
    Number.isFinite(limit) && limit >= 1 ? Math.min(maxLimit, Math.floor(limit)) : 10;
  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  };
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}
