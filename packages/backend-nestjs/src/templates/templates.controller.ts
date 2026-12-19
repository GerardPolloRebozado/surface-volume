import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { TemplatesService } from './templates.service';
import {
  ExportTemplateDto,
  ImportTemplateDto,
  ListTemplatesDto,
  SetTemplateVisibilityDto,
  TemplateDetailDto,
  TemplateEntryDto,
  TemplateFileDto,
  UseTemplateDto,
} from './templates.dto';

@ApiTags('templates')
@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List marketplace and personal templates' })
  @ApiOkResponse({ type: [TemplateEntryDto] })
  list(
    @CurrentUser() user: { id: string },
    @Query() query: ListTemplatesDto,
  ): Promise<TemplateEntryDto[]> {
    return this.templates.list(user.id, query);
  }

  @Get('shared/:token')
  @ApiOperation({ summary: 'Read an unlisted template with its share token' })
  @ApiOkResponse({ type: TemplateDetailDto })
  shared(
    @CurrentUser() user: { id: string },
    @Param('token') token: string,
  ): Promise<TemplateDetailDto> {
    return this.templates.shared(user.id, token);
  }

  @Post('shared/:token/import')
  @ApiOperation({ summary: 'Copy an unlisted template into your own library' })
  @ApiCreatedResponse({ type: TemplateEntryDto })
  importShared(
    @CurrentUser() user: { id: string },
    @Param('token') token: string,
  ): Promise<TemplateEntryDto> {
    return this.templates.importShared(user.id, token);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read a template and its graph preview' })
  @ApiOkResponse({ type: TemplateDetailDto })
  detail(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<TemplateDetailDto> {
    return this.templates.detail(user.id, id);
  }

  @Post('export')
  @ApiOperation({ summary: 'Export a workflow as a portable template file' })
  @ApiOkResponse({ type: TemplateFileDto })
  export(
    @CurrentUser() user: { id: string },
    @Body() body: ExportTemplateDto,
  ): Promise<TemplateFileDto> {
    return this.templates.export(user.id, body.workflowId);
  }

  @Post('import')
  @ApiOperation({ summary: 'Validate and store a template file' })
  @ApiCreatedResponse({ type: TemplateEntryDto })
  import(
    @CurrentUser() user: { id: string },
    @Body() body: ImportTemplateDto,
  ): Promise<TemplateEntryDto> {
    return this.templates.import(user.id, body.file);
  }

  @Patch(':id/visibility')
  @ApiOperation({ summary: 'Publish, unlist or hide one of your templates' })
  @ApiOkResponse({ type: TemplateEntryDto })
  visibility(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: SetTemplateVisibilityDto,
  ): Promise<TemplateEntryDto> {
    return this.templates.setVisibility(user.id, id, body.visibility);
  }

  @Post(':id/use')
  @ApiOperation({ summary: 'Create a workflow from a template' })
  @ApiCreatedResponse()
  use(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: UseTemplateDto,
  ) {
    return this.templates.use(user.id, id, body.connections, body.token);
  }
}
