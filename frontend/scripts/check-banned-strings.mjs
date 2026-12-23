// Build-time guard (Round 4 Step 4): clinical presentation code must not
// contain banned internal state words/symbols. Canonical views render only
// through presentation/decisionDisplay.js; raw internals live in the Audit
// tab (presentation/audit/). Legacy Gene-to-Drug screen catalogs are
// allowlisted: canonical views sanitize their text via plainClinicalText
// at the use site and never import the legacy data files.
// Round 5 Step 1: the transitive import graph of every canonical report
// route and export must never reach an allowlisted legacy file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = "src";
const BANNED = [
  "No KB Relationship",
  "KB Relationship",
  "No relationship",
  "Indeterminate",
  "Not tested",
  "Not assessed",
  "Evidence only",
  "Evidence-only",
  "No dosing rule",
  "No result",
  "Reflex",
  "Uncalled",
  "Not Confirmed",
  "Actionable (inferred",
  "No active dosing rule",
  "An active dosing rule",
  "dosing rule matched",
  "rule exists",
  "no active dosing rule",
  "an active dosing rule",
  "[?]",
  "[o]",
  "[E]",
  "[-]",
];
const ALLOWLIST = [
  "Pharmaco/presentation/decisionDisplay.js",
  "Pharmaco/presentation/audit/",
  "Pharmaco/presentation/sourceTrace/",
  "test/",
  "i18n/reasonCodes.js",
  "Pharmaco/components/reportContent.js",
  "Pharmaco/components/translationalDirectoryData.js",
  "Pharmaco/data/drugToGenePresets.js",
];

function walk(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (/\.(js|jsx)$/.test(ent.name)) out.push(p);
  }
  return out;
}

const violations = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file).replaceAll("\\", "/");
  if (ALLOWLIST.some((a) => rel.startsWith(a) || rel === a)) continue;
  const lines = readFileSync(file, "utf-8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const banned of BANNED) {
      if (line.includes(banned)) {
        violations.push(`${rel}:${idx + 1}: "${banned}" — ${line.trim().slice(0, 120)}`);
      }
    }
  });
}

// Round 6 Part C(c): no "rule" wording in displayed strings in the viewer
// and exports (outside the Audit tab / source trace). Scoped to clinical
// report presentation files; admin governance screens are out of scope.
// Scans quoted string literals only, so code identifiers are unaffected.
const RULE_SCAN_PREFIXES = [
  "Pharmaco/components/CanonicalPgxReportViewer.jsx",
  "Pharmaco/components/Export",
  "Pharmaco/components/reportViewModel.js",
  "Pharmaco/components/reportContent.js",
  "Pharmaco/components/translationalReportData.js",
  "Pharmaco/components/SharedReportBlocks.jsx",
  "Pharmaco/components/RecommendationTable.jsx",
  "Pharmaco/components/TranslationalReportView.jsx",
  "Pharmaco/components/UnifiedFrontMatter.jsx",
  "Pharmaco/components/UniversalPgxWorkflow.jsx",
  "Pharmaco/presentation/",
];
const STRING_RE = /"([^"\\]*)"|'([^'\\]*)'|`([^`\\]*)`/g;
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file).replaceAll("\\", "/");
  if (ALLOWLIST.some((a) => rel.startsWith(a) || rel === a)) continue;
  if (!RULE_SCAN_PREFIXES.some((p) => rel.startsWith(p))) continue;
  const lines = readFileSync(file, "utf-8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (line.trim().startsWith("//")) return;
    if (line.includes("data-testid")) return;
    for (const m of line.matchAll(STRING_RE)) {
      const lit = m[1] ?? m[2] ?? m[3] ?? "";
      if (/\brule(s)?\b/i.test(lit)) {
        violations.push(`${rel}:${idx + 1}: "rule" wording in string — ${line.trim().slice(0, 120)}`);
        break;
      }
    }
  });
}

if (violations.length) {
  console.error(`Banned clinical-presentation strings found (${violations.length}):`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}

// --- Round 5 Step 1 import-graph guard ---
const LEGACY_ALLOWLIST = [
  "Pharmaco/components/translationalDirectoryData.js",
  "Pharmaco/data/drugToGenePresets.js",
  "Pharmaco/components/ReportDashboard.jsx",
  "components/ui/Primitives.jsx",
];
const REPORT_ROUTE_ENTRIES = [
  "Pharmaco/components/UniversalPgxWorkflow.jsx",
  "Pharmaco/components/CanonicalPgxReportViewer.jsx",
  "Pharmaco/components/UnifiedFrontMatter.jsx",
  "Pharmaco/components/ExportPDF.js",
  "Pharmaco/components/ExportWord.js",
  "Pharmaco/components/ExportDrugToGenePDF.js",
  "Pharmaco/components/ExportDrugToGeneWord.js",
];
const IMPORT_RE = /(?:from\s+|import\s+)["']([^"']+)["']|require\(["']([^"']+)["']\)|import\(["']([^"']+)["']\)/g;

function relOf(abs) {
  return relative(resolve(ROOT), abs).replaceAll("\\", "/");
}

function resolveImport(spec, fromFile) {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(fromFile), spec);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    join(base, "index.js"),
    join(base, "index.jsx"),
  ];
  for (const cand of candidates) {
    if (existsSync(cand)) return cand;
  }
  return null;
}

function reachableFiles(entryAbs) {
  const seen = new Set();
  const stack = [entryAbs];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    let text = "";
    try {
      text = readFileSync(file, "utf-8");
    } catch {
      continue;
    }
    for (const match of text.matchAll(IMPORT_RE)) {
      const spec = match[1] || match[2] || match[3];
      const target = resolveImport(spec, file);
      if (target && !seen.has(target)) stack.push(target);
    }
  }
  return seen;
}

const graphViolations = [];
for (const entry of REPORT_ROUTE_ENTRIES) {
  const entryAbs = resolve(ROOT, entry);
  if (!existsSync(entryAbs)) {
    graphViolations.push(`${entry}: report-route entry missing`);
    continue;
  }
  for (const file of reachableFiles(entryAbs)) {
    const rel = relOf(file);
    if (rel !== entry && LEGACY_ALLOWLIST.includes(rel)) {
      graphViolations.push(`${entry} reaches allowlisted legacy file ${rel}`);
    }
  }
}
if (graphViolations.length) {
  console.error(`Report-route import-graph violations (${graphViolations.length}):`);
  for (const v of graphViolations) console.error(`  ${v}`);
  process.exit(1);
}
console.log("Banned-string check passed. Report-route import graph clean.");
