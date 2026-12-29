import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class OidcSignInProviderDto {
  @ApiProperty({ example: 'epitech', description: 'Provider id used in URLs' })
  id: string;

  @ApiProperty({
    example: 'Epitech',
    description: 'Human-readable provider name',
  })
  name: string;

  @ApiProperty({
    nullable: true,
    description: 'Icon shown on the sign-in button',
  })
  iconUrl: string | null;
}

export class OidcProvidersResponseDto {
  @ApiProperty({ type: [OidcSignInProviderDto] })
  providers: OidcSignInProviderDto[];
}

export class OidcAuthorizeQueryDto {
  @ApiPropertyOptional({
    example: 'epitech',
    description: 'Provider id; optional when a single provider is configured',
  })
  @IsOptional()
  @IsString()
  provider?: string;

  @ApiProperty({
    example: 'http://localhost:8080/auth/oidc/callback',
    description: 'Registered callback URL for this client',
  })
  @IsString()
  redirectUri: string;
}

export class OidcAuthorizeResponseDto {
  @ApiProperty({
    example: 'https://idp.example.com/authorize?client_id=...',
    description: 'Open this URL in a browser to start the OIDC login',
  })
  url: string;

  @ApiProperty({ description: 'Single-use login state' })
  state: string;
}

export class OidcCallbackQueryDto {
  @ApiPropertyOptional({
    description:
      'Authorization code returned by the provider; absent when the provider reports an error',
  })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({
    description: 'State returned unchanged by the provider',
  })
  @IsOptional()
  @IsString()
  state?: string;
}

export class OidcCallbackDto {
  @ApiProperty({ description: 'Authorization code returned by the provider' })
  @IsString()
  @MinLength(1)
  code: string;

  @ApiProperty({ description: 'State returned unchanged by the provider' })
  @IsString()
  @MinLength(1)
  state: string;

  @ApiProperty({
    description: 'The same redirect URI used in the authorize request',
    example: 'surfacevolume://auth/callback',
  })
  @IsString()
  redirectUri: string;
}

export class OidcUserDto {
  @ApiProperty({ example: '01932e6a-7b3c-7a8e-9c12-3456789abcde' })
  id: string;

  @ApiProperty({ example: 'user@example.com' })
  email: string;

  @ApiProperty({ example: 'johndoe' })
  username: string;

  @ApiProperty({ example: 'active' })
  status: string;
}

export class OidcCallbackResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiJ9...' })
  refreshToken: string;

  @ApiProperty({ type: OidcUserDto })
  user: OidcUserDto;
}

export class OidcLinkRequiredResponseDto {
  @ApiProperty({ example: 'LINK_REQUIRED' })
  code: 'LINK_REQUIRED';

  @ApiProperty({
    description: 'Short-lived token to confirm the link after a local sign-in',
  })
  linkToken: string;

  @ApiProperty({ example: 'user@example.com' })
  email: string;
}

export class OidcLinkDto {
  @ApiProperty({ description: 'Token returned with a LINK_REQUIRED response' })
  @IsString()
  @MinLength(1)
  linkToken: string;
}

export class OidcLinkResponseDto {
  @ApiProperty({ example: 'epitech' })
  provider: string;

  @ApiProperty({ example: true })
  linked: boolean;
}

export class OidcIdentityDto {
  @ApiProperty({ example: 'epitech' })
  provider: string;

  @ApiProperty({ description: "The provider's stable sub claim" })
  subject: string;

  @ApiPropertyOptional({ example: 'user@example.com', nullable: true })
  emailAtLink: string | null;

  @ApiProperty({ example: '2026-12-07T10:00:00.000Z' })
  linkedAt: Date;
}

export class OidcIdentitiesResponseDto {
  @ApiProperty({ type: [OidcIdentityDto] })
  identities: OidcIdentityDto[];
}

export class OidcUnlinkResponseDto {
  @ApiProperty({ example: true })
  success: boolean;
}
