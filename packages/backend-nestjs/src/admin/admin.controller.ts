import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ApiInvalidRequest } from '../common/api-invalid-request.decorator';
import { UserRole, UserStatus } from '../generated/prisma/client';
import {
  AdminService,
  AdminUserPage,
  UserInspection,
  UserListQuery,
} from './admin.service';
import { AuditRow, AuditService } from '../audit/audit.service';
import { Roles } from './admin.roles';
import { RolesGuard } from './roles.guard';
import {
  AdminAppDto,
  AdminConnectionDto,
  AdminSuspensionDto,
  AdminUserPageDto,
  SuspendUserDto,
  AdminUserDto,
  AuditEntryDto,
  AuditQueryDto,
  SetUserRoleDto,
  UserInspectionDto,
} from './admin.dto';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ErrorResponseDto } from '../common/error-response.dto';
import { PrismaService } from '../prisma/prisma.service';
import { apps } from '../apps/index';

@ApiTags('admin')
@ApiAuthenticated()
@ApiForbiddenResponse({
  description: 'Administrator role required',
  type: ErrorResponseDto,
})
@UseGuards(RolesGuard)
@Roles(UserRole.admin)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('users')
  @ApiOperation({ summary: 'Search and page users (administrator)' })
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'Email or username contains',
  })
  @ApiQuery({ name: 'status', required: false, enum: UserStatus })
  @ApiQuery({ name: 'role', required: false, enum: UserRole })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1-100, default 25',
  })
  @ApiQuery({ name: 'offset', required: false, description: 'Default 0' })
  @ApiOkResponse({ type: AdminUserPageDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  listUsers(@Query() query: UserListQuery): Promise<AdminUserPage> {
    return this.admin.listUsers(query);
  }

  @Get('users/:id')
  @ApiOperation({
    summary:
      'Inspect a user AREA: workflow graph, connection status, run history. Never credentials.',
  })
  @ApiOkResponse({ type: UserInspectionDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  inspectUser(
    @CurrentUser() actor: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserInspection> {
    return this.admin.inspectUser(actor, id);
  }

  @Post('users/:id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Suspend a user with a reason: blocks sign-in, pauses triggers, emails the user',
  })
  @ApiOkResponse({ type: AdminSuspensionDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  suspend(
    @CurrentUser() actor: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SuspendUserDto,
  ): Promise<AdminSuspensionDto> {
    return this.admin.suspendUser(actor, id, body?.reason);
  }

  @Post('users/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reactivate a suspended user and resume their paused triggers',
  })
  @ApiOkResponse({ type: AdminUserDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  reactivate(
    @CurrentUser() actor: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUserDto> {
    return this.admin.reactivateUser(actor, id);
  }

  @Post('users/:id/role')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Promote or demote a user' })
  @ApiOkResponse({ type: AdminUserDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiInvalidRequest()
  setRole(
    @CurrentUser() actor: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SetUserRoleDto,
  ): Promise<AdminUserDto> {
    return this.admin.setUserRole(actor, id, body.role);
  }

  @Get('apps')
  @ApiOperation({
    summary: 'List catalogue apps with their administrative disable state',
  })
  @ApiOkResponse({ type: [AdminAppDto] })
  async listApps(): Promise<AdminAppDto[]> {
    const disabled = await this.prisma.disabledApp.findMany({
      select: { appId: true },
    });
    const disabledIds = new Set(disabled.map((row) => row.appId));
    return apps.map((app) => ({
      appId: app.id,
      disabled: disabledIds.has(app.id),
    }));
  }

  @Post('apps/:appId/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable a catalogue app for every user' })
  @ApiOkResponse({ type: AdminAppDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  disableApp(
    @CurrentUser() actor: { id: string },
    @Param('appId') appId: string,
  ): Promise<AdminAppDto> {
    return this.admin.setAppDisabled(actor, appId, true);
  }

  @Post('apps/:appId/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Re-enable a disabled catalogue app' })
  @ApiOkResponse({ type: AdminAppDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  enableApp(
    @CurrentUser() actor: { id: string },
    @Param('appId') appId: string,
  ): Promise<AdminAppDto> {
    return this.admin.setAppDisabled(actor, appId, false);
  }

  @Post('connections/:id/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Disable one user connection; only an administrator can re-enable it',
  })
  @ApiOkResponse({ type: AdminConnectionDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  disableConnection(
    @CurrentUser() actor: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminConnectionDto> {
    return this.admin.setConnectionDisabled(actor, id, true);
  }

  @Post('connections/:id/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Re-enable an administratively disabled connection',
  })
  @ApiOkResponse({ type: AdminConnectionDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  enableConnection(
    @CurrentUser() actor: { id: string },
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminConnectionDto> {
    return this.admin.setConnectionDisabled(actor, id, false);
  }

  @Get('audit')
  @ApiOperation({
    summary: 'Read the audit log, newest first, cursor-paginated',
  })
  @ApiOkResponse({ type: [AuditEntryDto] })
  @ApiInvalidRequest()
  listAudit(@Query() query: AuditQueryDto): Promise<AuditRow[]> {
    return this.audit.list({
      limit: query.limit,
      before: query.before,
    });
  }
}
