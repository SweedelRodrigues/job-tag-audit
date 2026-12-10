# Job Skill Tagging Quality Audit

## Contents
- `writeup.pdf` / `writeup.md` — One-page audit report covering the evaluation rules, aggregate counts and rates across all 50 job descriptions, three failure patterns with `jd_id` examples, and the recommended first fix with verification plan.
- `labels.csv` — Per-JD evaluation table for all 50 job descriptions (`jd_id`, `title`, `company`, `required_skills`, `nice_to_have_skills`, `model_tags`, `right_tags`, `wrong_tags`, `missing_tags`, `wrong_tag_reasons`, `missing_tag_reasons`, `omitted_nice_to_have`, and exact counts).
- `evaluate_tags.js` — Reproducible Node.js script that parses `data/skill-list.csv` and `data/job-descriptions-tagged.csv`, applies the rubric, and generates `labels.csv` and `summary_metrics.json`.
- `data/` — Original input datasets (`skill-list.csv`, `job-descriptions-tagged.csv`).

## Reproducing the Audit
```bash
node evaluate_tags.js
```

## Tooling Note
An AI coding assistant (Antigravity / Gemini) was used to draft the `evaluate_tags.js` audit script, generate `labels.csv`, and format the one-page write-up (`writeup.md` / `writeup.pdf`). All rubric decisions, failure classifications, and counts were verified deterministically against the input CSVs.
