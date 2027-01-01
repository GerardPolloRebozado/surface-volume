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

export class InspectedUserDto extends AdminUserDto {
  @ApiProperty({ nullable: true }) suspendedAt: Date | null;
  @ApiProperty({ nullable: true }) suspensionReason: string | null;
}

export class InspectedTriggerDto {
  @ApiProperty() appId: string;
  @ApiProperty() triggerKey: string;
  @ApiProperty() enabled: boolean;
  @ApiProperty({ nullable: true }) lastError: string | null;
}

export class InspectedGraphNodeDto {
  @ApiProperty() id: string;
  @ApiProperty() type: string;
  @ApiPropertyOptional() appId?: string;
  @ApiPropertyOptional() key?: string;
}

export class InspectedWorkflowDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true }) statusReason: string | null;
  @ApiProperty({ nullable: true }) lastRunAt: Date | null;
  @ApiProperty({ type: InspectedTriggerDto, nullable: true })
  trigger: InspectedTriggerDto | null;
  @ApiProperty({ type: [InspectedGraphNodeDto] })
  graph: InspectedGraphNodeDto[];
}

export class InspectedConnectionDto {
  @ApiProperty() id: string;
  @ApiProperty() appId: string;
  @ApiProperty() displayName: string;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true }) lastError: string | null;
  @ApiProperty({ nullable: true }) disabledByAdminAt: Date | null;
}

export class InspectedStepDto {
  @ApiProperty() id: string;
  @ApiProperty() nodeId: string;
  @ApiProperty() nodeType: string;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true }) errorKind: string | null;
  @ApiProperty({ nullable: true }) errorMessage: string | null;
  @ApiProperty({ nullable: true }) startedAt: Date | null;
  @ApiProperty({ nullable: true }) finishedAt: Date | null;
}

export class InspectedRunDto {
  @ApiProperty() id: string;
  @ApiProperty() workflowId: string;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true }) errorKind: string | null;
  @ApiProperty({ nullable: true }) errorMessage: string | null;
  @ApiProperty() queuedAt: Date;
  @ApiProperty({ nullable: true }) startedAt: Date | null;
  @ApiProperty({ nullable: true }) finishedAt: Date | null;
  @ApiProperty({ type: [InspectedStepDto] }) steps: InspectedStepDto[];
}

export class UserInspectionDto {
  @ApiProperty({ type: InspectedUserDto }) user: InspectedUserDto;
  @ApiProperty({ type: [InspectedWorkflowDto] })
  workflows: InspectedWorkflowDto[];
  @ApiProperty({ type: [InspectedConnectionDto] })
  connections: InspectedConnectionDto[];
  @ApiProperty({ type: [InspectedRunDto] }) runs: InspectedRunDto[];
}
