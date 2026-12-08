import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { UserRole, UserStatus } from '../generated/prisma/client';

export class AdminUserDto {
  @ApiProperty() id: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true }) username: string | null;
  @ApiProperty({ enum: UserRole, enumName: 'UserRole' }) role: UserRole;
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' }) status: UserStatus;
  @ApiProperty() createdAt: Date;
}

export class AdminUserRowDto {
  @ApiProperty() id: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true }) username: string | null;
  @ApiProperty({ enum: UserRole, enumName: 'UserRole' }) role: UserRole;
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' }) status: UserStatus;
  @ApiProperty() emailVerified: boolean;
  @ApiProperty() createdAt: Date;
  @ApiProperty() workflowCount: number;
  @ApiProperty() connectionCount: number;
}

export class AdminUserPageDto {
  @ApiProperty({ type: [AdminUserRowDto] }) items: AdminUserRowDto[];
  @ApiProperty() total: number;
  @ApiProperty() limit: number;
  @ApiProperty() offset: number;
}

export class SuspendUserDto {
  @ApiProperty({
    maxLength: 500,
    description: 'Shown to the user and sent to them by email',
  })
  reason: string;
}

export class AdminSuspensionDto extends AdminUserDto {
  @ApiProperty({
    description:
      'False when the account was suspended but the email could not be sent',
  })
  notified: boolean;
}

export class SetUserRoleDto {
  @ApiProperty({ enum: UserRole, enumName: 'UserRole' })
  @IsEnum(UserRole)
  role: UserRole;
}

export class AdminAppDto {
  @ApiProperty() appId: string;
  @ApiProperty() disabled: boolean;
}

export class AdminConnectionDto {
  @ApiProperty() connectionId: string;
  @ApiProperty() disabled: boolean;
}

export class AuditQueryDto {
  @ApiPropertyOptional({ description: 'Page size, 1-200, default 50' })
  @IsOptional()
  @IsString()
  limit?: string;

  @ApiPropertyOptional({ description: 'Return rows with id below this cursor' })
  @IsOptional()
  @IsString()
  before?: string;
}

export class AuditEntryDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ nullable: true }) actorId: string | null;
  @ApiProperty() actorType: string;
  @ApiProperty() action: string;
  @ApiPropertyOptional({ nullable: true }) targetType: string | null;
  @ApiPropertyOptional({ nullable: true }) targetId: string | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() metadata: unknown;
}
