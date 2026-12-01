import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const KEY = /^[a-zA-Z][\w-]*$/;
const FIELD_TYPES = [
  'string',
  'text',
  'number',
  'boolean',
  'select',
  'datetime',
  'json',
];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export class CustomFieldDto {
  @ApiProperty()
  @IsString()
  @Matches(KEY)
  @MaxLength(64)
  key: string;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  label: string;

  @ApiProperty({ enum: FIELD_TYPES })
  @IsIn(FIELD_TYPES)
  type: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  secret?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  helpText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  choices?: Record<string, string>;
}

export class CustomAuthDto {
  @ApiProperty({ enum: ['none', 'api_key'] })
  @IsIn(['none', 'api_key'])
  type: string;

  @ApiPropertyOptional({ type: () => [CustomFieldDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomFieldDto)
  fields?: CustomFieldDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(KEY)
  tokenField?: string;
}

export class CustomCallDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(KEY)
  id?: string;

  @ApiProperty({ enum: METHODS })
  @IsIn(METHODS)
  method: string;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  url: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  headers?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  body?: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  outputs?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  retryable?: boolean;
}

export class CustomActionDto {
  @ApiProperty()
  @IsString()
  @Matches(KEY)
  key: string;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty({ type: () => [CustomFieldDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CustomFieldDto)
  inputs: CustomFieldDto[];

  @ApiProperty({ type: () => [CustomFieldDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CustomFieldDto)
  outputs: CustomFieldDto[];

  @ApiProperty({ type: () => [CustomCallDto] })
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => CustomCallDto)
  calls: CustomCallDto[];
}

export class CustomTriggerDto {
  @ApiProperty()
  @IsString()
  @Matches(KEY)
  key: string;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty()
  @IsInt()
  @Min(15)
  @Max(86400)
  intervalSec: number;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  url: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  headers?: Record<string, string>;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  itemsPath: string;

  @ApiProperty()
  @IsString()
  @Matches(KEY)
  idKey: string;

  @ApiProperty()
  @IsObject()
  dataKeys: Record<string, string>;
}

export class CustomConnectorSpecDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  icon?: string;

  @ApiProperty({ type: () => CustomAuthDto })
  @ValidateNested()
  @Type(() => CustomAuthDto)
  auth: CustomAuthDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  verifyUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  authHeaders?: Record<string, string>;

  @ApiProperty({ type: () => [CustomActionDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CustomActionDto)
  actions: CustomActionDto[];

  @ApiProperty({ type: () => [CustomTriggerDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomTriggerDto)
  triggers: CustomTriggerDto[];
}

export class CreateCustomConnectorDto {
  @ApiProperty()
  @IsString()
  @Matches(KEY)
  @MaxLength(64)
  slug: string;

  @ApiProperty({ type: () => CustomConnectorSpecDto })
  @ValidateNested()
  @Type(() => CustomConnectorSpecDto)
  spec: CustomConnectorSpecDto;
}

export class CustomConnectorResourceDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  appId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  version: number;

  @ApiProperty({ enum: ['active', 'disabled'] })
  status: string;

  @ApiProperty()
  spec: CustomConnectorSpecDto;
}
