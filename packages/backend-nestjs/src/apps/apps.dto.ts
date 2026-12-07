import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const CATALOGUE_SCHEMA_VERSION = '1.0';

export class AppFieldDto {
  @ApiProperty()
  key: string;

  @ApiProperty()
  label: string;

  @ApiProperty({
    enum: [
      'string',
      'text',
      'number',
      'boolean',
      'select',
      'datetime',
      'json',
      'file',
    ],
  })
  type: string;

  @ApiPropertyOptional()
  required?: boolean;

  @ApiPropertyOptional()
  secret?: boolean;

  @ApiPropertyOptional()
  helpText?: string;

  @ApiPropertyOptional()
  default?: unknown;

  @ApiPropertyOptional()
  color?: string;

  @ApiPropertyOptional()
  icon?: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  choices?: Record<string, string>;
}

export class AppAuthDto {
  @ApiProperty({
    enum: ['none', 'api_key', 'basic', 'oauth2', 'custom'],
  })
  type: string;

  @ApiProperty({ type: () => [AppFieldDto] })
  fields: AppFieldDto[];
}

export class AppCatalogueDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional()
  color?: string;

  @ApiPropertyOptional()
  icon?: string;

  @ApiProperty({ type: () => AppAuthDto })
  auth: AppAuthDto;

  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  triggers: Record<string, string>;

  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  actions: Record<string, string>;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'object' },
  })
  triggerFields: Record<string, AppFieldDto[]>;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'object' },
  })
  actionFields: Record<string, AppFieldDto[]>;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'object' },
  })
  triggerOutputs: Record<string, AppFieldDto[]>;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'object' },
  })
  actionOutputs: Record<string, AppFieldDto[]>;
}

export class AboutDto {
  @ApiProperty({
    description: 'Version of the discovery payload schema',
    example: CATALOGUE_SCHEMA_VERSION,
  })
  schema_version: string;

  @ApiProperty({
    description: 'Time the payload was generated',
    format: 'date-time',
  })
  generated_at: string;

  @ApiProperty({
    type: () => [AppCatalogueDto],
    description: 'Built-in services, actions, triggers and their field schemas',
  })
  services: AppCatalogueDto[];
}
