import { ApiProperty } from '@nestjs/swagger';
import { FilePurpose } from '../generated/prisma/client.js';

export class CreateFileDto {
  @ApiProperty({ example: 'voice-note.wav' })
  filename!: string;

  @ApiProperty({ example: 'audio/wav' })
  mime!: string;

  @ApiProperty({ description: 'File contents, base64-encoded.' })
  contentBase64!: string;

  @ApiProperty({
    enum: FilePurpose,
    required: false,
    default: FilePurpose.ai_input,
  })
  purpose?: FilePurpose;
}

export class FileResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  filename!: string;

  @ApiProperty()
  mime!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty()
  sha256!: string;

  @ApiProperty({ enum: FilePurpose })
  purpose!: FilePurpose;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ nullable: true })
  expiresAt!: Date | null;
}
