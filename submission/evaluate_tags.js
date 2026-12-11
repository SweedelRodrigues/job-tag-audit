const fs = require('fs');
const path = require('path');

/**
 * Default alias map from observed non-canonical model tags to canonical skill-list.csv IDs.
 */
const DEFAULT_SYNONYM_MAP = {
  'Node': 'Node.js',
  'Financial Modeling': 'Financial Modelling',
  'Excel': 'Microsoft Excel',
  'JS': 'JavaScript',
  'API': 'REST APIs',
  'Postgres': 'PostgreSQL',
  'Social Media': 'Social Media Marketing',
  'ML': 'Machine Learning'
};

/**
 * Known out-of-taxonomy soft skills emitted by the tagger.
 */
const SOFT_SKILLS = new Set([
  'Teamwork', 'Leadership', 'Time Management', 'Problem Solving', 'Communication'
]);

/**
 * Parse RFC-4180 style CSV text into a 2D array of string fields.
 */
function parseCSV(text) {
  const out = [];
  let i = 0;
  let field = '';
  let row = [];
  let inQuotes = false;

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 2;
        continue;
      }
      if (ch === '"') {
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
    } else {
      if (ch === '"') {
        inQuotes = true;
        i++;
        continue;
      }
      if (ch === ',') {
        row.push(field);
        field = '';
        i++;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        if (row.length > 1 || row[0] !== '') out.push(row);
        row = [];
        i++;
        continue;
      }
      field += ch;
      i++;
    }
  }
  if (field || row.length) {
    row.push(field);
    out.push(row);
  }
  return out;
}

/**
 * Escape a field value for CSV serialization.
 */
function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/**
 * Extract canonical skills mentioned in a clause using longest-first boundary matching.
 */
