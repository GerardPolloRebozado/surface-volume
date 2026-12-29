import type {
  Workflow,
  WorkflowNode,
  TriggerNode,
  Link,
  Condition,
  ActionNode,
  FilterNode,
  DelayNode,
  BranchNode,
  LoopNode,
  RetryOptions,
} from '../backend-nestjs/src/workflow/workflow.types'

export type {
  Workflow,
  WorkflowNode,
  TriggerNode,
  Link,
  Condition,
  ActionNode,
  FilterNode,
  DelayNode,
  BranchNode,
  LoopNode,
  RetryOptions,
}

export type WorkflowStatus = Workflow['status']

export interface WorkflowResource extends Workflow {
  description: string | null
  statusReason: string | null
  lastRunAt: string | null
}

export type RunStatus =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export type RunMode = 'live' | 'test' | 'manual' | 'retry'

export type ErrorKind = 'retryable' | 'fatal' | 'auth_expired' | 'rate_limited'

export type DeadLetterStatus = 'dead' | 'replaying' | 'replayed'

export interface DeadLetterEntry {
  id: string
  runId: string
  workflowId: string
  workflowName: string
  nodeId: string
  generation: number
  attempts: number
  errorKind: ErrorKind | null
  errorMessage: string | null
  status: DeadLetterStatus
  deadLetteredAt: string
  replayedAt: string | null
  replayRunId: string | null
}

export interface DeadLetterDetail extends DeadLetterEntry {
  inputs: Record<string, unknown>
  attemptLog: unknown[]
}

export interface ReplayResult {
  runId: string
  stepId: string
  deadLetterId: string
}

export interface WorkflowRun {
  id: string
  workflowId: string
  versionId: string
  mode: RunMode
  status: RunStatus
  queuedAt: string
  startedAt: string | null
  finishedAt: string | null
  errorNodeId: string | null
  errorKind: ErrorKind | null
  errorMessage: string | null
}

export type ConnectionStatus = 'active' | 'expired' | 'revoked' | 'error'

export interface ConnectionResource {
  id: string
  appId: string
  appName: string
  account: string | null
  status: ConnectionStatus
  lastError?: string | null
}

export interface WorkflowListItem {
  workflow: WorkflowResource
  services: string[]
  lastRun: WorkflowRun | null

  runsLast7Days: number[]
}

export interface DashboardStats {
  weekRuns: number
  failed: number
  successRate: number
  delta: number
  runsToday: number
  runsPerDay: number[]
}

export interface Account {
  id: string
  name: string
  email: string
  plan: string
}

export interface CatalogueField {
  key: string
  label: string
  type: 'string' | 'text' | 'number' | 'boolean' | 'select' | 'datetime' | 'json' | 'file'
  required?: boolean
  secret?: boolean
  helpText?: string
  default?: unknown
  choices?: Record<string, string>
  list?: boolean
}

export interface CatalogueAuth {
  type: 'none' | 'api_key' | 'basic' | 'oauth2' | 'custom'
  fields: CatalogueField[]
}

export interface AppCatalogueEntry {
  id: string
  name: string
  color?: string
  icon?: string
  auth: CatalogueAuth
  triggers: Record<string, string>
  actions: Record<string, string>
  triggerFields: Record<string, CatalogueField[]>
  actionFields: Record<string, CatalogueField[]>
  triggerOutputs: Record<string, CatalogueField[]>
  actionOutputs: Record<string, CatalogueField[]>
  actionInstanceOutputs?: Record<string, string>
  actionPreview?: Record<string, boolean>
}

export type StepStatus =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'not_reached'
  | 'waiting'

export interface RunStep {
  id: string
  runId: string
  nodeId: string
  nodeType: string
  seq: number
  iteration: number
  status: StepStatus
  inputs: Record<string, unknown> | null
  outputs: Record<string, unknown> | null
  branchTaken: string | null
  errorKind: ErrorKind | null
  errorMessage: string | null
  attempts: number
  startedAt: string | null
  finishedAt: string | null
}

export interface RunDetail extends WorkflowRun {
  steps: RunStep[]
}

export type CustomConnectorFieldType =
  | 'string'
  | 'text'
  | 'number'
  | 'boolean'
  | 'select'
  | 'datetime'
  | 'json'

export interface CustomField {
  key: string
  label: string
  type: CustomConnectorFieldType
  required?: boolean
  secret?: boolean
  helpText?: string
  default?: unknown
  choices?: Record<string, string>
}

export interface CustomCall {
  id?: string
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  url: string
  headers?: Record<string, string>
  body?: unknown
  outputs?: Record<string, string>
  retryable?: boolean
}

export interface CustomAction {
  key: string
  name: string
  description?: string
  inputs: CustomField[]
  outputs: CustomField[]
  calls: CustomCall[]
}

export interface CustomTrigger {
  key: string
  name: string
  description?: string
  intervalSec: number
  url: string
  headers?: Record<string, string>
  itemsPath: string
  idKey: string
  dataKeys: Record<string, string>
}

