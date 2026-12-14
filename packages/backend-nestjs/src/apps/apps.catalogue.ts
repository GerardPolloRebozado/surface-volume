import { AppCatalogueDto, AppFieldDto } from './apps.dto';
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

export function toAppCatalogueDto(app: AppDefinition): AppCatalogueDto {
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
    actionInstanceOutputs: Object.fromEntries(
      Object.values(app.actions)
        .filter((action) => action.instanceOutputsFrom)
        .map((action) => [action.key, action.instanceOutputsFrom as string]),
    ),
    actionPreview: Object.fromEntries(
      Object.values(app.actions)
        .filter((action) => action.preview)
        .map((action) => [action.key, true]),
    ),
  };
}
