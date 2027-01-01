/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ndjson = require('./ndjson.js');
const defaultConsole = console;

const DEFAULT_MAX_RESULTS_FILES = 10;

/**
 * Compute a stable temp directory for a given project working directory.
 *
 * @param {string} cwd
 * @return {string}
 */
function getProjectTempDir(cwd) {
	const hash = crypto.createHash('sha256').update(path.resolve(cwd || process.cwd())).digest('hex').slice(0, 12);
	return path.join(os.tmpdir(), 'lams', hash);
}

/**
 * Generate a unique per-run NDJSON path inside `<tempDir>/runs/`.
 *
 * @param {string} cwd
 * @return {string}
 */
function getRunResultsFile(cwd) {
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const rand = crypto.randomBytes(2).toString('hex');
	return path.join(getProjectTempDir(cwd), 'runs', `results-${stamp}-${rand}.ndjson`);
}

/**
 * Prune oldest auto-generated `results-*.ndjson` files in `runsDir` beyond `maxFiles`.
 *
 * @param {string} runsDir
 * @param {number=} maxFiles
 */
function pruneRunResultsFiles(runsDir, maxFiles = DEFAULT_MAX_RESULTS_FILES) {
	const limit = Math.max(1, Number(maxFiles) || DEFAULT_MAX_RESULTS_FILES);
	if (!fs.existsSync(runsDir)) return;
	const entries = fs.readdirSync(runsDir)
		.filter((name) => /^results-.*\.ndjson$/.test(name))
		.map((name) => {
			const fullPath = path.join(runsDir, name);
			let mtimeMs = 0;
			try {
				mtimeMs = fs.statSync(fullPath).mtimeMs;
			} catch (e) {
				// Ignore race on stat
			}
			return {name, fullPath, mtimeMs};
		})
		.sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));

	for (const stale of entries.slice(limit)) {
		try {
			fs.unlinkSync(stale.fullPath);
		} catch (e) {
			// Ignore unlink errors
		}
	}
}

/**
 * Parse one or more JSONPath prefixes (e.g. "$.model.sales,$.file['a.view']")
 * into normalized arrays of path segments.
 *
 * @param {string|Array<string>=} focus
 * @return {Array<Array<string>>}
 */
function parseFocusPrefixes(focus) {
	if (!focus) return [];
	const rawList = Array.isArray(focus)
		? focus.flatMap((v) => String(v).split(','))
		: String(focus).split(',');
	return rawList
		.map((s) => s.trim())
		.filter(Boolean)
		.map((expr) => {
			const cleaned = expr.replace(/^\$\.?/, '');
			const segments = [];
			const re = /\[['"]([^'"]+)['"]\]|\[([^\]]+)\]|([^.[\]]+)/g;
			let m;
			while ((m = re.exec(cleaned)) !== null) {
				segments.push(m[1] ?? m[2] ?? m[3]);
			}
			return segments;
		})
		.filter((segs) => segs.length > 0);
}

function matchesFocusPrefix(pathArr, prefixes) {
	if (!Array.isArray(pathArr) || !prefixes.length) return false;
	return prefixes.some((prefix) =>
		prefix.length <= pathArr.length &&
		prefix.every((seg, i) => seg === '*' || String(pathArr[i]) === seg),
	);
}

function formatJsonPath(pathArr) {
	if (!Array.isArray(pathArr) || !pathArr.length) return '$';
	return '$' + pathArr.map((seg) => {
		const s = String(seg);
		return /^[a-zA-Z0-9_$]+$/.test(s) ? `.${s}` : `[${JSON.stringify(s)}]`;
	}).join('');
}

/**
 * Strip legacy/internal fields (like `location`) so Tier 2 NDJSON contains only
 * clean normalized finding fields.
 *
 * @param {object} m
 * @return {object}
 */
function toAgentRecord(m) {
	return {
		rule: m.rule,
		level: m.level,
		...(Array.isArray(m.path) ? {path: m.path} : {}),
		...(m.file ? {file: m.file} : {}),
		...(m.line !== undefined ? {line: m.line} : {}),
		description: m.description,
		...(m.exempt !== undefined ? {exempt: m.exempt} : {}),
		...(m.hint !== undefined ? {hint: m.hint} : {}),
		...(m.ref ? {ref: m.ref} : {}),
		...(m.status ? {status: m.status} : {}),
	};
}

