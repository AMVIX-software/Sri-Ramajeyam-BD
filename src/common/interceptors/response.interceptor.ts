import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiSuccessResponse, PaginationMeta } from '@/common/types/api-response.types';

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
  message?: string;
}

export interface MessageDataResult<T> {
  data: T;
  message: string;
}

function isPaginatedResult<T>(value: unknown): value is PaginatedResult<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    'meta' in value &&
    Array.isArray((value as PaginatedResult<T>).items)
  );
}

function isMessageDataResult<T>(value: unknown): value is MessageDataResult<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    'message' in value &&
    typeof (value as MessageDataResult<T>).message === 'string'
  );
}

function isAlreadyWrapped<T>(value: unknown): value is ApiSuccessResponse<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    (value as ApiSuccessResponse<T>).success === true &&
    'data' in value
  );
}

/**
 * Wraps standard JSON responses into `{ success: true, message, data, meta? }`.
 * Automatically skips binary StreamableFile downloads.
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<unknown> | StreamableFile
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<unknown> | StreamableFile> {
    const res = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      map((result) => {
        if (result instanceof StreamableFile) {
          return result;
        }
        const contentType = String(res.getHeader('Content-Type') ?? '');
        if (
          contentType.includes('application/pdf') ||
          contentType.includes('text/csv') ||
          contentType.includes(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ) ||
          contentType.includes('text/html')
        ) {
          return result as unknown as StreamableFile;
        }
        if (isAlreadyWrapped(result)) {
          return result;
        }
        if (isPaginatedResult(result)) {
          return {
            success: true,
            message: result.message ?? 'Data retrieved successfully',
            data: result.items,
            meta: result.meta,
          };
        }
        if (isMessageDataResult(result)) {
          return {
            success: true,
            message: result.message,
            data: result.data,
          };
        }
        return {
          success: true,
          message: 'Operation completed successfully',
          data: result,
        };
      }),
    );
  }
}
