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