/**
 * Aggregate findings into structured Tier 1 summary metrics using unique error paths
 * as the primary metric.
 *
 * @param {object} params
 * @return {object}
 */
function buildSummaryReport({
	messages = [],
	builtInRules = [],
	ruleStatuses = {},
	mode = 'lint',
	refs = null,
	baseline = null,
	refDiffs = null,
	focus = null,
}) {
	const focusPrefixes = parseFocusPrefixes(focus);
	const ruleMetaMap = {};
	for (const r of builtInRules) {
		ruleMetaMap[r.name] = r;
		for (const sub of r.subRules || []) {
			ruleMetaMap[sub] = {
				...r,
				shortSummary: (r.subRuleShortSummaries && r.subRuleShortSummaries[sub]) || r.shortSummary || '',
			};
		}
	}

	const totals = {
		errors: 0,
		errorPaths: 0,
		exempt: 0,
		info: 0,
	};
	const byRule = {};
	const byTag = {};

	const ensureRuleEntry = (ruleId) => {
		if (!byRule[ruleId]) {
			const meta = ruleMetaMap[ruleId] || {};
			byRule[ruleId] = {
				errors: 0,
				exempt: 0,
				pathSet: new Set(),
				shortSummary: meta.shortSummary || '',
				sample: null,
				sampleFocused: false,
			};
		}
		return byRule[ruleId];
	};

	for (const msg of messages) {
		if (!msg) continue;
		const ruleId = msg.rule || 'UNKNOWN';
		const meta = ruleMetaMap[ruleId] || {};
		const tags = meta.tags || [];

		if (msg.exempt) {
			totals.exempt += 1;
			ensureRuleEntry(ruleId).exempt += 1;
		} else if (msg.level === 'error') {
			totals.errors += 1;
			const entry = ensureRuleEntry(ruleId);
			entry.errors += 1;
			const locKey = Array.isArray(msg.path) ? JSON.stringify(msg.path) : (msg.location || '(project)');
			const isNewPath = !entry.pathSet.has(locKey);
			entry.pathSet.add(locKey);

			const isFocused = matchesFocusPrefix(msg.path, focusPrefixes);
			if (!entry.sample || (!entry.sampleFocused && isFocused)) {
				entry.sample = {
					path: Array.isArray(msg.path) ? msg.path : null,
					file: msg.file || null,
					line: msg.line !== undefined ? msg.line : null,
					description: msg.description || '',
				};
				entry.sampleFocused = isFocused;
			}

			if (isNewPath) {
				totals.errorPaths += 1;
				for (const tag of tags) {
					if (!byTag[tag]) {
						byTag[tag] = {rules: new Set(), errorPaths: 0};
					}
					byTag[tag].rules.add(ruleId);
					byTag[tag].errorPaths += 1;
				}
			}
		} else if (msg.level === 'info') {
			totals.info += 1;
		}
	}

	// Ensure rules that only had resolved errors in refDiffs still appear in byRule
	if (Array.isArray(refDiffs)) {
		for (const diff of refDiffs) {
			for (const ruleId of Object.keys(diff.byRule || {})) {
				ensureRuleEntry(ruleId);
			}
		}
	}

	const finalizedByRule = {};
	const multiErrorRules = [];
	for (const [ruleId, data] of Object.entries(byRule)) {
		const errorPaths = data.pathSet.size;
		const hasDiff = Array.isArray(refDiffs) && refDiffs.some((d) => d.byRule && d.byRule[ruleId]);
		if (errorPaths === 0 && !hasDiff) continue;
		finalizedByRule[ruleId] = {
			errors: data.errors,
			errorPaths,
			exempt: data.exempt,
			shortSummary: data.shortSummary,
			sample: data.sample,
		};
		if (data.errors > errorPaths) {
			multiErrorRules.push({ruleId, errors: data.errors, errorPaths});
		}
	}

	const tagSummary = {};
	for (const [tag, data] of Object.entries(byTag)) {
		tagSummary[tag] = {
			distinctRules: data.rules.size,
			errorPaths: data.errorPaths,
		};
	}

	const coverage = {evaluated: 0, skipped: 0};
	const skippedRules = [];
	const passingRules = [];
	for (const [ruleName, status] of Object.entries(ruleStatuses)) {
		const meta = ruleMetaMap[ruleName] || {};
		if (status === 'skipped') {
			coverage.skipped += 1;
			skippedRules.push({id: ruleName, shortSummary: meta.shortSummary || ''});
		} else {
			coverage.evaluated += 1;
			const checkIds = [ruleName, ...(meta.subRules || [])];
			const hasCurrentError = checkIds.some((id) => (finalizedByRule[id]?.errorPaths || 0) > 0);
			if (!hasCurrentError) {
				passingRules.push({id: ruleName, shortSummary: meta.shortSummary || ''});
			}
		}
	}
	skippedRules.sort((a, b) => a.id.localeCompare(b.id));
	passingRules.sort((a, b) => a.id.localeCompare(b.id));

	return {
		mode,
		refs,
		baseline,
		refDiffs,
		coverage,
		skippedRules,
		passingRules,
		totals,
		multiErrorRules,
		byTag: tagSummary,
		byRule: finalizedByRule,
	};
}

