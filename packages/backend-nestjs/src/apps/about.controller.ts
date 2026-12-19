import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { apps } from './index';
import { toAppCatalogueDto } from './apps.catalogue';
import { AboutDto, CATALOGUE_SCHEMA_VERSION } from './apps.dto';

@Public()
@ApiTags('apps')
@Controller()
export class AboutController {
  @Get('about.json')
  @ApiOperation({
    summary:
      'Discover the built-in services, actions, triggers and their fields',
  })
  @ApiOkResponse({ type: AboutDto })
  discover(): AboutDto {
    return {
      schema_version: CATALOGUE_SCHEMA_VERSION,
      generated_at: new Date().toISOString(),
      services: apps.map(toAppCatalogueDto),
    };
  }
}
