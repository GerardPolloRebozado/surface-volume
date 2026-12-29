import { ApiProperty, ApiPropertyOptions } from '@nestjs/swagger';
import {
  ErrorKind,
  RunMode,
  RunStatus,
  StepStatus,
} from '../generated/prisma/client';

const JSON_OBJECT: ApiPropertyOptions = {
  type: 'object',
  additionalProperties: true,
  nullable: true,
};

export class RunDto {
  @ApiProperty() id: string;
  @ApiProperty() workflowId: string;
  @ApiProperty() versionId: string;
  @ApiProperty({ enum: RunMode, enumName: 'RunMode' }) mode: RunMode;
  @ApiProperty({ enum: RunStatus, enumName: 'RunStatus' }) status: RunStatus;
  @ApiProperty({ format: 'date-time' }) queuedAt: Date;
  @ApiProperty({ nullable: true, format: 'date-time' })
  startedAt: Date | null;
  @ApiProperty({ nullable: true, format: 'date-time' })
  finishedAt: Date | null;
  @ApiProperty({ nullable: true }) errorNodeId: string | null;
  @ApiProperty({ enum: ErrorKind, enumName: 'ErrorKind', nullable: true })
  errorKind: ErrorKind | null;
  @ApiProperty({ nullable: true }) errorMessage: string | null;
}

export class RunWorkflowNameDto {
  @ApiProperty() name: string;
}

export class RunWithWorkflowDto extends RunDto {
  @ApiProperty({ type: () => RunWorkflowNameDto })
  workflow: RunWorkflowNameDto;
}

export class RunStepDto {
  @ApiProperty() id: string;
  @ApiProperty() runId: string;
  @ApiProperty() nodeId: string;
  @ApiProperty() nodeType: string;
  @ApiProperty() seq: number;
  @ApiProperty() iteration: number;
  @ApiProperty({ enum: StepStatus, enumName: 'StepStatus' })
  status: StepStatus;
  @ApiProperty({
    ...JSON_OBJECT,
    description: 'Inputs after substitution, secrets redacted',
  })
  inputs: unknown;
  @ApiProperty(JSON_OBJECT) outputs: unknown;
  @ApiProperty({ nullable: true }) branchTaken: string | null;
  @ApiProperty({ enum: ErrorKind, enumName: 'ErrorKind', nullable: true })
  errorKind: ErrorKind | null;
  @ApiProperty({ nullable: true }) errorMessage: string | null;
  @ApiProperty() attempts: number;
  @ApiProperty({ nullable: true, format: 'date-time' })
  startedAt: Date | null;
  @ApiProperty({ nullable: true, format: 'date-time' })
  finishedAt: Date | null;
}

export class RunDetailDto extends RunDto {
  @ApiProperty({ type: () => [RunStepDto] })
  steps: RunStepDto[];
}