/**
 * Write Tier 2 NDJSON results to disk and print a compact Tier 1 Markdown summary to stdout.
 *
 * @param {Array} messages - Linter/analysis messages (all refs on multi-ref runs)
 * @param {object} options
 * @param {object} options.summary - Structured summary from buildSummaryReport
 * @param {string} options.resultsFile - Path to write Tier 2 NDJSON results
 * @param {boolean=} options.autoPrune - Whether to prune sibling auto-generated run files
 * @param {number=} options.maxResultsFiles - Max auto-generated run files to retain
 * @param {boolean=} options.verbose - Include verbose messages in Tier 2
 * @param {object=} options.console - Console override
 * @return {Promise<void>}
 */
async function agent(messages, {
	summary = {},
	resultsFile,
	autoPrune = false,
	maxResultsFiles = DEFAULT_MAX_RESULTS_FILES,
	verbose = false,
	console = defaultConsole,
} = {}) {
	if (resultsFile) {
		const cleanRecords = messages.filter(Boolean).map(toAgentRecord);
		ndjson(cleanRecords, {resultsFile, verbose});
		if (autoPrune) {
			pruneRunResultsFiles(path.dirname(resultsFile), maxResultsFiles);
		}
	}

	const totals = summary.totals || {};
	const cov = summary.coverage || {};
	const refDiffs = Array.isArray(summary.refDiffs) && summary.refDiffs.length ? summary.refDiffs : null;
	const skippedRules = Array.isArray(summary.skippedRules) ? summary.skippedRules : [];
	const passingRules = Array.isArray(summary.passingRules) ? summary.passingRules : [];
	const out = [];

	const scopeParts = [`Mode: \`${summary.mode || 'analyze'}\``];
	if (summary.baseline) {
		scopeParts.push(`Baseline: \`${summary.baseline}\``);
	}
	if (Array.isArray(summary.refs) && summary.refs.length) {
		scopeParts.push(`Refs: \`${summary.refs.join(' → ')}\``);
	}

	out.push(`# LAMS Analysis Summary`);
	out.push(scopeParts.join(' | '));

	out.push('');
	out.push(`## Findings Summary`);
	out.push(`- **Rules**: ${cov.evaluated ?? 0} evaluated, ${cov.skipped ?? 0} skipped`);
	out.push(`- **Error Paths**: ${totals.errorPaths ?? 0} | **Exempt**: ${totals.exempt ?? 0}`);

	if (refDiffs) {
		for (const d of refDiffs) {
			out.push(`- **Diff (\`${d.from} → ${d.to}\`)**: +${d.added} new, -${d.removed} resolved, ${d.existing} unchanged`);
		}
	}

	const tagEntries = Object.entries(summary.byTag || {}).sort((a, b) => b[1].errorPaths - a[1].errorPaths);
	if (tagEntries.length) {
		out.push('');
		out.push(`## Impact Areas`);
		out.push(`| Impact Area | Distinct Rules with Errors | Error Paths |`);
		out.push(`| :--- | ---: | ---: |`);
		for (const [tag, data] of tagEntries) {
			out.push(`| ${tag} | ${data.distinctRules} | ${data.errorPaths} |`);
		}
	}

	const ruleEntries = Object.entries(summary.byRule || {}).sort((a, b) => b[1].errorPaths - a[1].errorPaths || a[0].localeCompare(b[0]));
	if (ruleEntries.length) {
		out.push('');
		out.push(`## Findings by Rule`);
		for (const [ruleId, data] of ruleEntries) {
			const header = data.shortSummary ? `**${ruleId}** (${data.shortSummary})` : `**${ruleId}**`;
			out.push(`- ${header}`);
			out.push(`  - Error paths: ${data.errorPaths}`);
			if (refDiffs) {
				for (const d of refDiffs) {
					const rd = d.byRule[ruleId];
					out.push(`  - Δ ${d.from}→${d.to}: ${rd ? `(+${rd.added}, -${rd.removed})` : '(+0, -0)'}`);
				}
			}
			if (data.exempt > 0) {
				out.push(`  - Exempt: ${data.exempt}`);
			}
			if (data.sample) {
				const samplePath = data.sample.path ? formatJsonPath(data.sample.path) : (data.sample.file || '$');
				const locSuffix = data.sample.file
					? ` (${data.sample.file}${data.sample.line !== undefined && data.sample.line !== null ? ':' + data.sample.line : ''})`
					: '';
				out.push(`  - Sample: \`${samplePath}\`${locSuffix} — ${data.sample.description}`);
			}
		}
	}

	if (totals.errors > totals.errorPaths && Array.isArray(summary.multiErrorRules) && summary.multiErrorRules.length) {
		const details = summary.multiErrorRules
			.map((r) => `${r.ruleId} (${r.errors} errors across ${r.errorPaths} paths)`)
			.join(', ');
		out.push('');
		out.push(`## Multiple Errors per Path`);
		out.push(`Total raw error messages: **${totals.errors}** across **${totals.errorPaths}** unique error paths (${details}).`);
	}

	out.push('');
	out.push(`## Additional Rule Info`);
	out.push(`- Run \`lams rules\` for effective rule config, or \`lams rules <ID...>\` (e.g. \`lams rules T16 F12\`) for full local rule docs.`);
	if (passingRules.length) {
		const passingFormatted = passingRules
			.map((r) => (r.shortSummary ? `${r.id} (${r.shortSummary})` : r.id))
			.join(', ');
		out.push(`- **Passing rules**: ${passingFormatted}`);
	}
	if (skippedRules.length) {
		const skippedFormatted = skippedRules
			.map((r) => (r.shortSummary ? `${r.id} (${r.shortSummary})` : r.id))
			.join(', ');
		out.push(`- **Skipped rules**: ${skippedFormatted}`);
	}

	if (resultsFile) {
		out.push('');
		out.push(`## Full Results (NDJSON)`);
		out.push(`Path: \`${resultsFile}\` (one JSON object per line)`);
		const schemaFields = [
			'`rule` (string)',
			'`level` ("error"|"info"|"verbose")',
			'`path` (string[]?, matched JSON path)',
			'`file` (string?)',
			'`line` (number?)',
			'`description` (string)',
			'`exempt` (boolean?)',
			'`hint` (string?)',
			...(refDiffs
				? ['`ref` (string)', '`status` ("new"|"existing")']
				: ['`ref` (string?, multi-ref)', '`status` ("new"|"existing"?, multi-ref)']),
		];
		out.push(`Fields: ${schemaFields.join(', ')}`);
	}

	console.log(out.join('\n'));
}

agent.getProjectTempDir = getProjectTempDir;
agent.getRunResultsFile = getRunResultsFile;
agent.pruneRunResultsFiles = pruneRunResultsFiles;
agent.buildSummaryReport = buildSummaryReport;
agent.DEFAULT_MAX_RESULTS_FILES = DEFAULT_MAX_RESULTS_FILES;

module.exports = agent;
