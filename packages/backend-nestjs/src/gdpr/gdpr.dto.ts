import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const GDPR_EXPORT_VERSION = 1;

export class GdprUserDto {
  @ApiProperty() id: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true }) username: string | null;
  @ApiPropertyOptional({ nullable: true }) displayName: string | null;
  @ApiProperty() locale: string;
  @ApiProperty() timezone: string;
  @ApiProperty() role: string;
  @ApiProperty() status: string;
  @ApiProperty() createdAt: Date;
}

export class GdprIdentityDto {
  @ApiProperty() provider: string;
  @ApiProperty() subject: string;
  @ApiPropertyOptional({ nullable: true }) emailAtLink: string | null;
  @ApiProperty() linkedAt: Date;
}

export class GdprConnectionDto {
  @ApiProperty() appId: string;
  @ApiProperty() displayName: string;
  @ApiProperty() status: string;
  @ApiProperty() createdAt: Date;
}

export class GdprWorkflowDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() status: string;
  @ApiProperty() version: number;
  @ApiProperty({ type: 'object', additionalProperties: true })
  definition: Record<string, unknown>;
}

export class GdprRunDto {
  @ApiProperty() id: string;
  @ApiProperty() workflowId: string;
  @ApiProperty() status: string;
  @ApiPropertyOptional({ nullable: true }) errorKind: string | null;
  @ApiProperty() queuedAt: Date;
  @ApiPropertyOptional({ nullable: true }) finishedAt: Date | null;
}

export class GdprConsentDto {
  @ApiProperty() kind: string;
  @ApiProperty() policyVersion: string;
  @ApiProperty() grantedAt: Date;
  @ApiPropertyOptional({ nullable: true }) withdrawnAt: Date | null;
}

export class GdprAuditDto {
  @ApiProperty() action: string;
  @ApiPropertyOptional({ nullable: true }) targetType: string | null;
  @ApiProperty() createdAt: Date;
}

export class GdprExportDto {
  @ApiProperty({ example: GDPR_EXPORT_VERSION }) schemaVersion: number;
  @ApiProperty() exportedAt: string;
  @ApiProperty({ type: GdprUserDto }) user: GdprUserDto;
  @ApiProperty({ type: [GdprIdentityDto] }) identities: GdprIdentityDto[];
  @ApiProperty({ type: [GdprConnectionDto] }) connections: GdprConnectionDto[];
  @ApiProperty({ type: [GdprWorkflowDto] }) workflows: GdprWorkflowDto[];
  @ApiProperty({ type: [GdprRunDto] }) runs: GdprRunDto[];
  @ApiProperty({ type: [GdprConsentDto] }) consents: GdprConsentDto[];
  @ApiProperty({ type: [GdprAuditDto] }) audit: GdprAuditDto[];
}

export class ErasureResultDto {
  @ApiProperty() status: string;
  @ApiProperty() subjectHash: string;
  @ApiProperty() connectionsDeleted: number;
  @ApiProperty() workflowsDeleted: number;
  @ApiProperty() runsDeleted: number;
}

export class RetentionResultDto {
  @ApiProperty() runsDeleted: number;
  @ApiProperty() payloadsCleared: number;
  @ApiProperty() cutoff: string;
}
