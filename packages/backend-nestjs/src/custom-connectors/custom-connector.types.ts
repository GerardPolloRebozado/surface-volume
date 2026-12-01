export type CustomFieldType =
  'string' | 'text' | 'number' | 'boolean' | 'select' | 'datetime' | 'json';

export interface CustomField {
  key: string;
  label: string;
  type: CustomFieldType;
  required?: boolean;
  secret?: boolean;
  helpText?: string;
  default?: unknown;
  choices?: Record<string, string>;
}

export interface CustomCall {
  id?: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  outputs?: Record<string, string>;
  retryable?: boolean;
}

export interface CustomAction {
  key: string;
  name: string;
  description?: string;
  inputs: CustomField[];
  outputs: CustomField[];
  calls: CustomCall[];
}

export interface CustomTrigger {
  key: string;
  name: string;
  description?: string;
  intervalSec: number;
  url: string;
  headers?: Record<string, string>;
  itemsPath: string;
  idKey: string;
  dataKeys: Record<string, string>;
}

export interface CustomConnectorSpec {
  name: string;
  color?: string;
  icon?: string;
  auth: {
    type: 'none' | 'api_key';
    fields?: CustomField[];
    tokenField?: string;
  };
  verifyUrl?: string;
  authHeaders?: Record<string, string>;
  actions: CustomAction[];
  triggers: CustomTrigger[];
}
