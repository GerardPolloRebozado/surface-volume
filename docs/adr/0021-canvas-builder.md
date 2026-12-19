# ADR 0021 — Canvas workflow builder on the web

- Status: **Accepted**
- Date: 2026-12-15
- Deciders: the team
- Records an implementation decision already present in `packages/web/src/routes/Builder.tsx`.

## Context

The subject defines an AREA as one trigger, an optional condition with two
non-merging branches, and any number of reactions. It also requires key-path
references from earlier steps and a run history that shows what happened at each
node. The definition is validated and versioned in NestJS; the clients only edit
JSON.

The implementation plan (`docs/organization/PLAN.md`, "Builder wireframe")
described a **step form, not a free canvas** and said the frame explains why a
canvas does not fit that window. The committed wireframe
(`docs/wireframes/builder.html`) actually shows a pannable canvas with draggable
nodes, ports, edges, an issues panel and a separate keyboard-complete outline of
the same steps. The web implementation follows the wireframe, not that sentence:
it uses `@xyflow/react`. This record resolves the contradiction.

Mobile is deliberately different. The subject makes building mobile-only out of
scope, and Compose Multiplatform has no equivalent canvas component. The Kotlin
client monitors runs and has a small linear action-only builder; control nodes
are web-only.

## Decision

The web builder is a `@xyflow/react` canvas:

- Node kinds are `trigger`, `action`, `filter`, `branch`, `delay` and `loop`.
  Control nodes are engine types, not catalogue apps; adding one is an engine
  change documented in `HOWTOCONTRIBUTE.md`.
- Edges carry `fromPath` for branch paths. The graph is serialised as the same
  `{ trigger, nodes, links }` definition that `validateDefinition` checks on
  save and that the planner executes.
- A side outline renders the same graph as a linear, keyboard-operable list of
  steps and branch/paths slots. It is the accessible complete view of the graph,
  not a second editor.
- Fields and available actions/triggers come from `GET /apps`; the builder never
  hardcodes a service list. A configuration panel is generated from
  `actionFields`/`triggerFields`, and a reference picker inserts `{{ node.key }}`
  tokens into inputs.
- Save calls `PUT /workflows/:id`, which appends an immutable version. Test run
  calls `POST /workflows/:id/run`, polls the run and colours nodes by step
  status. Errors are shown in an issues dialog that focuses the offending node.
- Mobile keeps its linear action-only builder. A full cross-platform canvas is
  not part of this decision.

## Alternatives rejected

- **A sequence of forms (wizard).** Natural for a linear chain, but branches with
  non-merging paths and loops need a way to choose where each path reconnects.
  That becomes a graph editor with extra steps, and it would duplicate the
  outline we already have. It is a reasonable design for a simpler product, not
  for this graph shape.
- **Plain nested list / tree editor.** Easier to implement and mobile-friendly,
  but it hides path names and reconnection points. The evaluator must be able to
  see the AREA shape at a glance, especially with four or more reactions.
- **JSON or textarea editing.** Fast for a developer and exact for the contract,
  but not usable for the defence demo: key paths and condition operators are
  easy to get wrong with no validation feedback until save.
- **A custom Compose Multiplatform canvas for mobile.** It would duplicate every
  React Flow interaction and accessibility affordance on a second platform for
  a flow the subject explicitly puts out of mobile scope. The linear mobile
  builder is the documented compromise.

## Consequences

- The graph shape, branch exits and multiple reactions are visible on one screen;
  adding a node does not require a structural UI change.
- Catalogue-driven fields mean a new action appears in the builder without a web
  change (see the ENG-EXT evidence note).
- The outline keeps the graph usable by keyboard and screen reader, but the
  canvas itself remains pointer-oriented; the WCAG audit (#145) must cover both
  views and record any residual limits.
- `@xyflow/react` adds client bundle weight and requires the builder to handle
  invalid drag-created links, which is why `validateDefinition` and the issues
  panel are part of the save path.
- The mobile gap is deliberate and documented in `docs/agents/frontend.md` and
  the how-to. Work such as #216 (missing-value errors) and #217 (data
  propagation) improves the shared engine, not the canvas choice.
- A future change from canvas to forms needs a new ADR that supersedes this one
  and updates the wireframe and both clients.
