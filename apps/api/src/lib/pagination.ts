import type { PaginationMeta } from '@virtuaops/shared';

export interface Pagination {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export function toPagination(input: { page: number; pageSize: number }): Pagination {
  return {
    page: input.page,
    pageSize: input.pageSize,
    skip: (input.page - 1) * input.pageSize,
    take: input.pageSize,
  };
}

export function paginationMeta(total: number, page: number, pageSize: number): PaginationMeta {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export function sortDirection(order: 'asc' | 'desc'): 'asc' | 'desc' {
  return order === 'asc' ? 'asc' : 'desc';
}
