# SYS-OBS evidence

Issue: #169 (`chore(sys-obs): verify observability acceptance criteria`)

## What exists

- Persisted run records: `workflow_runs` stores workflow (`workflow_id`/version), owner (`user_id`), mode, trigger event link, status, timing (`queued_at`, `started_at`, `finished_at`) and failure (`error_node_id`, `error_kind`, `error_message`). See `packages/backend-nestjs/prisma/schema.prisma` (`WorkflowRun`).
- Persisted step records: `run_steps` stores node id/type, sequence/iteration, status, attempts, timing, redacted `inputs`, `outputs`, branch/condition evaluation and error fields. One row per `(run_id, node_id)`. See `RunStep` in schema and `packages/backend-nestjs/src/internal/step-runner.service.ts`.
- Run creation writes the run row and trigger step before enqueueing work (`RunsService.createFromEvent`), so Postgres is the source of truth for execution history.
- Finished-run immutability (enforced behavior): runs move to a terminal status only when no step is pending/running (`RunsService.completeIfDone` + `completionStatus`); completion updates terminal status/timing/error fields. Step execution only claims `pending` steps (`updateMany where status=pending`) and only records results for `running` steps; trigger steps are created already `succeeded`. There is no API path that rewrites historical step inputs/outputs after completion. (Retries create a new run with `retry_of_run_id`/mode, not by rewriting a finished run.)
- Metrics/traces/logs: backend and runner export OTLP (`OTEL_EXPORTER_OTLP_ENDPOINT`) to the collector (`deploy/observability/docker-compose.yml`, `observability/collector/otel-collector-config.yaml`). Collector exports traces to Tempo, logs to Loki, and metrics to Prometheus. The collector also derives RED HTTP metrics from spans.
- Application metrics: `workflow_runs_total` (run count/final status), `workflow_steps_finished_total`, `workflow_step_duration_seconds` are emitted by backend code (`packages/backend-nestjs/src/telemetry/metrics.ts`).
- Dashboards: Grafana provisions datasources/dashboards from `observability/grafana/provisioning` and `observability/grafana/dashboards` (`service-overview.json`, `queue-and-workflows.json`, `runner-fleet.json`) with no manual UI setup.
- Web client: `/runs` reads runs from `GET /runs` (Postgres-backed API) and shows runs over the recent period, success rate, failed count, average run duration, and the most failing AREA/workflow.

## Single source of truth

Execution history is stored once in Postgres tables `workflow_runs` / `run_steps`.
- History API: `GET /runs`, `GET /workflows/:id/runs`, `GET /runs/:id` read from Prisma/Postgres.
- Web runs views (`packages/web/src/routes/Runs.tsx`, `RunDetail.tsx`) render API data from those records.
- Metrics are emitted as OTel signals at run/step completion and stored as Prometheus time series for monitoring; they are derived telemetry, not a second editable execution-history store.

## HTTP metrics (documented, monitoring-tool readable)

With the observability stack running, Prometheus exposes metrics over HTTP in Prometheus text format:

```bash
# Prometheus API (PromQL, JSON envelope)
curl -fsS 'http://localhost:9090/api/v1/query?query=sum(workflow_runs_total)'

# Raw collector metrics endpoint (Prometheus exposition format)
curl -fsS http://localhost:8889/metrics | rg 'workflow_runs_total|workflow_step_duration_seconds'
```

Useful queries:
- Run count: `sum(increase(workflow_runs_total[24h]))`
- Failure rate: `sum(rate(workflow_runs_total{status="failed"}[15m])) / clamp_min(sum(rate(workflow_runs_total[5m])), 0.001)`
- Step duration p95: `histogram_quantile(0.95, sum by (le) (rate(workflow_step_duration_seconds_bucket[5m])))`

## Reproduction

1. Start the stack:

```bash
docker compose -f deploy/datastores/docker-compose.yml up -d
docker compose -f deploy/app/docker-compose.yml up -d --build
docker compose -f deploy/observability/docker-compose.yml up -d
```

2. Run a few workflows (or use the seeded/demo workflow) so runs complete/fail.
3. Confirm persisted records via API:

```bash
curl -fsS http://localhost:8080/runs -H "Authorization: Bearer <token>"
curl -fsS http://localhost:8080/runs/<run-id> -H "Authorization: Bearer <token>"
```

The detail response includes per-step `inputs`, `outputs`, timing and outcome.
4. Confirm metrics over HTTP:

```bash
curl -fsS 'http://localhost:9090/api/v1/query?query=sum by (status) (increase(workflow_runs_total[1h]))'
```

5. Open Grafana at `http://localhost:3001` (default admin/admin unless changed). Dashboards under "Surface Volume" load provisioned; "Queue and workflows" shows run count/status and step duration after runs.
6. Open the web client `/runs`. It shows run count in period, success rate, failed count, average duration, and the most failing AREA/workflow, with per-run step details at `/runs/:id`.

## Limits

- Prometheus metrics are exposed by the observability stack (Prometheus/collector), not as a dedicated `/metrics` route on the NestJS API.
- "AREA" in the web summary is represented by workflow name (the user-visible AREA/workflow). The run record also carries workflow/app identity through workflow/version/step node metadata.
- Some admin/mobile aggregate cards are still partial and are outside this issue's web-client acceptance point.
