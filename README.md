# Job Skill Tagging Quality Audit

A reproducible quality audit of model-generated skill tags across **50 job descriptions** (`200` model tags, `177` required skills, `50` nice-to-have skills) evaluated against a **54-skill canonical taxonomy** (`data/skill-list.csv`).

### Quick Links
- **1-Page Executive Write-Up:** [output/writeup.pdf](output/writeup.pdf) ([Markdown](output/writeup.md))
- **Detailed 5-Page Report & 50-JD Appendix:** [output/detailed-audit-report.pdf](output/detailed-audit-report.pdf)
- **Per-JD Labels (All 50 JDs):** [output/labels.csv](output/labels.csv)
- **Aggregate Metrics JSON:** [output/summary_metrics.json](output/summary_metrics.json)
- **Audit Script:** [evaluate_tags.js](evaluate_tags.js)

---

## Repository Structure

```text
job-tag-audit/
├── assets/                           # Output screenshots embedded in README
│   ├── cli-output.png
│   ├── detailed-report-preview.png
│   ├── labels-preview.png
│   └── writeup-preview.png
├── data/
│   ├── job-descriptions-tagged.csv   # 50 JDs with title, company, description, and model_tags
│   └── skill-list.csv                # 54 canonical skills allowed for matching
├── output/
│   ├── labels.csv                    # Per-JD ground-truth & error-reason labels (all 50 JDs)
│   ├── summary_metrics.json          # Aggregate counts, breakdowns, sensitivity checks, Fix A simulation
│   ├── writeup.md                    # One-page audit report (Markdown)
│   ├── writeup.html                  # Styled HTML source for the one-page report
│   ├── writeup.pdf                   # One-page audit report (PDF)
│   ├── detailed-audit-report.html    # Styled HTML source for the 5-page detailed report
│   └── detailed-audit-report.pdf     # Full 5-page detailed audit report & 50-JD appendix
├── submission/                       # Clean submission bundle mirroring deliverables
│   ├── data/
│   ├── detailed-audit-report.pdf
│   ├── evaluate_tags.js
│   ├── labels.csv
│   ├── README.md
│   ├── writeup.md
│   └── writeup.pdf
├── evaluate_tags.js                  # Deterministic audit script + runnable Fix A & Evidence Gate
├── evaluate_tags.test.js             # Unit & integration test suite (node --test)
├── package.json                      # Project manifest and npm scripts
└── README.md
```

---

## Evaluation Rubric

All **50 / 50** job descriptions were audited deterministically against `data/skill-list.csv`:

1. **Right vs. Wrong Tags:** A model tag is **Right** if and only if it matches an exact canonical skill in `skill-list.csv` *and* is explicitly requested in that JD's text. Any tag outside `skill-list.csv` or unsupported by the JD text is **Wrong**.
2. **Missed Skills:** A skill is **Missing** if and only if it is an explicitly **required** canonical skill in the JD that does not appear verbatim in `model_tags`.
3. **Synonyms & Spelling Variants:** Marked **Wrong** (non-canonical) and counted as **Missing** under the canonical skill, because student-to-role matching relies on exact `skill-list.csv` IDs (e.g., `Excel` fails to match `Microsoft Excel`; `Financial Modeling` fails to match `Financial Modelling`).
4. **Nice-to-Have Skills** (*"Bonus if..."*, *"Nice to have:..."*, *"...is a plus, not a must"*): Treated asymmetrically—**Right** if tagged canonically and grounded in the JD, and **not counted as Missing** if omitted (candidates lacking an optional skill can still do the role).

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

1. **Taxonomy & Normalization Drift (`34 / 46` wrong tags = `73.9%`; causes `18 / 43` misses)**
   - *Unnormalized synonyms / spelling variants (`18`):* `Node` → `Node.js` (`JD003`, `JD013`), `Excel` → `Microsoft Excel` (`JD020`, `JD030`), `Financial Modeling` → `Financial Modelling` (`JD007`, `JD047`), `JS` → `JavaScript` (`JD022`), `API` → `REST APIs` (`JD023`), `Postgres` → `PostgreSQL` (`JD033`), `Social Media` → `Social Media Marketing` (`JD045`), `ML` → `Machine Learning` (`JD048`).
   - *Out-of-taxonomy soft skills (`16`):* Emits `Leadership` (`JD003`, `JD011`, `JD040`), `Teamwork` (`JD001`, `JD019`), `Problem Solving` (`JD013`, `JD046`), `Communication` (`JD023`, `JD031`), and `Time Management` (`JD008`), none of which exist in `skill-list.csv`.
2. **Company-Name Stereotype Hallucinations (`12 / 46` wrong tags = `26.1%`)**
   - Leaks employer-name priors into tags absent from the JD: `Orbit Logistics` → `SAP` (`JD004`, `JD040`, `JD044`), `Lumen Cloud Systems` → `Kubernetes` (`JD007`, `JD025`), `Kosha Fintech` → `Blockchain` (`JD018`, `JD030`), `Nimbus AI Labs` → `Machine Learning` (`JD005`, `JD041`). Because all 12 exist in `skill-list.csv`, a plain whitelist passes them.
