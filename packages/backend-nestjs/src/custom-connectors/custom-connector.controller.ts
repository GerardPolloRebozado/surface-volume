import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CustomConnectorService } from './custom-connector.service';
import {
  CreateCustomConnectorDto,
  CustomConnectorResourceDto,
} from './custom-connector.dto';

@ApiTags('custom-connectors')
@Controller('custom-connectors')
export class CustomConnectorController {
  constructor(private readonly connectors: CustomConnectorService) {}

  @Get()
  @ApiOperation({ summary: 'List custom connectors owned by the current user' })
  @ApiOkResponse({ type: [CustomConnectorResourceDto] })
  list(@CurrentUser() user: { id: string }) {
    return this.connectors.list(user.id);
  }

  @Get(':id')
  @ApiOkResponse({ type: CustomConnectorResourceDto })
  get(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.connectors.get(user.id, id);
  }

  @Post()
  @ApiCreatedResponse({ type: CustomConnectorResourceDto })
  create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateCustomConnectorDto,
  ) {
    return this.connectors.create(user.id, body);
  }

  @Put(':id')
  @ApiOkResponse({ type: CustomConnectorResourceDto })
  update(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: CreateCustomConnectorDto,
  ) {
    return this.connectors.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.connectors.remove(user.id, id);
  }
}
