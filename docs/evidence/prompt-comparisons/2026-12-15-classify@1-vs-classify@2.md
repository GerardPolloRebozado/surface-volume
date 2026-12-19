# Prompt comparison: classify@1 vs classify@2

- Date: 2026-12-15
- Dataset: `packages/backend-nestjs/prompts/datasets/classify-support.json` (14 cases, sha256 `d52ddaa461f4b6a1`)
- Model: deterministic (claude-opus-5-5)
- Measure: `accuracy` = cases whose category equals the expected one, over all cases
- classify@1 (2026-12-12): First version, moved out of ai.request.ts unchanged.
- classify@2 (2026-12-15): Adds signal words per category, so messages that never name their category are sorted by what they say.

| measure | classify@1 | classify@2 |
| --- | ---: | ---: |
| accuracy | 6/14 (42.9%) | 13/14 (92.9%) |

| case | expected | classify@1 | classify@2 |  |
| --- | --- | --- | --- | --- |
| q-export | question | question | question |  |
| q-timezone | question | **praise** ✗ | question | changed |
| q-limit | question | **spam** ✗ | question | changed |
| q-word | question | question | question |  |
| b-crash | bug | **spam** ✗ | bug | changed |
| b-500 | bug | **spam** ✗ | bug | changed |
| b-broken | bug | **praise** ✗ | bug | changed |
| b-word | bug | bug | bug |  |
| b-sarcasm | bug | bug | **praise** ✗ | changed |
| p-thanks | praise | **question** ✗ | praise | changed |
| p-love | praise | **bug** ✗ | praise | changed |
| p-word | praise | praise | praise |  |
| s-crypto | spam | spam | spam |  |
| s-winner | spam | **question** ✗ | spam | changed |
