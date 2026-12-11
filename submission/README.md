# Job Skill Tagging Quality Audit

A reproducible quality audit of model-generated skill tags across **50 job descriptions** (`200` model tags, `177` required skills, `50` nice-to-have skills) evaluated against a **54-skill canonical taxonomy** (`data/skill-list.csv`).

---

## Contents

- `writeup.pdf` / `writeup.md` — One-page audit report covering evaluation rules, aggregate counts and rates across all 50 JDs, three failure patterns with `jd_id` examples, and the recommended first fix with verification plan.
- `detailed-audit-report.pdf` — Expanded 5-page monochrome audit report with complete error breakdowns, Fix A before/after simulation, verification roadmap, and full 50-JD appendix (`JD001`–`JD050`).
- `labels.csv` — Per-JD evaluation table for all 50 job descriptions (`jd_id`, `title`, `company`, `required_skills`, `nice_to_have_skills`, `model_tags`, `right_tags`, `wrong_tags`, `missing_tags`, `wrong_tag_reasons`, `missing_tag_reasons`, `omitted_nice_to_have`, and exact counts).
- `evaluate_tags.js` — Reproducible Node.js script (built-in `fs` and `path` only; no external dependencies) that parses `data/skill-list.csv` and `data/job-descriptions-tagged.csv`, applies the rubric, runs Fix A + Evidence Gate simulations, and writes `output/labels.csv` and `output/summary_metrics.json`.
- `evaluate_tags.test.js` & `package.json` — Built-in `node --test` unit and integration suite (6 tests).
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

### Sensitivity Checks
- **If synonyms were accepted as valid:** Precision rises to **86.0%** (`172 / 200`) and required miss rate drops to **14.1%** (`25 / 177`).
- **If nice-to-have tags were penalized as wrong:** Precision drops to **67.0%** (`134 / 200`).
- **If nice-to-have skills were mandatory:** Overall miss rate rises to **32.2%** (`73 / 227`, including `30` omitted nice-to-haves).

---

## Three Failure Patterns

1. **Taxonomy & Normalization Drift (`34 / 46` wrong tags = `73.9%`; causes `18 / 43` misses):** 18 unnormalized synonyms/spellings (`Node`, `Excel`, `Financial Modeling`, `JS`, `API`, `Postgres`, `Social Media`, `ML`) and 16 out-of-taxonomy soft skills (`Leadership`, `Teamwork`, `Problem Solving`, `Communication`, `Time Management`).
2. **Company-Name Stereotype Hallucinations (`12 / 46` wrong tags = `26.1%`):** Employer priors leaked into unrelated roles (`Orbit Logistics` → `SAP`, `Lumen Cloud Systems` → `Kubernetes`, `Kosha Fintech` → `Blockchain`, `Nimbus AI Labs` → `Machine Learning`).
3. **Required-Skill Omissions & Priority Drift (`25 / 43` misses = `58.1%` of misses, across `20` JDs):** Drops core required skills explicitly written in the JD (e.g., `JD010`, `JD043`, `JD046`, `JD049`).

---

## Recommended First Fix & Verification

- **First Change:** Deterministic **Canonical Taxonomy Gate + Alias Normalizer** (`postprocessTags()`) after model inference.
- **Simulated Impact:** Eliminates **73.9% of wrong tags (`34 / 46`)** and **41.9% of missed required skills (`18 / 43`)**, lifting precision from **77.0% to 93.5% (`172 / 184`)** and required recall from **75.7% to 85.9% (`152 / 177`)**. Adding `applyEvidenceGate()` removes the remaining 12 company hallucinations (`100.0%` precision, `30 / 50` error-free JDs).
- **Verification:** Evaluate on a fresh ~100-JD human-labeled held-out set (checking 0% out-of-taxonomy tags and no alias collisions) followed by a 1-week live shadow-run monitoring student match click-through.

---

## Reproducing the Audit

Requires **Node.js** (tested on `v18.20.8`, no `npm install` needed):

```bash
node evaluate_tags.js
node --test
```

---

## Tooling Note
An AI coding assistant (Antigravity / Gemini) was used to draft `evaluate_tags.js`, generate `labels.csv`, format the reports (`writeup.md`, `writeup.pdf`, `detailed-audit-report.pdf`), and draft `README.md`. All rubric decisions, failure classifications, and counts were verified deterministically against the input CSVs.
