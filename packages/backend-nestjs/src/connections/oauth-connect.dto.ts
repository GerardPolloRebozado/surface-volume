import { ApiProperty } from '@nestjs/swagger';

export class OAuthAuthorizeResponseDto {
  @ApiProperty()
  url: string;
}
