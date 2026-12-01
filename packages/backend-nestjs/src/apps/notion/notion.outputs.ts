import type { OutputField } from '../../workflow';

export const pageOutputFields: OutputField[] = [
  { key: 'page_id', label: 'Page ID', type: 'string' },
  { key: 'url', label: 'URL', type: 'string' },
  { key: 'title', label: 'Title', type: 'string' },
  { key: 'created_time', label: 'Created at', type: 'datetime' },
  { key: 'created_by', label: 'Created by (user ID)', type: 'string' },
  { key: 'properties', label: 'Properties', type: 'json' },
];

export const pageSample: Record<string, unknown> = {
  page_id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  url: 'https://www.notion.so/Login-button-does-nothing-1a2b3c4d5e6f4a7b8c9d0e1f2a3b4c5d',
  title: 'Login button does nothing',
  created_time: '2026-11-19T09:30:00.000Z',
  created_by: '9f8e7d6c-5b4a-4321-8fed-cba987654321',
  properties: {
    Name: {
      id: 'title',
      type: 'title',
      title: [{ plain_text: 'Login button does nothing' }],
    },
    Status: { id: 'abcd', type: 'status', status: { name: 'Open' } },
  },
};

export const propertyChangeOutputFields: OutputField[] = [
  { key: 'page_id', label: 'Page ID', type: 'string' },
  { key: 'url', label: 'URL', type: 'string' },
  { key: 'title', label: 'Title', type: 'string' },
  { key: 'property', label: 'Property', type: 'string' },
  { key: 'old_value', label: 'Old value', type: 'string' },
  { key: 'new_value', label: 'New value', type: 'string' },
  { key: 'last_edited_time', label: 'Last edited at', type: 'datetime' },
];

export const propertyChangeSample: Record<string, unknown> = {
  page_id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  url: 'https://www.notion.so/Fix-login-1a2b3c4d5e6f4a7b8c9d0e1f2a3b4c5d',
  title: 'Fix login',
  property: 'Status',
  old_value: 'In progress',
  new_value: 'Done',
  last_edited_time: '2026-11-20T16:42:00.000Z',
};
