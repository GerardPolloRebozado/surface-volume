import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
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
  TemplateEntryDto,
  TemplateFileDto,
  UseTemplateDto,
} from './templates.dto';

@ApiTags('templates')
@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List available workflow templates' })
  @ApiOkResponse({ type: [TemplateEntryDto] })
  list(@CurrentUser() user: { id: string }): Promise<TemplateEntryDto[]> {
    return this.templates.list(user.id);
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

  @Post(':id/use')
  @ApiOperation({ summary: 'Create a workflow from a template' })
  @ApiCreatedResponse()
  use(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: UseTemplateDto,
  ) {
    return this.templates.use(user.id, id, body.connections);
  }
}
