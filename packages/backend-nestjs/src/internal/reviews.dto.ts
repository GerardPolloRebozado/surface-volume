import { ApiProperty } from '@nestjs/swagger';

export type ReviewDecisionAction = 'approve' | 'reject' | 'edit';

export class DecideReviewDto {
  @ApiProperty({ enum: ['approve', 'reject', 'edit'] })
  action!: ReviewDecisionAction;

  @ApiProperty({
    required: false,
    description: 'Edited value (required for action "edit").',
  })
  value?: unknown;

  @ApiProperty({ required: false })
  comment?: string;
}

export class ReviewTaskResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({
    enum: ['pending', 'approved', 'rejected', 'edited', 'expired'],
  })
  status!: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  proposedOutput!: unknown;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  finalOutput?: unknown;

  @ApiProperty({ nullable: true })
  comment?: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ nullable: true })
  decidedAt?: Date | null;

  @ApiProperty()
  expiresAt!: Date;

  @ApiProperty()
  runId!: string;

  @ApiProperty()
  workflowId!: string;

  @ApiProperty()
  runStatus!: string;

  @ApiProperty()
  nodeId!: string;
}
