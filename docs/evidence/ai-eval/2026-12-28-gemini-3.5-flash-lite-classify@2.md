# AI evaluation: classify@2 — gemini models/gemini-3.5-flash-lite

- Date: 2026-12-28
- Use case: `ai.classify` routing support messages into `question`, `bug`, `praise`, `spam`
- Model evaluated: **gemini `models/gemini-3.5-flash-lite`**, 3 pass(es)
- Control: deterministic `DeterministicModel (offline)`, same cases, same prompt
- Prompt: classify@2 (2026-12-15): Adds signal words per category, so messages that never name their category are sorted by what they say.
- Dataset: `packages/backend-nestjs/prompts/datasets/classify-support-eval.json` (42 cases, sha256 `56dadd6213c9caa2`)
- Labels: by Ana P on 2026-12-28. Single annotator, blind to every model output, following LABELLING.md v1. Texts written by Claude (claude-opus-5-5) on 2026-12-23 without proposed labels.
- Metric: **macro-F1**, the mean of the per-category F1 scores. An error or an answer outside the categories counts as wrong.

## Summary

| implementation | passes | macro-F1 (min / mean / max) | accuracy (all passes) | invalid |
| --- | ---: | ---: | ---: | ---: |
| gemini — `models/gemini-3.5-flash-lite` | 3 | 0.951 / 0.975 / 1.000 | 123/126 (97.6%) | 0 |
| deterministic — `DeterministicModel (offline)` | 1 | 0.445 | 19/42 (45.2%) | 0 |

## Per category

### models/gemini-3.5-flash-lite

| category | support | precision | recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| question | 36 | 1.000 | 1.000 | 1.000 |
| bug | 33 | 1.000 | 0.970 | 0.985 |
| praise | 30 | 0.909 | 1.000 | 0.952 |
| spam | 27 | 1.000 | 0.926 | 0.962 |

Confusion matrix (rows: label, columns: answer, summed over 3 passes):

| label \ answer | question | bug | praise | spam | (invalid) |
| --- | ---: | ---: | ---: | ---: | ---: |
| question | 36 | 0 | 0 | 0 | 0 |
| bug | 0 | 32 | 1 | 0 | 0 |
| praise | 0 | 0 | 30 | 0 | 0 |
| spam | 0 | 0 | 2 | 25 | 0 |

### Deterministic control

| category | support | precision | recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| question | 12 | 0.583 | 0.583 | 0.583 |
| bug | 11 | 0.500 | 0.273 | 0.353 |
| praise | 10 | 0.250 | 0.300 | 0.273 |
| spam | 9 | 0.500 | 0.667 | 0.571 |

Confusion matrix (rows: label, columns: answer):

| label \ answer | question | bug | praise | spam | (invalid) |
| --- | ---: | ---: | ---: | ---: | ---: |
| question | 7 | 0 | 2 | 3 | 0 |
| bug | 1 | 3 | 5 | 2 | 0 |
| praise | 4 | 2 | 3 | 1 | 0 |
| spam | 0 | 1 | 2 | 6 | 0 |

## Per case

