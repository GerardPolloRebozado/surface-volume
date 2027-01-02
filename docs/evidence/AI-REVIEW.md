# AI-REVIEW — Human validation

## Feature

- Identifier: `AI-REVIEW`.
- Claim: a review node suspends its run until a human approves, edits or
  rejects the proposed value; nothing after it executes while suspended,
  the suspension survives an API restart (it is rows, not memory), the web
  client acts on the queue and the mobile client lists it read-only.

## How it works

- **Suspend.** A `review` node resolves its `value` input like any other
  node, then the step runner parks the step as `waiting`, creates a
  `review_tasks` row (`pending`, `proposedOutput`, `expiresAt` from the
  node's `timeout_minutes`, default 60) and marks the run `waiting`. The
  claim response carries no plan, so the runner executes nothing further.
- **Decide.** `POST /reviews/:id/decide` with `approve`, `edit` (requires
  `value`) or `reject`, owner-scoped. The first decision wins (conditional
  update on `status = pending`); approval/edit finishes the step through
  the normal finish path with outputs `{value, status: 'approved',
  reviewId}`, so continuations are planned and enqueued exactly as for any
  completed step and downstream nodes receive the (possibly edited) value
  via `{{ review.value }}`. Rejection finishes the step `failed` with
  outputs `{value, status: 'rejected', reviewId}` and error
  `Review rejected` — a distinct terminal outcome from a plain failure.
- **Expire.** A per-minute cron expires pending tasks past `expiresAt`
  (evaluator-scale timeouts such as 1 minute work), finishing them as
  `failed` with outputs `status: 'expired'` and error `Review timed out`.
- **Clients.** Web `/reviews` lists pending tasks with the proposed value,
  an editor, and Approve / Edit-and-approve / Reject actions. Mobile adds a
  read-only Reviews tab listing pending tasks (workflow, node, proposed
  value, expiry); acting is web-only by design.

## Reproduction

Save a timer → review (`value: "{{ trigger.fired_at }}"`,
`timeout_minutes: 5`) → classify workflow, enable it and run it. The run
stops at `waiting`; decide via the web queue or:

```bash
curl http://localhost:8080/reviews?status=pending -H "authorization: Bearer <token>"
curl -X POST http://localhost:8080/reviews/<id>/decide \
  -H "authorization: Bearer <token>" -H 'content-type: application/json' \
  -d '{"action":"edit","value":"Bug: the builder crashes"}'
curl http://localhost:8080/runs/<runId> -H "authorization: Bearer <token>"
```

## Observed evidence

Live run on 2027-01-02 against the local stack (timer → review → classify):

```text
run 01a2d5d0-a195-7614-… waiting (review step=waiting)
pending review: 01a2d5d0-a1d2-747b-… proposed={"value":"2027-01-02T09:52:29.586Z"}
after edit-approve: run=succeeded classify.category=bug
run 01a2d5d0-a66e-71ef-99f6-… waiting (review step=waiting)
after reject: run=failed review.outputs={"value":"2027-01-02T09:52:30.827Z","status":"rejected",…}
run 01a2d5d0-a930-747b-817b-… waiting (review step=waiting)
after expiry window: run=failed review.outputs={…,"status":"expired",…}
```

Unit coverage (`reviews.service.spec.ts`, definition/planner specs): the
edited value is what completes the step, rejection finishes it failed with
a rejected status output, expiry finishes it timed out, a second decision
conflicts, other users' tasks are not found, and downstream nodes may
declare `{{ review.value }}` while undeclared keys are refused at save.

## Limits

- Rejection and expiry end the run as `failed` (there is no `rejected` run
  status); they are distinguishable by the step outputs' `status` field
  (`rejected`/`expired` vs `approved`) and the error message.
- The assignee is always the run owner; delegation to another user is not
  modelled (`assigneeId` is recorded for future use).
- Mobile is list-only: decisions are made on the web queue.
- A rejected review creates a dead letter like any failed step; replaying
  it re-suspends at a fresh review task rather than re-approving silently.
