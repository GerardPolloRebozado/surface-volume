import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class WebhookAckDto {
  @ApiProperty({ example: true })
  ok: boolean;
}

export class SlackEventAckDto {
  @ApiPropertyOptional({ example: true })
  ok?: boolean;

  @ApiPropertyOptional({
    description: 'Echoed back for the Slack URL verification handshake',
  })
  challenge?: string;
}
