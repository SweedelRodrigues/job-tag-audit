# Job Skill Tagging Quality Audit

A reproducible quality audit of model-generated skill tags across **50 job descriptions** (`200` model tags, `177` required skills, `50` nice-to-have skills) evaluated against a **54-skill canonical taxonomy** (`data/skill-list.csv`).

---

## Contents

- `writeup.pdf` / `writeup.md` — One-page audit report covering evaluation rules, aggregate counts and rates across all 50 JDs, three failure patterns with `jd_id` examples, and the recommended first fix with verification plan.
- `labels.csv` — Per-JD evaluation table for all 50 job descriptions (`jd_id`, `title`, `company`, `required_skills`, `nice_to_have_skills`, `model_tags`, `right_tags`, `wrong_tags`, `missing_tags`, `wrong_tag_reasons`, `missing_tag_reasons`, `omitted_nice_to_have`, and exact counts).
- `evaluate_tags.js` — Reproducible Node.js script (built-in `fs` and `path` only; no external dependencies) that parses `data/skill-list.csv` and `data/job-descriptions-tagged.csv`, applies the rubric, and writes `output/labels.csv` and `output/summary_metrics.json`.
- `data/` — Original input datasets (`skill-list.csv`, `job-descriptions-tagged.csv`).

---

## Evaluation Rubric

1. **Right vs. Wrong Tags:** A model tag is **Right** if and only if it matches an exact canonical skill in `skill-list.csv` *and* is explicitly requested in that JD's text. Any tag outside `skill-list.csv` or unsupported by the JD text is **Wrong**.
2. **Missed Skills:** A skill is **Missing** if and only if it is an explicitly **required** canonical skill in the JD that does not appear verbatim in `model_tags`.
3. **Synonyms & Spelling Variants:** Marked **Wrong** (non-canonical) and counted as **Missing** under the canonical skill, because student-to-role matching relies on exact `skill-list.csv` IDs (e.g., `Excel` vs. `Microsoft Excel`; `Financial Modeling` vs. `Financial Modelling`).
4. **Nice-to-Have Skills:** Treated asymmetrically—**Right** if tagged canonically and grounded in the JD, and **not counted as Missing** if omitted.

---

## Key Audit Numbers (All 50 JDs)

| Metric | Rate | Exact Count | Details |
|---|---:|---:|---|
| **Tag Precision** (`Right / Emitted`) | **77.0%** | **154 / 200** | 134 required + 20 nice-to-have skills |
| **Tag Error Rate** (`Wrong / Emitted`) | **23.0%** | **46 / 200** | 18 synonyms + 16 out-of-taxonomy soft skills + 12 hallucinations |
| **Required-Skill Recall** | **75.7%** | **134 / 177** | Exact canonical matches on required skills |
| **Required-Skill Miss Rate** | **24.3%** | **43 / 177** | 18 replaced by non-canonical synonyms + 25 completely omitted |
| **Error-Free JDs** | **18.0%** | **9 / 50** | 33 JDs have ≥1 wrong tag; 30 JDs miss ≥1 required skill |

- **Three Failure Patterns:** (1) Taxonomy & Normalization Drift (`34 / 46` wrong tags = `73.9%`; causes `18 / 43` misses), (2) Company-Name Stereotype Hallucinations (`12 / 46` wrong tags = `26.1%`), (3) Required-Skill Omissions & Priority Drift (`25 / 43` misses = `58.1%` of misses).
- **Recommended First Fix (Canonical Taxonomy Gate + Alias Normalizer):** Eliminates **73.9% of wrong tags (`34 / 46`)** and **41.9% of missed required skills (`18 / 43`)** on this dataset, raising precision to **93.5% (`172 / 184`)** and required recall to **85.9% (`152 / 177`)**.

---

## Reproducing the Audit

Requires **Node.js** (tested on `v18.20.8`, no `npm install` needed):

```bash
node evaluate_tags.js
```

---

## Tooling Note
An AI coding assistant (Antigravity / Gemini) was used to draft `evaluate_tags.js`, generate `labels.csv`, and format the one-page write-up (`writeup.md` / `writeup.pdf`). All rubric decisions, failure classifications, and counts were verified deterministically against the input CSVs.
