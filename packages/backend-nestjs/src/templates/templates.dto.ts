import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { TemplateVisibility } from '../generated/prisma/client.js';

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  token?: string;
}

export class ListTemplatesDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) app?: string;
  @ApiPropertyOptional({ enum: ['mine', 'public'] })
  @IsOptional()
  @IsIn(['mine', 'public'])
  scope?: 'mine' | 'public';
  @ApiPropertyOptional({ enum: ['recent', 'popular'] })
  @IsOptional()
  @IsIn(['recent', 'popular'])
  sort?: 'recent' | 'popular';
}

export class SetTemplateVisibilityDto {
  @ApiProperty({ enum: TemplateVisibility, enumName: 'TemplateVisibility' })
  @IsEnum(TemplateVisibility)
  visibility: TemplateVisibility;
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
  @ApiPropertyOptional({ nullable: true }) authorName: string | null;
  @ApiProperty() createdAt: Date;
  @ApiPropertyOptional() shareToken?: string;
}

export class TemplateDetailDto extends TemplateEntryDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  definition: Record<string, unknown>;
}
