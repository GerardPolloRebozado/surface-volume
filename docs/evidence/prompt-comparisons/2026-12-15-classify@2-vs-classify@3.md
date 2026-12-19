# Prompt comparison: classify@2 vs classify@3

- Date: 2026-12-15
- Dataset: `packages/backend-nestjs/prompts/datasets/classify-support.json` (14 cases, sha256 `d52ddaa461f4b6a1`)
- Model: deterministic (claude-opus-5-5)
- Measure: `accuracy` = cases whose category equals the expected one, over all cases
- classify@2 (2026-12-15): Adds signal words per category, so messages that never name their category are sorted by what they say.
- classify@3 (2026-12-15): Shorter system prompt to save tokens; keeps only the spam signals and widens them to catch promotional wording.

| measure | classify@2 | classify@3 |
| --- | ---: | ---: |
| accuracy | 13/14 (92.9%) | 5/14 (35.7%) |

| case | expected | classify@2 | classify@3 |  |
| --- | --- | --- | --- | --- |
| q-export | question | question | **praise** ✗ | changed |
| q-timezone | question | question | **praise** ✗ | changed |
| q-limit | question | question | **praise** ✗ | changed |
| q-word | question | question | question |  |
| b-crash | bug | bug | **question** ✗ | changed |
| b-500 | bug | bug | **praise** ✗ | changed |
| b-broken | bug | bug | **praise** ✗ | changed |
| b-word | bug | bug | bug |  |
| b-sarcasm | bug | **praise** ✗ | **spam** ✗ | changed |
| p-thanks | praise | praise | **spam** ✗ | changed |
| p-love | praise | praise | **spam** ✗ | changed |
| p-word | praise | praise | praise |  |
| s-crypto | spam | spam | spam |  |
| s-winner | spam | spam | spam |  |
