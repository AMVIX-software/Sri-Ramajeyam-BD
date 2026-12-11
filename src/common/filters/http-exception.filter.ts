import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiErrorResponse } from '@/common/types/api-response.types';

interface HttpExceptionBody {
  message?: string | string[];
  error?: string;
}

interface ClientRequestError extends Error {
  status: number;
  type?: string;
  expose?: boolean;
}

function isClientRequestError(exception: unknown): exception is ClientRequestError {
  if (!(exception instanceof Error)) return false;
  const candidate = exception as Partial<ClientRequestError>;
  return (
    typeof candidate.status === 'number' &&
    candidate.status >= 400 &&
    candidate.status < 500 &&
    candidate.expose === true &&
    typeof candidate.type === 'string'
  );
}

/**
 * Global exception filter returning a uniform JSON error envelope across all endpoints.
 * Never exposes internal stack traces in production.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: string[] = [];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const body = exceptionResponse as HttpExceptionBody;
        if (Array.isArray(body.message)) {
          message = 'Validation failed';
          errors = body.message;
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else if (typeof body.error === 'string') {
          message = body.error;
        }
      }
    } else if (isClientRequestError(exception)) {
      // body-parser errors (malformed JSON, payload too large, bad encoding) are client errors,
      // not server failures. Return a generic message without echoing the raw parser detail.
      statusCode = exception.status;
      message = exception.status === 413 ? 'Request body is too large.' : 'Malformed request body.';
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}: ${exception.message}`,
        exception.stack,
      );
      if (process.env.NODE_ENV !== 'production') {
        errors = [exception.message];
      }
    }

    const payload: ApiErrorResponse = {
      success: false,
      statusCode,
      message,
      errors,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(statusCode).json(payload);
  }
}
