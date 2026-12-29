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
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CustomConnectorService } from './custom-connector.service';
import {
  CreateCustomConnectorDto,
  CustomConnectorResourceDto,
} from './custom-connector.dto';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ErrorResponseDto } from '../common/error-response.dto';

@ApiTags('custom-connectors')
@ApiAuthenticated()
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
  @ApiOperation({ summary: 'Read one custom connector' })
  @ApiOkResponse({ type: CustomConnectorResourceDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  get(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.connectors.get(user.id, id);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a custom connector from a declarative spec',
  })
  @ApiCreatedResponse({ type: CustomConnectorResourceDto })
  @ApiBadRequestResponse({
    description: 'The spec is invalid',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'You already have a custom connector with this slug',
    type: ErrorResponseDto,
  })
  create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateCustomConnectorDto,
  ) {
    return this.connectors.create(user.id, body);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Publish a new version of a custom connector' })
  @ApiOkResponse({ type: CustomConnectorResourceDto })
  @ApiBadRequestResponse({
    description: 'The spec is invalid',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'You already have a custom connector with this slug',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: CreateCustomConnectorDto,
  ) {
    return this.connectors.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a custom connector' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  remove(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.connectors.remove(user.id, id);
  }
}
