import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsUUID } from 'class-validator';

export const TEMPLATE_FORMAT = 'surface-volume/template';
export const TEMPLATE_FORMAT_VERSION = 1;

export class ExportTemplateDto {
  @ApiProperty() @IsUUID() workflowId: string;
}

export class ImportTemplateDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  file: Record<string, unknown>;
}

export class UseTemplateDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'appId to connectionId overrides',
  })
  @IsOptional()
  @IsObject()
  connections?: Record<string, string>;
}

export class TemplateFileDto {
  @ApiProperty({ example: TEMPLATE_FORMAT }) format: string;
  @ApiProperty({ example: TEMPLATE_FORMAT_VERSION }) version: number;
  @ApiProperty() exportedAt: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ type: [String] }) requiredApps: string[];
  @ApiProperty({ type: 'object', additionalProperties: true })
  definition: Record<string, unknown>;
  @ApiProperty() checksum: string;
}

export class TemplateEntryDto {
  @ApiProperty() id: string;
  @ApiProperty() slug: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ type: [String] }) requiredApps: string[];
  @ApiProperty() visibility: string;
  @ApiProperty() useCount: number;
}
