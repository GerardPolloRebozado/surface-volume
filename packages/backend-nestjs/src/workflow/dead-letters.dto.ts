import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class DeadLetterEntryDto {
  @ApiProperty() id: string;
  @ApiProperty() runId: string;
  @ApiProperty() workflowId: string;
  @ApiProperty() workflowName: string;
  @ApiProperty() nodeId: string;
  @ApiProperty() generation: number;
  @ApiProperty() attempts: number;
  @ApiProperty({ nullable: true }) errorKind: string | null;
  @ApiProperty({ nullable: true }) errorMessage: string | null;
  @ApiProperty({ enum: ['dead', 'replaying', 'replayed'] }) status: string;
  @ApiProperty() deadLetteredAt: Date;
  @ApiProperty({ nullable: true }) replayedAt: Date | null;
  @ApiProperty({ nullable: true }) replayRunId: string | null;
}

export class DeadLetterDetailDto extends DeadLetterEntryDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Resolved inputs of the failed step, without credentials',
  })
  inputs: Record<string, unknown>;
  @ApiProperty({ type: 'array', items: { type: 'object' } })
  attemptLog: unknown[];
}

export class ReplayDeadLetterDto {
  @ApiPropertyOptional({
    description:
      'Workflow version to replay against; defaults to the latest saved version',
  })
  @IsOptional()
  @IsUUID()
  versionId?: string;
}

export class ReplayResultDto {
  @ApiProperty() runId: string;
  @ApiProperty() stepId: string;
  @ApiProperty() deadLetterId: string;
}
