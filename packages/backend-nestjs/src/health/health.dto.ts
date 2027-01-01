import {
  ApiProperty,
  ApiPropertyOptions,
  ApiPropertyOptional,
} from '@nestjs/swagger';

const INDICATOR_RESULTS: ApiPropertyOptions = {
  type: 'object',
  description: 'Indicator name to its result; each result carries a status',
  additionalProperties: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string', enum: ['up', 'down'] } },
    additionalProperties: true,
  },
};

export class LivenessDto {
  @ApiProperty({ enum: ['ok'] })
  status: 'ok';

  @ApiProperty({ example: 'unknown' })
  commit: string;

  @ApiProperty({ example: 'unknown' })
  version: string;
}

export class ReadinessDto {
  @ApiProperty({ enum: ['ok', 'error', 'shutting_down'] })
  status: string;

  @ApiPropertyOptional(INDICATOR_RESULTS)
  info?: Record<string, unknown>;

  @ApiPropertyOptional(INDICATOR_RESULTS)
  error?: Record<string, unknown>;

  @ApiProperty(INDICATOR_RESULTS)
  details: Record<string, unknown>;
}
