# Labelling guide for `classify-support-eval.json` (v1)

This guide is for the person who labels the AI-EVAL set. The labels are the ground
truth that every model is scored against, so they are made by a person, before any
model is run, without looking at what a model answered.

## Procedure

The easiest way is the labelling tool, which walks through the cases one by one,
shows these definitions, and saves after every answer (quit with `x`, run it again
to continue):

```bash
pnpm --filter backend-nestjs run ai:label
```

It does the steps below for you. To edit the file by hand instead:

1. Write your name or role in `labels.labelledBy` and today's date (`YYYY-MM-DD`) in
   `labels.date`.
2. For each case, replace `"expected": null` with exactly one of `"question"`,
   `"bug"`, `"praise"` or `"spam"`.
3. If you hesitated between two categories, add `"doubt": "<other category>: <why>"`
   to the case. Doubtful cases still need a label. The evaluation report marks them.
4. Do **not** run `ai:eval` or any model before every case is labelled, and do not
   change a label after you have seen a model's answer. If a label turns out to be
   wrong, fix it in a separate commit that says why, and re-run every measurement
   that is still referenced.
5. Write anything that would help a reader judge the labels (time spent, cases you
   found unfair, rules you added) in `labels.notes`.

The case ids (`e01`…`e42`) are neutral on purpose: they do not hint at a category.

## Categories

The question is: **where should a support team route this message?**

| Category | Route to | Use it when the sender… |
|---|---|---|
| `question` | documentation / support answer | wants information, an explanation or a feature, and nothing is reported as broken |
| `bug` | engineering | reports that something does not work as it should, whatever the tone or the form (question, sarcasm, complaint) |
| `praise` | community / marketing | expresses satisfaction, with nothing to fix and nothing to answer |
| `spam` | dropped | is not a user of the product talking about the product: ads, scams, phishing, unsolicited sales |

## Tie-break rules

- **Something reported broken wins.** A message with thanks *and* a broken feature is
  `bug`: dropping the report costs more than missing a thank-you.
- **Form does not decide.** "Why does X fail?" is `bug` if X really fails, and
  `question` if the sender just does not know how X works.
- **Sarcasm counts as what it means.** "Great, it broke again" is about a failure.
- **Words do not decide.** A message that says "bug", "free", "error" or "spam" is
  not that category just because of the word.
- **No category fits.** Choose the route that a support person would pick, and
  record a `doubt`.
