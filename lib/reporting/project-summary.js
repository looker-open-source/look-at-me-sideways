/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const crypto = require('crypto');
const os = require('os');
const path = require('path');
const {computeProjectInventory} = require('../../rules/a1/index.js');
const {computeMaterializationFootprint} = require('../../rules/a2/index.js');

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
 * Build structured summary metrics for Tier 1 reporting.
 *
 * @param {object} params
 * @param {object} params.project
 * @param {Array} params.messages
 * @param {Array} params.builtInRules
 * @param {object} params.ruleStatuses - Map of ruleName -> 'enforced'|'advisory'|'skipped'
 * @param {string} params.mode
 * @param {string=} params.gitRef
 * @param {string=} params.baseline
 * @param {object=} params.gitComparison
 * @return {object}
 */
function buildSummaryReport({
	project,
	messages = [],
	builtInRules = [],
	ruleStatuses = {},
	mode = 'lint',
	gitRef = null,
	baseline = null,
	gitComparison = null,
}) {
	const inventory = computeProjectInventory(project);
	const materialization = computeMaterializationFootprint(project);
	const ruleMetaMap = {};
	for (const r of builtInRules) {
		ruleMetaMap[r.name] = r;
		for (const sub of r.subRules || []) {
			ruleMetaMap[sub] = r;
		}
	}

	const totals = {
		errors: 0,
		enforcedErrors: 0,
		advisoryErrors: 0,
		exempt: 0,
		info: 0,
	};
	const byRule = {};
	const byTag = {};

	for (const msg of messages) {
		if (!msg) continue;
		const ruleId = msg.rule || 'UNKNOWN';
		const meta = ruleMetaMap[ruleId] || {};
		const tags = Array.isArray(msg.tags) ? msg.tags : (meta.tags || []);
		const enforcement = msg.enforcement || ruleStatuses[ruleId] || ruleStatuses[meta.name] || 'enforced';

		if (msg.exempt) {
			totals.exempt += 1;
		} else if (msg.level === 'error') {
			totals.errors += 1;
			if (enforcement === 'advisory') {
				totals.advisoryErrors += 1;
			} else {
				totals.enforcedErrors += 1;
			}
		} else if (msg.level === 'info') {
			totals.info += 1;
		}

		if (msg.level === 'error' && !msg.exempt) {
			if (!byRule[ruleId]) {
				byRule[ruleId] = {
					errors: 0,
					enforcement,
					tags,
				};
			}
			byRule[ruleId].errors += 1;

			for (const tag of tags) {
				if (!byTag[tag]) {
					byTag[tag] = {rules: new Set(), errors: 0};
				}
				byTag[tag].rules.add(ruleId);
				byTag[tag].errors += 1;
			}
		}
	}

	const tagSummary = {};
	for (const [tag, data] of Object.entries(byTag)) {
		tagSummary[tag] = {
			distinctRules: data.rules.size,
			errors: data.errors,
		};
	}

	const coverage = {enforced: 0, advisory: 0, skipped: 0};
	for (const status of Object.values(ruleStatuses)) {
		if (coverage[status] !== undefined) {
			coverage[status] += 1;
		}
	}

	return {
		mode,
		gitRef,
		baseline,
		inventory,
		materialization,
		coverage,
		totals,
		gitComparison,
		byTag: tagSummary,
		byRule,
	};
}

module.exports = {
	getProjectTempDir,
	buildSummaryReport,
};
