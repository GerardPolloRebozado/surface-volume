import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MinLength,
  IsUrl,
} from 'class-validator';

export class OidcProviderDto {
  @ApiProperty({ example: '01932e6a-7b3c-7a8e-9c12-3456789abcde' })
  id: string;

  @ApiProperty({ example: 'GitHub' })
  name: string;

  @ApiProperty({ example: 'https://github.com' })
  issuer: string;

  @ApiProperty({ example: 'Iv1.xxx...' })
  clientId: string;

  @ApiProperty({
    description:
      'Whether a client secret is stored; the secret is never returned',
  })
  hasClientSecret: boolean;

  @ApiProperty({ example: 'openid profile email' })
  scopes: string;

  @ApiProperty({ example: true })
  enabled: boolean;

  @ApiProperty({
    nullable: true,
    example: '2026-12-07T10:00:00.000Z',
    description: 'Null for a provider configured through the environment',
  })
  createdAt: Date | null;

  @ApiProperty({
    nullable: true,
    example: '2026-12-07T10:00:00.000Z',
    description: 'Null for a provider configured through the environment',
  })
  updatedAt: Date | null;
}

export class CreateOidcProviderDto {
  @ApiProperty({ example: 'GitHub' })
  @IsString()
  @MinLength(1)
  name: string;

  @ApiProperty({ example: 'https://github.com' })
  @IsString()
  @IsUrl({}, { message: 'Issuer must be a valid URL' })
  issuer: string;

  @ApiProperty({ example: 'Iv1.xxx...' })
  @IsString()
  @MinLength(1)
  clientId: string;

  @ApiPropertyOptional({ example: '...' })
  @IsOptional()
  @IsString()
  clientSecret?: string | null;

  @ApiPropertyOptional({ example: 'openid profile email' })
  @IsOptional()
  @IsString()
  scopes?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateOidcProviderDto {
  @ApiPropertyOptional({ example: 'GitHub' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @ApiPropertyOptional({ example: 'https://github.com' })
  @IsOptional()
  @IsString()
  @IsUrl({}, { message: 'Issuer must be a valid URL' })
  issuer?: string;

  @ApiPropertyOptional({ example: 'Iv1.xxx...' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  clientId?: string;

  @ApiPropertyOptional({ example: '...' })
  @IsOptional()
  @IsString()
  clientSecret?: string | null;

  @ApiPropertyOptional({ example: 'openid profile email' })
  @IsOptional()
  @IsString()
  scopes?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
