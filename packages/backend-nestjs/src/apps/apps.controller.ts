import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { apps } from './index';
import { AppCatalogueDto } from './apps.dto';
import { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import { toAppCatalogueDto } from './apps.catalogue';

@ApiTags('apps')
@Controller('apps')
export class AppsController {
  constructor(private readonly custom: CustomConnectorService) {}

  @Get()
  @ApiOperation({
    summary: 'List installed and user-defined app definitions',
  })
  @ApiOkResponse({ type: [AppCatalogueDto] })
  async list(@CurrentUser() user: { id: string }): Promise<AppCatalogueDto[]> {
    const custom = await this.custom.appsForUser(user.id);
    return [...apps, ...custom].map(toAppCatalogueDto);
  }
}