3. **Required-Skill Omissions & Priority Drift (`25 / 43` misses = `58.1%` of misses, across `20` JDs)**
   - Drops core required skills explicitly written in the JD while often keeping an optional nice-to-have or hallucinated tag: `JD010` omits `Interviewing` and `HR Operations`; `JD043` omits `REST APIs` and `PostgreSQL` while tagging nice-to-have `Git`; `JD046` omits `Design Systems` and `Figma` while tagging nice-to-have `Wireframing` and `Problem Solving`; `JD049` omits `Customer Support` and `Microsoft Excel` while keeping `Zendesk`.

---

## Recommended First Fix & Verification

- **First Change:** Insert a deterministic **Canonical Taxonomy Gate + Alias Normalizer** post-processing step on model outputs—mapping known aliases (`Excel` → `Microsoft Excel`, `Node` → `Node.js`, `Financial Modeling` → `Financial Modelling`, `JS` → `JavaScript`, `Postgres` → `PostgreSQL`, `ML` → `Machine Learning`, `Social Media` → `Social Media Marketing`, `API` → `REST APIs`) and rejecting any tag absent from `skill-list.csv`.
- **Simulated Impact on This 50-JD Audit:** Eliminates **73.9% of wrong tags (`34 / 46`)** and **41.9% of missed required skills (`18 / 43`)** with zero model retraining *(next iteration: mask `company` and enforce JD evidence-span checks for the remaining 12 hallucinations and 25 omissions)*.

| Metric | Baseline | After Fix A (Simulated) | Fix A + Evidence Gate |
|---|---:|---:|---:|
| **Total Emitted Tags** | 200 | 184 | 172 |
| **Right Tags** | 154 | 172 | 172 |
| **Wrong Tags** | 46 | 12 | **0** |
| **Tag Precision** | **77.0%** | **93.5%** | **100.0%** |
| **Matched Required Skills** | 134 / 177 | 152 / 177 | 152 / 177 |
| **Missed Required Skills** | 43 / 177 | 25 / 177 | 25 / 177 |
| **Required-Skill Recall** | **75.7%** | **85.9%** | **85.9%** |
| **Error-Free JDs** | 9 / 50 | 20 / 50 | **30 / 50** |

Both post-processors (`postprocessTags` for Fix A and `applyEvidenceGate` for lexical JD evidence-span grounding) are implemented and executed row-by-row inside `evaluate_tags.js`.

- **Verification Plan:**
  1. Evaluate on a **fresh held-out set** (~100 human-labeled JDs outside these 50) to confirm 0% out-of-taxonomy tags, net precision/recall improvement, and no false alias collisions (e.g., `API` → `REST APIs` on non-REST roles).
  2. Shadow-run on live JDs and monitor student-to-role match click-through before full rollout.

---

## How to Run & Reproduce

### Prerequisites
- **Node.js** (tested on `v18.20.8`; uses only built-in `fs` and `path` modules, so no `npm install` is needed).

### Run the Audit Script
From the repository root:

```bash
node evaluate_tags.js
# or: npm run audit
```

### Run the Test Suite
Uses Node's built-in test runner (`node:test`, zero external dependencies):

```bash
node --test
# or: npm test
```

This runs 6 unit and integration tests covering CSV parsing, boundary-safe skill extraction, clause splitting, Fix A alias/taxonomy gating, the lexical evidence-span gate, and exact 50-JD count verification.

This reads `data/skill-list.csv` and `data/job-descriptions-tagged.csv`, prints the JSON summary to stdout, and writes:
- `output/labels.csv` — per-JD labels (`right_tags`, `wrong_tags`, `missing_tags`, reason codes, and counts)
- `output/summary_metrics.json` — full metrics, error breakdowns, sensitivity comparisons, and simulated Fix A numbers

*(You can also run `node evaluate_tags.js` inside `submission/`.)*

---

## Output Screenshots

### 1. Audit Script CLI Summary (`node evaluate_tags.js`)
![Audit CLI Output](assets/cli-output.png)

### 2. Per-JD Evaluation Labels (`output/labels.csv`)
![Per-JD Labels Table Preview](assets/labels-preview.png)

### 3. One-Page Executive Write-Up (`output/writeup.pdf`)
![One-Page Write-Up Preview](assets/writeup-preview.png)

### 4. Detailed Audit Report (`output/detailed-audit-report.pdf`)
![Detailed Audit Report Preview](assets/detailed-report-preview.png)

---

## Tooling Note
An AI coding assistant (Antigravity / Gemini) was used to draft `evaluate_tags.js`, generate `labels.csv` and `summary_metrics.json`, format the reports (`writeup.md`, `writeup.pdf`, `detailed-audit-report.pdf`), and draft `README.md`. All evaluation rules, failure classifications, and counts were reviewed and verified deterministically against the input CSVs.
