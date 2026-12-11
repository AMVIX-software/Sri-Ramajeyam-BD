import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { AuthService } from '@/modules/auth/auth.service';
import { ChangePasswordDto } from '@/modules/auth/dto/change-password.dto';
import { LoginDto } from '@/modules/auth/dto/login.dto';
import { RequestOtpDto } from '@/modules/auth/dto/request-otp.dto';
import { VerifyOtpDto } from '@/modules/auth/dto/verify-otp.dto';
import {
  AuthLoginResult,
  AuthRefreshResult,
  OtpRequestResult,
} from '@/modules/auth/types/auth.types';
import { SafeUser } from '@/modules/users/types/user.types';
import { parseAllowedOrigins } from '@/config/env.validation';

export const REFRESH_COOKIE_NAME = 'sr_refresh_token';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  private getRefreshCookiePath(): string {
    const prefix = this.configService.get<string>('app.apiPrefix', 'api/v1');
    return `/${prefix}/auth`;
  }

  private setRefreshCookie(res: Response, refreshToken: string, expiresAt: Date): void {
    const isProduction = this.configService.get<string>('app.nodeEnv') === 'production';
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: this.getRefreshCookiePath(),
      expires: expiresAt,
    });
  }

  private clearRefreshCookie(res: Response): void {
    const isProduction = this.configService.get<string>('app.nodeEnv') === 'production';
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: this.getRefreshCookiePath(),
    });
  }

  private assertAllowedOriginIfPresent(req: Request): void {
    const origin = req.headers.origin;
    if (!origin) return;

    const frontendUrl = this.configService.get<string>('app.frontendUrl', 'http://localhost:3000');
    const port = this.configService.get<number>('app.port', 5001);
    const nodeEnv = this.configService.get<string>('app.nodeEnv', 'development');

    const allowedOrigins = parseAllowedOrigins(frontendUrl);

    if (nodeEnv !== 'production') {
      allowedOrigins.push(`http://localhost:${port}`);
    }

    if (!allowedOrigins.includes(origin)) {
      throw new ForbiddenException('Invalid request origin.');
    }
  }

  private extractClientIp(req: Request): string {
    return req.ip || req.socket.remoteAddress || 'unknown';
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Administrator / password-enabled login',
    description:
      'Authenticates with phone number and password. Returns an access token in JSON and sets an HttpOnly refresh token cookie.',
  })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @ApiResponse({ status: 429, description: 'Too many failed login attempts' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string; data: AuthLoginResult }> {
    this.assertAllowedOriginIfPresent(req);
    const { loginResult, refreshToken, refreshExpiresAt } =
      await this.authService.loginWithPassword(dto, this.extractClientIp(req));
    this.setRefreshCookie(res, refreshToken, refreshExpiresAt);
    return {
      message: 'Login successful',
      data: loginResult,
    };
  }

  @Public()
  @Post('request-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request development member OTP',
    description:
      'Issues a 6-digit OTP for active MEMBER accounts in non-production environments. Returns a generic response to avoid account enumeration.',
  })
  @ApiResponse({ status: 200, description: 'Generic OTP dispatch response' })
  @ApiResponse({ status: 429, description: 'Cooldown or hourly OTP limit exceeded' })
  async requestOtp(
    @Body() dto: RequestOtpDto,
    @Req() req: Request,
  ): Promise<{ message: string; data: OtpRequestResult }> {
    const data = await this.authService.requestMemberOtp(dto, this.extractClientIp(req));
    return {
      message: 'If the account is eligible, an OTP will be sent.',
      data,
    };
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify member OTP and issue tokens',
    description:
      'Atomically verifies a single-use 6-digit OTP, returns an access token, and sets the HttpOnly refresh cookie.',
  })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 401, description: 'Invalid or expired OTP' })
  @ApiResponse({ status: 429, description: 'Too many failed verification attempts' })
  async verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string; data: AuthLoginResult }> {
    this.assertAllowedOriginIfPresent(req);
    const { loginResult, refreshToken, refreshExpiresAt } = await this.authService.verifyMemberOtp(
      dto,
      this.extractClientIp(req),
    );
    this.setRefreshCookie(res, refreshToken, refreshExpiresAt);
    return {
      message: 'Login successful',
      data: loginResult,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE_NAME)
  @ApiOperation({
    summary: 'Rotate refresh token and issue new access token',
    description:
      'Reads the HttpOnly refresh cookie, validates session state, rotates the refresh token atomically, and sets a new cookie.',
  })
  @ApiResponse({ status: 200, description: 'Token refreshed successfully' })
  @ApiResponse({ status: 401, description: 'Invalid, expired, or reused refresh token' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string; data: AuthRefreshResult }> {
    this.assertAllowedOriginIfPresent(req);
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const token = cookies?.[REFRESH_COOKIE_NAME];

    try {
      const { refreshResult, refreshToken, refreshExpiresAt } =
        await this.authService.refreshTokens(token);
      this.setRefreshCookie(res, refreshToken, refreshExpiresAt);
      return {
        message: 'Token refreshed successfully',
        data: refreshResult,
      };
    } catch (error) {
      this.clearRefreshCookie(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE_NAME)
  @ApiOperation({
    summary: 'Logout and revoke current session',
    description: 'Revokes the refresh session from MongoDB and clears the HttpOnly refresh cookie.',
  })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string; data: { loggedOut: boolean } }> {
    this.assertAllowedOriginIfPresent(req);
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    await this.authService.logout(cookies?.[REFRESH_COOKIE_NAME]);
    this.clearRefreshCookie(res);
    return {
      message: 'Logged out successfully',
      data: { loggedOut: true },
    };
  }

  @Get('me')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get currently authenticated user profile' })
  @ApiResponse({ status: 200, description: 'Profile retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  async getMe(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeUser }> {
    const profile = await this.authService.getCurrentProfile(user.userId);
    return {
      message: 'Profile retrieved successfully',
      data: profile,
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Change current password and revoke all active sessions',
    description:
      'Validates current password on a password-enabled account, updates hash, revokes all sessions, and clears refresh cookie.',
  })
  @ApiResponse({ status: 200, description: 'Password changed successfully. Please log in again.' })
  @ApiResponse({ status: 400, description: 'Validation error or OTP-only account' })
  @ApiResponse({ status: 401, description: 'Current password incorrect or unauthenticated' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string; data: { passwordChanged: boolean } }> {
    await this.authService.changePassword(user.userId, dto);
    this.clearRefreshCookie(res);
    return {
      message: 'Password changed successfully. Please log in again.',
      data: { passwordChanged: true },
    };
  }
}