| case | label | live #1 | live #2 | live #3 | control | text |
| --- | --- | --- | --- | --- | --- | --- |
| e01 | question | question | question | question | **praise** ✗ | Is there a way to duplicate a workflow without rebuilding it node by node? |
| e02 | bug | bug | bug | bug | bug | Since yesterday every run of my RSS workflow ends in 'failed' with no error message. |
| e03 | praise | praise | praise | praise | **question** ✗ | Your support team answered in ten minutes on a Sunday. Impressive. |
| e04 | spam | spam | spam | spam | **praise** ✗ | Get 10,000 real followers on Mastodon today, only $9.99, limited offer! |
| e05 | question | question | question | question | question | Why does the timer trigger fire twice at midnight? Is that expected? |
| e06 | bug | **praise** ✗ | bug | bug | **praise** ✗ | Great, another update and the dark mode is gone again. Fantastic work. |
| e07 | praise | praise | praise | praise | **question** ✗ | I love how the canvas snaps nodes into place, no more crooked arrows. |
| e08 | spam | spam | spam | spam | spam | Hello dear, I am an SEO expert and can bring your site to page one of Google, reply for prices. |
| e09 | question | question | question | question | **spam** ✗ | Does the Gmail trigger support labels other than INBOX? |
| e10 | bug | bug | bug | bug | bug | The page goes white when I open a run with more than 50 steps. |
| e11 | praise | praise | praise | praise | praise | Merci beaucoup pour la nouvelle version, tout marche parfaitement. |
| e12 | question | question | question | question | **praise** ✗ | ¿Cómo conecto mi cuenta de Mastodon? |
| e13 | praise | praise | praise | praise | **bug** ✗ | I reported a bug last week and it was fixed in two days, thank you! |
| e14 | spam | spam | spam | spam | spam | Dear user, your account will be suspended unless you verify your password at secure-login-area.co. |
| e15 | bug | bug | bug | bug | **praise** ✗ | Thanks for the quick fix! By the way, the export button still downloads an empty file. |
| e16 | question | question | question | question | question | Can someone explain what 'onError: retry' actually does? |
| e17 | bug | bug | bug | bug | **praise** ✗ | After I rename a connection, all workflows using it stop working. |
| e18 | praise | praise | praise | praise | **bug** ✗ | Five stars. This replaced three different tools for our team. |
| e19 | spam | spam | spam | spam | spam | Work from home and earn up to 300 a day, no experience needed. Message me. |
| e20 | bug | bug | bug | bug | **question** ✗ | Le bouton « Enregistrer » ne fait rien sur Firefox. |
| e21 | question | question | question | question | question | Where can I see how many AI calls I have left today? |
| e22 | praise | praise | praise | praise | **spam** ✗ | Really appreciate that you document every limitation honestly. |
| e23 | spam | spam | spam | spam | spam | Check out my new automation course, 50% off for Surface Volume users: bit.ly/3xAmPl3 |
| e24 | question | question | question | question | question | Is it normal that the delay node waits 1 hour when I set 60? |
| e25 | bug | bug | bug | bug | **praise** ✗ | The mobile app logs me out every time I switch apps. |
| e26 | question | question | question | question | question | How much does it cost to self-host? |
| e27 | praise | praise | praise | praise | praise | Brilliant job on the new templates page. |
| e28 | spam | spam | spam | spam | **bug** ✗ | URGENT business proposal: I need a partner to transfer 4.5 million USD. |
| e29 | bug | bug | bug | bug | bug | Love the product but the Android app crashes on startup since 2.3. |
| e30 | question | question | question | question | question | What happens to my runs if the server restarts in the middle of one? |
| e31 | bug | bug | bug | bug | **praise** ✗ | Thanks for nothing. Three tickets and no reply. |
| e32 | spam | **praise** ✗ | **praise** ✗ | spam | **praise** ✗ | lol |
| e33 | question | question | question | question | **spam** ✗ | I can't find the delete button for a connection, am I blind? |
| e34 | bug | bug | bug | bug | **spam** ✗ | Webhook calls return 401 even with the right token. |
| e35 | praise | praise | praise | praise | **question** ✗ | You folks made automation fun again. |
| e36 | spam | spam | spam | spam | spam | Free iPhone 17 giveaway for the first 100 people who register here. |
| e37 | question | question | question | question | question | Could you add a Discord connector? |
| e38 | bug | bug | bug | bug | **spam** ✗ | The confirmation email never arrives, I checked my spam folder. |
| e39 | question | question | question | question | **spam** ✗ | Is the free plan really free forever, or is there a catch? |
| e40 | praise | praise | praise | praise | **question** ✗ | Shoutout to whoever wrote the error messages, they actually tell me what to do. |
| e41 | spam | spam | spam | spam | spam | Hi, we sell crypto trading bots and would like to integrate with your platform. Can we have a call? |
| e42 | praise | praise | praise | praise | praise | Thank you so much!!! 🙏 |