function extractSkills(sentence, skillsLongest) {
  let remaining = String(sentence ?? '');
  const found = [];
  for (const skill of skillsLongest) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z0-9+])${escaped}(?![A-Za-z0-9+])`);
    if (re.test(remaining)) {
      found.push(skill);
      remaining = remaining.replace(re, ' ');
    }
  }
  return found.sort();
}

/**
 * Split a job description into required vs. nice-to-have text segments using clause cues
 * (rather than fragile fixed sentence positions).
 */
function splitRequirementClauses(description) {
  const sentences = String(description ?? '').split(/(?<=[.?!])\s+/);
  const niceRe = /^(?:nice to have:|bonus if\b|.*\bis a plus\b)/i;
  const reqRe = /^(?:required:|we need someone who knows\b|you will use\b|you must be comfortable with\b|must have:|requirements?:)/i;

  const requiredParts = [];
  const niceParts = [];
  const otherParts = [];

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (niceRe.test(trimmed)) {
      niceParts.push(trimmed);
    } else if (reqRe.test(trimmed)) {
      requiredParts.push(trimmed);
    } else {
      otherParts.push(trimmed);
    }
  }

  return {
    requiredText: requiredParts.length ? requiredParts.join(' ') : otherParts.join(' '),
    niceText: niceParts.join(' ')
  };
}

/**
 * Fix A: Deterministic Canonical Taxonomy Gate + Alias Normalizer.
 * Maps known surface variants to canonical IDs, deduplicates, and drops out-of-taxonomy tags.
 */
function postprocessTags(modelTags, skillSet, synonymMap = DEFAULT_SYNONYM_MAP, options = {}) {
  const { jdText = null, guardAmbiguousApi = false } = options;
  const out = [];
  const seen = new Set();

  for (const rawTag of modelTags) {
    let canonical = null;
    if (skillSet.has(rawTag)) {
      canonical = rawTag;
    } else if (synonymMap[rawTag]) {
      if (guardAmbiguousApi && rawTag === 'API' && jdText && !/\bREST\b/i.test(jdText)) {
        continue;
      }
      canonical = synonymMap[rawTag];
    }

    if (canonical && skillSet.has(canonical) && !seen.has(canonical)) {
      seen.add(canonical);
      out.push(canonical);
    }
  }
  return out;
}

/**
 * Fix B Prototype: Lexical JD Evidence-Span Gate.
 * Retains only canonical tags whose skill text (or a known alias) appears in the JD clauses.
 */
function applyEvidenceGate(canonicalTags, description, skillsLongest) {
  const { requiredText, niceText } = splitRequirementClauses(description);
  const grounded = new Set(extractSkills(`${requiredText} ${niceText}`, skillsLongest));
  return canonicalTags.filter(tag => grounded.has(tag));
}

/**
 * Evaluate a single JD row against the canonical skill taxonomy.
 */
function evaluateRow(row, ctx) {
  const [jd_id, title, company, desc, tagsStr] = row;
  const { skillSet, skillsLongest, synonymMap, softSkills } = ctx;
  const { requiredText, niceText } = splitRequirementClauses(desc);
  const reqSkills = extractSkills(requiredText, skillsLongest);
  const niceSkills = extractSkills(niceText, skillsLongest);
  const modelTags = tagsStr.split(';').map(s => s.trim()).filter(Boolean);

  const right = [];
  const wrong = [];
  const wrongReasons = [];
  const exactTagSet = new Set();
  const normalizedTagSet = new Set();
  const breakdownCounts = {
    right_required: 0,
    right_nice_to_have: 0,
    synonym: 0,
    soft_skill: 0,
    other_out_of_taxonomy: 0,
    company_hallucination: 0
  };
  const examples = { synonyms: [], soft_skills: [], company_hallucinations: [], omissions: [] };

  for (const tag of modelTags) {
    if (skillSet.has(tag)) {
      exactTagSet.add(tag);
      normalizedTagSet.add(tag);
      if (reqSkills.includes(tag)) {
        right.push(tag);
        breakdownCounts.right_required++;
      } else if (niceSkills.includes(tag)) {
        right.push(tag);
        breakdownCounts.right_nice_to_have++;
      } else {
        wrong.push(tag);
        wrongReasons.push(`${tag} [company-stereotype hallucination: not in JD]`);
        breakdownCounts.company_hallucination++;
        examples.company_hallucinations.push({ jd_id, company, title, tag });
      }
    } else if (synonymMap[tag]) {
      const canon = synonymMap[tag];
      normalizedTagSet.add(canon);
      wrong.push(tag);
      wrongReasons.push(`${tag} [non-canonical variant of ${canon}]`);
      breakdownCounts.synonym++;
      examples.synonyms.push({ jd_id, tag, canonical: canon });
    } else if (softSkills.has(tag)) {
      wrong.push(tag);
      wrongReasons.push(`${tag} [out-of-taxonomy soft skill]`);
      breakdownCounts.soft_skill++;
      examples.soft_skills.push({ jd_id, tag });
    } else {
      wrong.push(tag);
      wrongReasons.push(`${tag} [out-of-taxonomy tag]`);
      breakdownCounts.other_out_of_taxonomy++;
    }
  }

  const missing = [];
  const missingReasons = [];
  let matchedRequired = 0;
  let replacedBySynonym = 0;
  let completelyOmitted = 0;

  for (const req of reqSkills) {
    if (exactTagSet.has(req)) {
      matchedRequired++;
    } else {
      missing.push(req);
      if (normalizedTagSet.has(req)) {
        missingReasons.push(`${req} [tagged via non-canonical alias]`);
        replacedBySynonym++;
      } else {
        missingReasons.push(`${req} [omitted from model_tags]`);
        completelyOmitted++;
        examples.omissions.push({ jd_id, title, omitted: req });
      }
    }
  }

  const omittedNice = niceSkills.filter(n => !exactTagSet.has(n));

  return {
    jd_id, title, company, desc,
    reqSkills, niceSkills, modelTags,
    right, wrong, missing, wrongReasons, missingReasons, omittedNice,
    matchedRequired, replacedBySynonym, completelyOmitted,
    breakdownCounts, examples
  };
}

/**
 * Run a deterministic post-processing transform across all rows and compute actual precision/recall.
 */
function runGateSimulation(rows, ctx, transformFn) {
  let totalTags = 0;
  let rightTags = 0;
  let wrongTags = 0;
  let totalReq = 0;
  let matchedReq = 0;
  let missedReq = 0;
  let zeroErrorJDs = 0;

  for (const row of rows) {
    const [, , , desc, tagsStr] = row;
    const rawTags = tagsStr.split(';').map(s => s.trim()).filter(Boolean);
    const transformed = transformFn(rawTags, desc);
    const simulatedRow = [...row.slice(0, 4), transformed.join('; ')];
    const res = evaluateRow(simulatedRow, ctx);

    totalTags += res.modelTags.length;
    rightTags += res.right.length;
    wrongTags += res.wrong.length;
    totalReq += res.reqSkills.length;
    matchedReq += res.matchedRequired;
    missedReq += res.missing.length;
    if (res.wrong.length === 0 && res.missing.length === 0) zeroErrorJDs++;
  }

  return {
    total_output_tags: totalTags,
    right_tags: rightTags,
    wrong_tags: wrongTags,
    precision_pct: +(100 * rightTags / totalTags).toFixed(1),
    matched_required: matchedReq,
    missed_required: missedReq,
    required_recall_pct: +(100 * matchedReq / totalReq).toFixed(1),
    required_miss_rate_pct: +(100 * missedReq / totalReq).toFixed(1),
    jds_with_zero_errors: zeroErrorJDs
  };
}

/**
 * Evaluate an entire CSV dataset against the canonical taxonomy and return label rows + metrics.
 */
function evaluateDataset(skills, rows, options = {}) {
  const synonymMap = options.synonymMap || DEFAULT_SYNONYM_MAP;
  const softSkills = options.softSkills || SOFT_SKILLS;
  const skillSet = new Set(skills);
  const skillsLongest = [...skills].sort((a, b) => b.length - a.length);
  const ctx = { skillSet, skillsLongest, synonymMap, softSkills };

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

  for (const row of rows) {
    const res = evaluateRow(row, ctx);

    metrics.right_required += res.breakdownCounts.right_required;
    metrics.right_nice_to_have += res.breakdownCounts.right_nice_to_have;
    metrics.tagged_nice_to_have += res.breakdownCounts.right_nice_to_have;
    metrics.wrong_breakdown.synonym_or_spelling_variant += res.breakdownCounts.synonym;
    metrics.wrong_breakdown.out_of_taxonomy_soft_skill += res.breakdownCounts.soft_skill + res.breakdownCounts.other_out_of_taxonomy;
    metrics.wrong_breakdown.company_name_hallucination += res.breakdownCounts.company_hallucination;

    metrics.matched_required_canonical += res.matchedRequired;
    metrics.missed_breakdown.replaced_by_noncanonical_synonym += res.replacedBySynonym;
    metrics.missed_breakdown.completely_omitted += res.completelyOmitted;

    metrics.omitted_nice_to_have += res.omittedNice.length;
    metrics.total_nice_to_have_skills += res.niceSkills.length;
    metrics.total_required_skills += res.reqSkills.length;
    metrics.total_model_tags += res.modelTags.length;
    metrics.right_tags += res.right.length;
    metrics.wrong_tags += res.wrong.length;
    metrics.missed_required_skills += res.missing.length;

    if (res.wrong.length === 0 && res.missing.length === 0) metrics.jds_with_zero_errors++;
    if (res.wrong.length > 0) metrics.jds_with_wrong_tags++;
    if (res.missing.length > 0) metrics.jds_with_missing_required++;

    metrics.examples.synonyms.push(...res.examples.synonyms);
    metrics.examples.soft_skills.push(...res.examples.soft_skills);
    metrics.examples.company_hallucinations.push(...res.examples.company_hallucinations);
    metrics.examples.omissions.push(...res.examples.omissions);

    labelRows.push([
      res.jd_id, res.title, res.company,
      res.reqSkills.join('; '), res.niceSkills.join('; '), res.modelTags.join('; '),
      res.right.join('; '), res.wrong.join('; '), res.missing.join('; '),
      res.wrongReasons.join('; '), res.missingReasons.join('; '), res.omittedNice.join('; '),
      res.right.length, res.wrong.length, res.missing.length
    ]);
  }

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

  // Verified row-by-row post-processing simulations (Fix A and Fix A + Evidence Gate)
  metrics.simulated_fix_a = runGateSimulation(
    rows,
    ctx,
    (rawTags, desc) => postprocessTags(rawTags, skillSet, synonymMap, { jdText: desc, guardAmbiguousApi: true })
  );

  metrics.simulated_fix_a_plus_evidence_gate = runGateSimulation(
    rows,
    ctx,
    (rawTags, desc) => {
      const normalized = postprocessTags(rawTags, skillSet, synonymMap, { jdText: desc, guardAmbiguousApi: true });
      return applyEvidenceGate(normalized, desc, skillsLongest);
    }
  );

  return { labelRows, metrics };
}

function main() {
  const baseDir = __dirname;
  const dataDir = path.join(baseDir, 'data');
  const outDir = path.join(baseDir, 'output');
  fs.mkdirSync(outDir, { recursive: true });

  const skills = fs.readFileSync(path.join(dataDir, 'skill-list.csv'), 'utf8')
    .trim().split(/\r?\n/).slice(1).map(s => s.trim()).filter(Boolean);
  const rows = parseCSV(fs.readFileSync(path.join(dataDir, 'job-descriptions-tagged.csv'), 'utf8')).slice(1);

  const { labelRows, metrics } = evaluateDataset(skills, rows);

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
    simulated_fix_a: metrics.simulated_fix_a,
    simulated_fix_a_plus_evidence_gate: metrics.simulated_fix_a_plus_evidence_gate
  }, null, 2));
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_SYNONYM_MAP,
  SOFT_SKILLS,
  parseCSV,
  csvEscape,
  extractSkills,
  splitRequirementClauses,
  postprocessTags,
  applyEvidenceGate,
  evaluateDataset
};
