const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEFAULT_SYNONYM_MAP,
  parseCSV,
  extractSkills,
  splitRequirementClauses,
  postprocessTags,
  applyEvidenceGate,
  evaluateDataset
} = require('./evaluate_tags');

test('parseCSV handles quoted commas, escaped quotes, and CRLF', () => {
  const input = 'a,b,c\r\n1,"hello, ""world""",3\r\n4,simple,5\n';
  const rows = parseCSV(input);
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['1', 'hello, "world"', '3'],
    ['4', 'simple', '5']
  ]);
});

test('extractSkills matches longest boundaries without substring collisions', () => {
  const skillsLongest = ['JavaScript', 'Node.js', 'REST APIs', 'Java', 'C++', 'R'].sort((a, b) => b.length - a.length);
  const found = extractSkills('Must know JavaScript, Node.js, C++ and R.', skillsLongest);
  assert.deepEqual(found, ['C++', 'JavaScript', 'Node.js', 'R']);
});

test('splitRequirementClauses separates required and nice-to-have across varied layouts', () => {
  const jd = 'Acme is hiring an intern. Great remote culture. Required: SQL and Python. Nice to have: Docker. Bonus if you know AWS. Apply now.';
  const { requiredText, niceText } = splitRequirementClauses(jd);
  assert.match(requiredText, /SQL and Python/);
  assert.match(niceText, /Docker/);
  assert.match(niceText, /AWS/);
});

test('postprocessTags normalizes aliases, deduplicates, drops soft skills, and guards ambiguous API', () => {
  const skillSet = new Set(['Microsoft Excel', 'Node.js', 'REST APIs', 'Python']);

  const normalized = postprocessTags(
    ['Excel', 'Microsoft Excel', 'Node', 'Leadership', 'API'],
    skillSet,
    DEFAULT_SYNONYM_MAP,
    { jdText: 'We use Microsoft Excel, Node.js and REST APIs.', guardAmbiguousApi: true }
  );
  assert.deepEqual(normalized, ['Microsoft Excel', 'Node.js', 'REST APIs']);

  const guarded = postprocessTags(
    ['API', 'Python'],
    skillSet,
    DEFAULT_SYNONYM_MAP,
    { jdText: 'We need Python and GraphQL API design.', guardAmbiguousApi: true }
  );
  assert.deepEqual(guarded, ['Python']);
});

test('applyEvidenceGate removes company-stereotype hallucinations absent from JD text', () => {
  const skillsLongest = ['Content Writing', 'Research', 'WordPress', 'SEO', 'SAP'].sort((a, b) => b.length - a.length);
  const desc = 'Join Orbit Logistics as a Content Writer Intern. We need someone who knows Content Writing, Research and WordPress. Bonus if you have used SEO.';
  const gated = applyEvidenceGate(['SEO', 'WordPress', 'Research', 'Content Writing', 'SAP'], desc, skillsLongest);
  assert.deepEqual(gated, ['SEO', 'WordPress', 'Research', 'Content Writing']);
});

test('full 50-JD dataset produces verified baseline, Fix A, and Fix A + Evidence Gate metrics', () => {
  const dataDir = path.join(__dirname, 'data');
  const skills = fs.readFileSync(path.join(dataDir, 'skill-list.csv'), 'utf8')
    .trim().split(/\r?\n/).slice(1).map(s => s.trim()).filter(Boolean);
  const rows = parseCSV(fs.readFileSync(path.join(dataDir, 'job-descriptions-tagged.csv'), 'utf8')).slice(1);

  const { metrics } = evaluateDataset(skills, rows);

  assert.equal(metrics.total_jds, 50);
  assert.equal(metrics.total_model_tags, 200);
  assert.equal(metrics.right_tags, 154);
  assert.equal(metrics.wrong_tags, 46);
  assert.equal(metrics.total_required_skills, 177);
  assert.equal(metrics.matched_required_canonical, 134);
  assert.equal(metrics.missed_required_skills, 43);
  assert.equal(metrics.jds_with_zero_errors, 9);

  assert.equal(metrics.simulated_fix_a.total_output_tags, 184);
  assert.equal(metrics.simulated_fix_a.right_tags, 172);
  assert.equal(metrics.simulated_fix_a.wrong_tags, 12);
  assert.equal(metrics.simulated_fix_a.precision_pct, 93.5);
  assert.equal(metrics.simulated_fix_a.required_recall_pct, 85.9);

  assert.equal(metrics.simulated_fix_a_plus_evidence_gate.wrong_tags, 0);
  assert.equal(metrics.simulated_fix_a_plus_evidence_gate.precision_pct, 100);
});
