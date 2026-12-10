# Skill Tagging Quality Audit: Evaluation, Error Analysis, and First Fix

## 1. Check Design (Evaluation Rules)
I audited all **50 / 50** job descriptions (200 model tags, 177 required skills, 50 nice-to-have skills).
- **Right vs. Wrong:** A model tag is **Right** iff it matches an exact canonical skill in `skill-list.csv` *and* is explicitly requested in the JD text. Any tag outside `skill-list.csv` or unsupported by the JD text is **Wrong**.
- **Missed Skills:** A skill is **Missing** iff it is an explicitly **required** canonical skill in the JD that does not appear verbatim in `model_tags`.
- **Synonyms & Spelling Variants:** Marked **Wrong** (non-canonical) and counted as **Missing** under the canonical skill, because student matching relies on `skill-list.csv` IDs (`Excel` fails to match `Microsoft Excel`; `Financial Modeling` fails to match `Financial Modelling`).
- **Nice-to-Have Skills** (*"Bonus if..."*, *"Nice to have:..."*, *"...is a plus, not a must"*): Treated asymmetrically—**Right** if tagged canonically (grounded in the JD), and **not counted as Missing** if omitted (candidates lacking a bonus skill can still do the role).

## 2. Audit Numbers (All 50 JDs)

| Metric | Primary Rule (Strict Canonical) | Exact Counts | Notes / Sensitivity |
|---|---:|---:|---|
| **Tag Precision (Right / Emitted)** | **77.0%** | **154 / 200** | 134 required + 20 nice-to-have |
| **Tag Error Rate (Wrong / Emitted)** | **23.0%** | **46 / 200** | 18 synonyms + 16 soft skills + 12 hallucinations |
| **Required-Skill Recall** | **75.7%** | **134 / 177** | Exact canonical matches on required skills |
| **Required-Skill Miss Rate** | **24.3%** | **43 / 177** | 18 replaced by synonyms + 25 completely omitted |
| **Error-Free JDs** | **18.0%** | **9 / 50** | 33 JDs have ≥1 wrong tag; 30 JDs miss ≥1 required skill |

*Sensitivity:* Forgiving synonyms raises precision to **86.0%** (`172/200`) and lowers required misses to **14.1%** (`25/177`). Penalizing nice-to-have tags as wrong lowers precision to **67.0%** (`134/200`); requiring nice-to-haves raises miss rate to **32.2%** (`73/227`).

## 3. Three Failure Patterns

1. **Taxonomy & Normalization Drift (`34 / 46` wrong tags = 73.9%; causes `18 / 43` misses):**
   - *Unnormalized synonyms / spelling (18):* Emits `Node` for `Node.js` (`JD003`, `JD013`), `Excel` for `Microsoft Excel` (`JD020`, `JD030`), `Financial Modeling` for `Financial Modelling` (`JD007`, `JD047`), plus `JS` (`JD022`), `API` (`JD023`), `Postgres` (`JD033`), `Social Media` (`JD045`), `ML` (`JD048`).
   - *Out-of-taxonomy soft skills (16):* Invents `Leadership` (`JD003`, `JD011`, `JD040`), `Teamwork` (`JD001`, `JD019`), `Problem Solving` (`JD013`, `JD046`), `Communication` (`JD023`, `JD031`), and `Time Management` (`JD008`), none of which are in `skill-list.csv`.
2. **Company-Name Stereotype Hallucinations (`12 / 46` wrong tags = 26.1%):**
   - Predicts canonical skills from the employer's name rather than the role text: `Orbit Logistics` → `SAP` (`JD004` Content Writer, `JD040` HR Intern, `JD044` Content Writer), `Lumen Cloud Systems` → `Kubernetes` (`JD007` Finance, `JD025` Marketing), `Kosha Fintech` → `Blockchain` (`JD018` ML, `JD030` HR), `Nimbus AI Labs` → `Machine Learning` (`JD005` Marketing, `JD041` Data Analyst). Because all 12 exist in `skill-list.csv`, a naive whitelist passes them.
3. **Required-Skill Omissions & Priority Drift (`25 / 43` misses = 58.1% of misses, across 20 JDs):**
   - Drops core required skills explicitly written in the JD—often while keeping an optional nice-to-have or hallucinated tag instead: `JD010` omits `Interviewing` and `HR Operations`; `JD043` omits `REST APIs` and `PostgreSQL` while tagging nice-to-have `Git`; `JD046` omits `Design Systems` and `Figma` while tagging nice-to-have `Wireframing` and `Problem Solving`; `JD049` omits `Customer Support` and `Microsoft Excel` while keeping `Zendesk`.

## 4. Recommended First Fix & Verification
- **Change to Make First:** Insert a deterministic **Canonical Taxonomy Gate + Alias Normalizer** after model inference—mapping known surface variants (`Excel` → `Microsoft Excel`, `Node` → `Node.js`, `Financial Modeling` → `Financial Modelling`, `JS` → `JavaScript`, `Postgres` → `PostgreSQL`, `ML` → `Machine Learning`, `Social Media` → `Social Media Marketing`, `API` → `REST APIs`) and dropping any tag absent from `skill-list.csv`.
- **Why First:** Requires no model retraining, ships in hours, and resolves the largest share of errors immediately—removing **73.9% of wrong tags (`34/46`)** and **41.9% of missed required skills (`18/43`)**, raising precision from **77.0% to 93.5% (`172/184`)** and required recall from **75.7% to 85.9% (`152/177`)**. (Next iteration: mask `company` and add JD evidence-span checks to eliminate the remaining 12 hallucinations and 25 omissions.)
- **How to Check It Worked:** (1) Evaluate on a **fresh held-out set** (~100 human-labeled JDs, outside these 50) to confirm 0% out-of-taxonomy tags, net precision/recall gain, and no false alias collisions (e.g., `API` → `REST APIs` on non-REST roles); (2) shadow-run on live JDs and verify improved student-to-role match click-through before full rollout.
