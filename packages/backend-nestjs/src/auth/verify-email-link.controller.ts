import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { EmailVerificationService, Public } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiInvalidRequest } from '../common/api-invalid-request.decorator.js';
import { ErrorResponseDto } from '../common/error-response.dto.js';
import { VerifyEmailDto, VerifyEmailResponseDto } from './auth.dto.js';

@ApiTags('auth')
@Controller()
export class VerifyEmailLinkController {
  constructor(
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  @Public()
  @Get('verify-email')
  @ApiOperation({ summary: 'Verify email address from the mailed link' })
  @ApiOkResponse({
    description: 'Email successfully verified',
    type: VerifyEmailResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid or expired link',
    type: ErrorResponseDto,
  })
  @ApiInvalidRequest()
  async verify(
    @Query() query: VerifyEmailDto,
  ): Promise<VerifyEmailResponseDto> {
    const verified = await this.emailVerificationService.verify(query.token);
    if (!verified) {
      throw new BadRequestException('Invalid or expired link');
    }
    return { email: verified.email, emailVerified: true };
  }
}
