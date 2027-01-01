import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ErrorResponseDto {
  @ApiProperty({ example: 404 })
  statusCode: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Not Found',
  })
  message: string | string[];

  @ApiPropertyOptional({ example: 'Not Found' })
  error?: string;

  @ApiPropertyOptional({
    description: 'Machine-readable reason set by the authentication layer',
    example: 'unauthenticated',
  })
  errorCode?: string;
}

export class ReasonErrorResponseDto {
  @ApiProperty({ example: 'already_replaying' })
  reason: string;
}
