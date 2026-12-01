import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { apps } from './index';
import { AppCatalogueDto, AppFieldDto } from './apps.dto';
import { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import type { AppDefinition, InputField, OutputField } from '../workflow';

function fields(
  items: {
    key: string;
    label: string;
    type: string;
    required?: boolean;
    secret?: boolean;
    helpText?: string;
    default?: unknown;
    choices?: { value: string; label: string }[];
  }[],
): AppFieldDto[] {
  return items.map((field) => ({
    key: field.key,
    label: field.label,
    type: field.type,
    required: field.required,
    secret: field.secret,
    helpText: field.helpText,
    default: field.default,
    choices: field.choices
      ? Object.fromEntries(
          field.choices.map((choice) => [choice.value, choice.label]),
        )
      : undefined,
  }));
}

function toDto(app: AppDefinition): AppCatalogueDto {
  const authFields = 'fields' in app.auth ? app.auth.fields : [];
  const list = (items: InputField[] | OutputField[]) => fields(items);
  return {
    id: app.id,
    name: app.name,
    color: app.color,
    icon: app.icon,
    auth: { type: app.auth.type, fields: fields(authFields) },
    triggers: Object.fromEntries(
      Object.values(app.triggers).map((trigger) => [trigger.key, trigger.name]),
    ),
    actions: Object.fromEntries(
      Object.values(app.actions).map((action) => [action.key, action.name]),
    ),
    triggerFields: Object.fromEntries(
      Object.values(app.triggers).map((trigger) => [
        trigger.key,
        list(trigger.inputFields),
      ]),
    ),
    actionFields: Object.fromEntries(
      Object.values(app.actions).map((action) => [
        action.key,
        list(action.inputFields),
      ]),
    ),
    triggerOutputs: Object.fromEntries(
      Object.values(app.triggers).map((trigger) => [
        trigger.key,
        list(trigger.outputFields),
      ]),
    ),
    actionOutputs: Object.fromEntries(
      Object.values(app.actions).map((action) => [
        action.key,
        list(action.outputFields),
      ]),
    ),
  };
}

@ApiTags('apps')
@Controller('apps')
export class AppsController {
  constructor(private readonly custom: CustomConnectorService) {}

  @Get()
  @ApiOperation({ summary: 'List installed and user-defined app definitions' })
  @ApiOkResponse({ type: [AppCatalogueDto] })
  async list(@CurrentUser() user: { id: string }): Promise<AppCatalogueDto[]> {
    const custom = await this.custom.appsForUser(user.id);
    return [...apps, ...custom].map(toDto);
  }
}
