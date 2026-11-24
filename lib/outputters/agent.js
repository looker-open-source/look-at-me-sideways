/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const fs = require('fs');
const path = require('path');
const defaultConsole = console;

/**
 * Write Tier 2 NDJSON results to disk and print a compact Tier 1 Markdown summary to stdout.
 *
 * @param {Array} messages - Linter/analysis messages
 * @param {object} options
 * @param {object} options.summary - Structured summary from buildSummaryReport
 * @param {string} options.resultsFile - Path to write Tier 2 NDJSON results
 * @param {boolean=} options.verbose - Include verbose messages in Tier 2
 * @param {object=} options.console - Console override
 * @return {Promise<void>}
 */
async function agent(messages, {
	summary = {},
	resultsFile,
	verbose = false,
	console = defaultConsole,
} = {}) {
	if (resultsFile) {
		fs.mkdirSync(path.dirname(resultsFile), {recursive: true});
		const lines = messages
			.filter((m) => m && (verbose || m.level !== 'verbose'))
			.map((m) => JSON.stringify(m));
		fs.writeFileSync(resultsFile, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8');
	}

	const inv = summary.inventory || {};
	const totals = summary.totals || {};
	const cov = summary.coverage || {};
	const out = [];

	const scopeParts = [`Mode: \`${summary.mode || 'analyze'}\``];
	if (summary.gitRef) scopeParts.push(`Ref: \`${summary.gitRef}\``);
	if (summary.baseline) scopeParts.push(`Baseline: \`${summary.baseline}\``);

	out.push(`# LAMS Analysis Summary`);
	out.push(scopeParts.join(' | '));
	if (resultsFile) {
		out.push(`Results file: \`${resultsFile}\``);
	}
	out.push('');
	out.push(`## Project Inventory`);
	out.push(`- **Files (${inv.files ?? 0})**: ${inv.fileInclusion?.in0Models ?? 0} in 0 models, ${inv.fileInclusion?.in1Model ?? 0} in 1 model, ${inv.fileInclusion?.in2PlusModels ?? 0} in 2+ models`);
	if (inv.fileInclusion?.topModel) {
		out.push(`  - Top model: \`${inv.fileInclusion.topModel.model}\` (${inv.fileInclusion.topModel.count} files) | Bottom: \`${inv.fileInclusion.bottomModel.model}\` (${inv.fileInclusion.bottomModel.count} files)`);
	}
	out.push(`- **Models**: ${inv.models ?? 0} | **Explores**: ${inv.explores ?? 0} in models (${inv.fileExplores ?? 0} in files) | **Views**: ${inv.views ?? 0} in models (${inv.viewInclusion?.declaredInFiles ?? 0} declared in files: ${inv.viewInclusion?.in0Models ?? 0} in 0, ${inv.viewInclusion?.in1Model ?? 0} in 1, ${inv.viewInclusion?.in2PlusModels ?? 0} in 2+ models)`);
	if (inv.viewInclusion?.topModel) {
		out.push(`  - Top model: \`${inv.viewInclusion.topModel.model}\` (${inv.viewInclusion.topModel.count} views) | Bottom: \`${inv.viewInclusion.bottomModel.model}\` (${inv.viewInclusion.bottomModel.count} views)`);
	}
	const mat = summary.materialization || {};
	out.push(`- **Materializations (rebuilt across models)**: ${mat.pdtInstances ?? 0} PDT instances (${mat.pdtsInFiles ?? 0} distinct in files), ${mat.aggregateTableInstances ?? 0} aggregate table instances (${mat.totalRebuiltTables ?? 0} total)`);
	const fieldStats = inv.totalFields > 0 ? inv.fields : inv.fileFields;
	const fieldTotal = inv.totalFields > 0 ? inv.totalFields : (inv.totalFileFields ?? 0);
	const fieldScope = inv.totalFields > 0 ? 'in models' : 'in files';
	if (fieldStats) {
		out.push(`- **Fields (${fieldTotal} ${fieldScope})**: ${fieldStats.dimension ?? 0} dimensions, ${fieldStats.dimension_group ?? 0} dimension_groups, ${fieldStats.measure ?? 0} measures, ${fieldStats.filter ?? 0} filters, ${fieldStats.parameter ?? 0} parameters`);
	}
	out.push('');
	out.push(`## Findings Summary`);
	out.push(`- **Rules**: ${cov.enforced ?? 0} enforced, ${cov.advisory ?? 0} advisory, ${cov.skipped ?? 0} skipped`);
	out.push(`- **Errors**: ${totals.errors ?? 0} total (${totals.enforcedErrors ?? 0} enforced, ${totals.advisoryErrors ?? 0} advisory) | **Exempt**: ${totals.exempt ?? 0}`);

	if (summary.gitComparison) {
		const gc = summary.gitComparison;
		out.push(`- **Vs Baseline (\`${summary.baseline}\`)**: ${gc.new} new, ${gc.existing} existing, ${gc.resolved} resolved`);
	}

	const tagEntries = Object.entries(summary.byTag || {}).sort((a, b) => b[1].errors - a[1].errors);
	if (tagEntries.length) {
		out.push('');
		out.push(`## Impact Areas`);
		out.push(`| Impact Area | Distinct Rules | Errors |`);
		out.push(`| :--- | ---: | ---: |`);
		for (const [tag, data] of tagEntries) {
			out.push(`| ${tag} | ${data.distinctRules} | ${data.errors} |`);
		}
	}

	const ruleEntries = Object.entries(summary.byRule || {}).sort((a, b) => b[1].errors - a[1].errors);
	if (ruleEntries.length) {
		out.push('');
		out.push(`## Findings by Rule`);
		out.push(`| Rule | Errors | Enforcement | Tags |`);
		out.push(`| :--- | ---: | :--- | :--- |`);
		for (const [ruleId, data] of ruleEntries) {
			out.push(`| ${ruleId} | ${data.errors} | ${data.enforcement} | ${(data.tags || []).join(', ')} |`);
		}
	}

	if (resultsFile) {
		out.push('');
		out.push(`## Query Full Results`);
		out.push(`- \`lams query --level=error --limit=25\``);
		if (summary.baseline) {
			out.push(`- \`lams query --level=error --status=new\``);
		}
		if (tagEntries.length) {
			out.push(`- \`lams query --level=error --tag="${tagEntries[0][0]}"\``);
		}
	}

	console.log(out.join('\n'));
}

module.exports = agent;
