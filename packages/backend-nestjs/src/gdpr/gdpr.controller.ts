import { CurrentUser } from '@nestjs/authentication';
import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GdprService } from './gdpr.service';
import {
  ErasureResultDto,
  GdprExportDto,
  RetentionResultDto,
} from './gdpr.dto';

@ApiTags('gdpr')
@Controller('gdpr')
export class GdprController {
  constructor(private readonly gdpr: GdprService) {}

  @Get('export')
  @ApiOperation({ summary: 'Export the current user data as JSON' })
  @ApiOkResponse({ type: GdprExportDto })
  export(@CurrentUser() user: { id: string }): Promise<GdprExportDto> {
    return this.gdpr.export(user.id);
  }

  @Post('erasure')
  @HttpCode(200)
  @ApiOperation({ summary: 'Erase the current user account and personal data' })
  @ApiOkResponse({ type: ErasureResultDto })
  erase(@CurrentUser() user: { id: string }): Promise<ErasureResultDto> {
    return this.gdpr.erase(user.id);
  }

  @Post('retention')
  @HttpCode(200)
  @ApiOperation({ summary: 'Apply the execution-record retention policy now' })
  @ApiOkResponse({ type: RetentionResultDto })
  prune(): Promise<RetentionResultDto> {
    return this.gdpr.prune();
  }
}
