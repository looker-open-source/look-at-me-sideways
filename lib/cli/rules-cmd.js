/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const fs = require('fs');
const path = require('path');
const lkmlParser = require('lookml-parser');

/**
 * List built-in rules with metadata and effective status in the current manifest.
 *
 * @param {object} options
 * @param {object=} io
 * @return {Array<object>}
 */
function rulesCommand(options = {}, {console = global.console} = {}) {
	const cwd = options.cwd || process.cwd();
	const rulesDir = path.resolve(__dirname, '../../rules');
	const categoriesPath = path.join(rulesDir, 'categories.json');
	const categories = fs.existsSync(categoriesPath)
		? JSON.parse(fs.readFileSync(categoriesPath, 'utf8'))
		: [];
	const catOrder = Object.fromEntries(categories.map((c) => [c.id, c.order]));

	let manifestRules = {};
	const manifestPath = path.join(cwd, 'manifest.lkml');
	if (fs.existsSync(manifestPath)) {
		try {
			const parsed = lkmlParser.parse(fs.readFileSync(manifestPath, 'utf8'), {
				conditionalCommentString: 'LAMS',
			});
			manifestRules = parsed?.rule || {};
		} catch (e) {
			// Ignore parse errors when introspecting rules
		}
	}

	let rules = fs.readdirSync(rulesDir, {withFileTypes: true})
		.filter((d) => d.isDirectory() && fs.existsSync(path.join(rulesDir, d.name, 'meta.json')))
		.map((d) => {
			const meta = JSON.parse(fs.readFileSync(path.join(rulesDir, d.name, 'meta.json'), 'utf8'));
			const id = (meta.id || d.name).toUpperCase();
			const mr = manifestRules[id];
			const lintStatus = mr
				? (mr.enabled === false || (Array.isArray(mr.enabled) && !mr.enabled.map((v) => String(v).toLowerCase()).includes('lint')) ? 'skipped' : 'enforced')
				: (meta.defaultEnabled ? 'enforced' : 'skipped');
			const analyzeStatus = mr
				? (mr.enabled === false || (Array.isArray(mr.enabled) && !mr.enabled.map((v) => String(v).toLowerCase()).includes('analyze')) ? 'skipped' : 'enforced')
				: (meta.defaultAnalyze === false ? 'skipped' : 'advisory');

			return {
				id,
				category: meta.category || 'other',
				order: meta.order ?? 999,
				defaultEnabled: Boolean(meta.defaultEnabled),
				defaultAnalyze: meta.defaultAnalyze !== false,
				tags: Array.isArray(meta.tags) ? meta.tags : [],
				shortSummary: meta.shortSummary || '',
				subRules: Array.isArray(meta.subRules) ? meta.subRules : undefined,
				lintStatus,
				analyzeStatus,
			};
		})
		.sort((a, b) => (catOrder[a.category] ?? 99) - (catOrder[b.category] ?? 99) || a.order - b.order || a.id.localeCompare(b.id));

	if (options.tag) {
		const targetTag = String(options.tag).toLowerCase();
		rules = rules.filter((r) => r.tags.some((t) => t.toLowerCase() === targetTag));
	}
	if (options.category) {
		const targetCat = String(options.category).toLowerCase();
		rules = rules.filter((r) => r.category.toLowerCase() === targetCat);
	}

	const format = options.json ? 'json' : (options.format || 'table');
	if (format === 'json') {
		console.log(JSON.stringify(rules, null, 2));
	} else {
		console.log('Rule\tCategory\tLint\tAnalyze\tTags\tSummary');
		for (const r of rules) {
			console.log([
				r.id,
				r.category,
				r.lintStatus,
				r.analyzeStatus,
				r.tags.join(', '),
				r.shortSummary,
			].join('\t'));
		}
	}

	return rules;
}

module.exports = rulesCommand;
