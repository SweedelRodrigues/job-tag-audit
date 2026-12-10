const fs = require('fs');
const path = require('path');

const baseDir = __dirname;
const dataDir = path.join(baseDir, 'data');
const outDir = path.join(baseDir, 'output');
fs.mkdirSync(outDir, { recursive: true });

const skills = fs.readFileSync(path.join(dataDir, 'skill-list.csv'), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(s => s.trim()).filter(Boolean);
const skillSet = new Set(skills);
const skillsLongest = [...skills].sort((a, b) => b.length - a.length);

function parseCSV(text) {
  const out = [];
  let i = 0, field = '', row = [], inQuotes = false;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
      if (ch === '"') { inQuotes = false; i++; continue; }
      field += ch; i++;
    } else {
      if (ch === '"') { inQuotes = true; i++; continue; }
      if (ch === ',') { row.push(field); field = ''; i++; continue; }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0] !== '') out.push(row);
        row = []; i++; continue;
      }
      field += ch; i++;
    }
  }
  if (field || row.length) { row.push(field); out.push(row); }
  return out;
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function extractSkills(sentence) {
  let remaining = sentence;
  const found = [];
  for (const s of skillsLongest) {
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z0-9+])${escaped}(?![A-Za-z0-9+])`);
    if (re.test(remaining)) {
      found.push(s);
      remaining = remaining.replace(re, ' ');
    }
  }
  return found.sort();
}

const synonymMap = {
  'Node': 'Node.js',
  'Financial Modeling': 'Financial Modelling',
  'Excel': 'Microsoft Excel',
  'JS': 'JavaScript',
  'API': 'REST APIs',
  'Postgres': 'PostgreSQL',
  'Social Media': 'Social Media Marketing',
  'ML': 'Machine Learning'
};

const softSkills = new Set([
  'Teamwork', 'Leadership', 'Time Management', 'Problem Solving', 'Communication'
]);

const rows = parseCSV(fs.readFileSync(path.join(dataDir, 'job-descriptions-tagged.csv'), 'utf8')).slice(1);

const labelRows = [[
  'jd_id', 'title', 'company',
  'required_skills', 'nice_to_have_skills', 'model_tags',
  'right_tags', 'wrong_tags', 'missing_tags',
  'wrong_tag_reasons', 'missing_tag_reasons', 'omitted_nice_to_have',
  'right_count', 'wrong_count', 'missing_count'
]];

const metrics = {
  total_jds: rows.length,
  total_model_tags: 0,
  right_tags: 0,
  right_required: 0,
  right_nice_to_have: 0,
  wrong_tags: 0,
  wrong_breakdown: {
    synonym_or_spelling_variant: 0,
    out_of_taxonomy_soft_skill: 0,
    company_name_hallucination: 0
  },
  total_required_skills: 0,
  matched_required_canonical: 0,
  missed_required_skills: 0,
  missed_breakdown: {
    replaced_by_noncanonical_synonym: 0,
    completely_omitted: 0
  },
  total_nice_to_have_skills: 0,
  tagged_nice_to_have: 0,
  omitted_nice_to_have: 0,
  jds_with_zero_errors: 0,
  jds_with_wrong_tags: 0,
  jds_with_missing_required: 0,
  examples: {
    synonyms: [],
    soft_skills: [],
    company_hallucinations: [],
    omissions: []
  }
};

for (const [jd_id, title, company, desc, tagsStr] of rows) {
  const sents = desc.split(/(?<=[.?!])\s+/);
  const reqSkills = extractSkills(sents[2]);
  const niceSkills = extractSkills(sents[3]);
  const modelTags = tagsStr.split(';').map(s => s.trim()).filter(Boolean);

  const right = [];
  const wrong = [];
  const wrongReasons = [];
  const exactTagSet = new Set();
  const normalizedTagSet = new Set();

  for (const tag of modelTags) {
    if (skillSet.has(tag)) {
      exactTagSet.add(tag);
      normalizedTagSet.add(tag);
      if (reqSkills.includes(tag)) {
        right.push(tag);
        metrics.right_required++;
      } else if (niceSkills.includes(tag)) {
        right.push(tag);
        metrics.right_nice_to_have++;
        metrics.tagged_nice_to_have++;
      } else {
        wrong.push(tag);
        wrongReasons.push(`${tag} [company-stereotype hallucination: not in JD]`);
        metrics.wrong_breakdown.company_name_hallucination++;
        metrics.examples.company_hallucinations.push({ jd_id, company, title, tag });
      }
    } else if (synonymMap[tag]) {
      const canon = synonymMap[tag];
      normalizedTagSet.add(canon);
      wrong.push(tag);
      wrongReasons.push(`${tag} [non-canonical variant of ${canon}]`);
      metrics.wrong_breakdown.synonym_or_spelling_variant++;
      metrics.examples.synonyms.push({ jd_id, tag, canonical: canon });
    } else if (softSkills.has(tag)) {
      wrong.push(tag);
      wrongReasons.push(`${tag} [out-of-taxonomy soft skill]`);
      metrics.wrong_breakdown.out_of_taxonomy_soft_skill++;
      metrics.examples.soft_skills.push({ jd_id, tag });
    } else {
      throw new Error(`Unhandled tag ${tag} in ${jd_id}`);
    }
  }

  const missing = [];
  const missingReasons = [];
  for (const req of reqSkills) {
    if (exactTagSet.has(req)) {
      metrics.matched_required_canonical++;
    } else {
      missing.push(req);
      if (normalizedTagSet.has(req)) {
        missingReasons.push(`${req} [tagged via non-canonical alias]`);
        metrics.missed_breakdown.replaced_by_noncanonical_synonym++;
      } else {
        missingReasons.push(`${req} [omitted from model_tags]`);
        metrics.missed_breakdown.completely_omitted++;
        metrics.examples.omissions.push({ jd_id, title, omitted: req });
      }
    }
  }

  const omittedNice = niceSkills.filter(n => !exactTagSet.has(n));
  metrics.omitted_nice_to_have += omittedNice.length;
  metrics.total_nice_to_have_skills += niceSkills.length;
  metrics.total_required_skills += reqSkills.length;
  metrics.total_model_tags += modelTags.length;
  metrics.right_tags += right.length;
  metrics.wrong_tags += wrong.length;
  metrics.missed_required_skills += missing.length;

  if (wrong.length === 0 && missing.length === 0) metrics.jds_with_zero_errors++;
  if (wrong.length > 0) metrics.jds_with_wrong_tags++;
  if (missing.length > 0) metrics.jds_with_missing_required++;

  labelRows.push([
    jd_id, title, company,
    reqSkills.join('; '), niceSkills.join('; '), modelTags.join('; '),
    right.join('; '), wrong.join('; '), missing.join('; '),
    wrongReasons.join('; '), missingReasons.join('; '), omittedNice.join('; '),
    right.length, wrong.length, missing.length
  ]);
}

// Compute rates and sensitivity comparisons + simulated Fix A
metrics.primary_rates = {
  tag_precision_pct: +(100 * metrics.right_tags / metrics.total_model_tags).toFixed(1),
  tag_error_rate_pct: +(100 * metrics.wrong_tags / metrics.total_model_tags).toFixed(1),
  required_recall_pct: +(100 * metrics.matched_required_canonical / metrics.total_required_skills).toFixed(1),
  required_miss_rate_pct: +(100 * metrics.missed_required_skills / metrics.total_required_skills).toFixed(1)
};

metrics.sensitivity = {
  lenient_synonyms_accepted: {
    right_tags: metrics.right_tags + metrics.wrong_breakdown.synonym_or_spelling_variant,
    wrong_tags: metrics.wrong_tags - metrics.wrong_breakdown.synonym_or_spelling_variant,
    precision_pct: +(100 * (metrics.right_tags + metrics.wrong_breakdown.synonym_or_spelling_variant) / metrics.total_model_tags).toFixed(1),
    missed_required: metrics.missed_breakdown.completely_omitted,
    required_miss_rate_pct: +(100 * metrics.missed_breakdown.completely_omitted / metrics.total_required_skills).toFixed(1)
  },
  strict_required_only_nice_wrong: {
    right_tags: metrics.right_required,
    wrong_tags: metrics.wrong_tags + metrics.right_nice_to_have,
    precision_pct: +(100 * metrics.right_required / metrics.total_model_tags).toFixed(1),
    missed_required: metrics.missed_required_skills,
    required_miss_rate_pct: metrics.primary_rates.required_miss_rate_pct
  },
  all_mentioned_required_plus_nice: {
    total_target_skills: metrics.total_required_skills + metrics.total_nice_to_have_skills,
    missed_skills: metrics.missed_required_skills + metrics.omitted_nice_to_have,
    miss_rate_pct: +(100 * (metrics.missed_required_skills + metrics.omitted_nice_to_have) / (metrics.total_required_skills + metrics.total_nice_to_have_skills)).toFixed(1)
  }
};

// Simulate Fix A: Canonical Taxonomy Gate + Alias Normalization
const fixATotalTags = metrics.total_model_tags - metrics.wrong_breakdown.out_of_taxonomy_soft_skill; // 200 - 16 = 184
const fixARightTags = metrics.right_tags + metrics.wrong_breakdown.synonym_or_spelling_variant; // 154 + 18 = 172
const fixAWrongTags = metrics.wrong_breakdown.company_name_hallucination; // 12
const fixAMatchedReq = metrics.matched_required_canonical + metrics.missed_breakdown.replaced_by_noncanonical_synonym; // 134 + 18 = 152
const fixAMissedReq = metrics.missed_breakdown.completely_omitted; // 25

metrics.simulated_fix_a = {
  total_output_tags: fixATotalTags,
  right_tags: fixARightTags,
  wrong_tags: fixAWrongTags,
  precision_pct: +(100 * fixARightTags / fixATotalTags).toFixed(1),
  matched_required: fixAMatchedReq,
  missed_required: fixAMissedReq,
  required_recall_pct: +(100 * fixAMatchedReq / metrics.total_required_skills).toFixed(1),
  required_miss_rate_pct: +(100 * fixAMissedReq / metrics.total_required_skills).toFixed(1)
};

const csvContent = labelRows.map(r => r.map(csvEscape).join(',')).join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'labels.csv'), csvContent, 'utf8');
fs.writeFileSync(path.join(outDir, 'summary_metrics.json'), JSON.stringify(metrics, null, 2), 'utf8');

console.log(JSON.stringify({
  primary: {
    total_model_tags: metrics.total_model_tags,
    right_tags: metrics.right_tags,
    wrong_tags: metrics.wrong_tags,
    total_required_skills: metrics.total_required_skills,
    missed_required_skills: metrics.missed_required_skills,
    jds_with_zero_errors: metrics.jds_with_zero_errors,
    jds_with_wrong_tags: metrics.jds_with_wrong_tags,
    jds_with_missing_required: metrics.jds_with_missing_required,
    rates: metrics.primary_rates
  },
  wrong_breakdown: metrics.wrong_breakdown,
  missed_breakdown: metrics.missed_breakdown,
  sensitivity: metrics.sensitivity,
  simulated_fix_a: metrics.simulated_fix_a
}, null, 2));