export interface CustomConnectorSpec {
  name: string
  color?: string
  icon?: string
  auth: { type: 'none' | 'api_key'; fields?: CustomField[]; tokenField?: string }
  verifyUrl?: string
  authHeaders?: Record<string, string>
  actions: CustomAction[]
  triggers: CustomTrigger[]
}

export interface CustomConnectorResource {
  id: string
  appId: string
  name: string
  slug: string
  version: number
  status: string
  spec: CustomConnectorSpec
}

export interface PlanCall {
  id: string
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  url: string
  headers?: Record<string, string>
  body?: unknown
  outputs?: Record<string, string>
  forEach?: string
  as?: string
}

export interface ActionPlan {
  calls: PlanCall[]
}

export interface OidcProvider {
  id: string
  name: string
  iconUrl: string | null
}

export interface OidcAuthorizeResponse {
  url: string
  state: string
}

export interface OidcUser {
  id: string
  email: string
  username: string
  status: string
}

export interface OidcCallbackResponse {
  accessToken: string
  refreshToken: string
  user: OidcUser
}

export interface OidcLinkRequiredResponse {
  code: 'LINK_REQUIRED'
  linkToken: string
  email: string
}

export interface OidcLinkResponse {
  provider: string
  linked: boolean
}

export interface OidcIdentity {
  provider: string
  subject: string
  emailAtLink: string | null
  linkedAt: string
}

export type AdminUserRole = 'user' | 'admin'
export type AdminUserStatus = 'pending' | 'active' | 'suspended' | 'deleting'

export interface AdminUser {
  id: string
  email: string
  username: string | null
  role: AdminUserRole
  status: AdminUserStatus
  createdAt: string
}

export interface AdminApp {
  appId: string
  disabled: boolean
}

export interface AdminAuditEntry {
  id: string
  actorId: string | null
  actorType: string
  action: string
  targetType: string | null
  targetId: string | null
  createdAt: string
  metadata: unknown
}

export interface AdminGraphNode {
  id: string
  type: string
  appId?: string
  key?: string
}

export interface AdminUserInspection {
  user: AdminUser & { suspendedAt: string | null; suspensionReason: string | null }
  workflows: {
    id: string
    name: string
    status: string
    statusReason: string | null
    lastRunAt: string | null
    trigger: {
      appId: string
      triggerKey: string
      enabled: boolean
      lastError: string | null
    } | null
    graph: AdminGraphNode[]
  }[]
  connections: {
    id: string
    appId: string
    displayName: string
    status: string
    lastError: string | null
    disabledByAdminAt: string | null
  }[]
  runs: {
    id: string
    workflowId: string
    status: string
    errorKind: string | null
    errorMessage: string | null
    queuedAt: string
    startedAt: string | null
    finishedAt: string | null
    steps: {
      id: string
      nodeId: string
      nodeType: string
      status: string
      errorKind: string | null
      errorMessage: string | null
      startedAt: string | null
      finishedAt: string | null
    }[]
  }[]
}

export interface AdminUserRow {
  id: string
  email: string
  username: string | null
  role: AdminUserRole
  status: AdminUserStatus
  emailVerified: boolean
  createdAt: string
  workflowCount: number
  connectionCount: number
}

export interface AdminUserPage {
  items: AdminUserRow[]
  total: number
  limit: number
  offset: number
}

export interface GdprExport {
  schemaVersion: number
  exportedAt: string
  user: {
    id: string
    email: string
    username: string | null
    displayName: string | null
    locale: string
    timezone: string
    role: string
    status: string
    createdAt: string
  }
  identities: {
    provider: string
    subject: string
    emailAtLink: string | null
    linkedAt: string
  }[]
  connections: {
    appId: string
    displayName: string
    status: string
    createdAt: string
  }[]
  workflows: {
    id: string
    name: string
    status: string
    version: number
    definition: Record<string, unknown>
  }[]
  runs: {
    id: string
    workflowId: string
    status: string
    errorKind: string | null
    queuedAt: string
    finishedAt: string | null
  }[]
  consents: {
    kind: string
    policyVersion: string
    grantedAt: string
    withdrawnAt: string | null
  }[]
  audit: {
    action: string
    targetType: string | null
    createdAt: string
  }[]
}

export interface ErasureResult {
  status: string
  subjectHash: string
  connectionsDeleted: number
  workflowsDeleted: number
  runsDeleted: number
}

export interface TemplateFile {
  format: string
  version: number
  exportedAt: string
  title: string
  description: string
  requiredApps: string[]
  definition: Record<string, unknown>
  checksum: string
}

export interface TemplateEntry {
  id: string
  slug: string
  title: string
  description: string
  requiredApps: string[]
  visibility: string
  useCount: number
  authorName: string | null
  createdAt: string
  shareToken?: string
}

export interface TemplateDetail extends TemplateEntry {
  definition: Record<string, unknown>
}

export interface ErrorResponse {
  statusCode: number
  message: string | string[]
  error?: string
  errorCode?: string
}

export interface ReasonErrorResponse {
  reason: string
}
