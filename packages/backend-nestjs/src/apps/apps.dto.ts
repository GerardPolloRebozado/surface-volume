import {
  ApiProperty,
  ApiPropertyOptions,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { IsObject } from 'class-validator';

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

  @ApiPropertyOptional({
    oneOf: [
      { type: 'string' },
      { type: 'number' },
      { type: 'boolean' },
      { type: 'array', items: { type: 'string' } },
      { type: 'object', additionalProperties: true },
    ],
  })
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

const FIELDS_BY_KEY: ApiPropertyOptions = {
  type: 'object',
  additionalProperties: {
    type: 'array',
    items: { $ref: getSchemaPath(AppFieldDto) },
  },
};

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

  @ApiProperty(FIELDS_BY_KEY)
  triggerFields: Record<string, AppFieldDto[]>;

  @ApiProperty(FIELDS_BY_KEY)
  actionFields: Record<string, AppFieldDto[]>;

  @ApiProperty(FIELDS_BY_KEY)
  triggerOutputs: Record<string, AppFieldDto[]>;

  @ApiProperty(FIELDS_BY_KEY)
  actionOutputs: Record<string, AppFieldDto[]>;

  @ApiProperty({
    description:
      'Actions whose published keys are declared per node: action key to the input key that holds the declaration',
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  actionInstanceOutputs: Record<string, string>;

  @ApiProperty({
    description: 'Actions that can show the request they would send',
    type: 'object',
    additionalProperties: { type: 'boolean' },
  })
  actionPreview: Record<string, boolean>;
}

export class PreviewActionDto {
  @ApiProperty({
    description: 'The node inputs; {{ }} references are left unresolved',
    example: { text: 'The app crashes on login', categories: 'bug, question' },
  })
  @IsObject()
  inputs: Record<string, unknown>;
}

export class PreviewActionResponseDto {
  @ApiProperty({
    description: 'What the action would send, without sending it',
    type: 'object',
    additionalProperties: true,
  })
  request: Record<string, unknown>;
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
