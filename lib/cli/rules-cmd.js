/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const fs = require('fs');
const path = require('path');
const lkmlParser = require('lookml-parser');
const loadManifest = require('../loaders/manifest/manifest.js');

const BUILTIN_DOCS_BASE = 'https://looker-open-source.github.io/look-at-me-sideways/rules.html#';
const TRUNCATE_LEN = 50;

function isEnabledInMode(mr, defaultFlag, mode) {
	if (mr) {
		if (mr.enabled === false) return false;
		if (Array.isArray(mr.enabled)) {
			return mr.enabled.map((v) => String(v).toLowerCase()).includes(mode);
		}
		return true;
	}
	return Boolean(defaultFlag);
}

function formatEnabledLabel(lintOn, analyzeOn) {
	if (lintOn && analyzeOn) return 'Yes';
	if (lintOn) return '[lint]';
	if (analyzeOn) return '[analyze]';
	return 'No';
}

function formatAttrValue(key, val, expandSet) {
	const expanded = expandSet.has('all') || expandSet.has(key);
	if (typeof val === 'string') {
		if (!expanded && val.length > TRUNCATE_LEN) {
			return `${JSON.stringify(val.slice(0, TRUNCATE_LEN) + '...')} (${val.length} chars; use --expand=${key})`;
		}
		return JSON.stringify(val);
	}
	const json = JSON.stringify(val);
	if (!expanded && json.length > TRUNCATE_LEN) {
		return `${json.slice(0, TRUNCATE_LEN)}... (${json.length} chars; use --expand=${key})`;
	}
	return json;
}

/**
 * List built-in and custom rules with effective manifest configuration,
 * or inspect specific rule IDs with full effective attributes and local docs.
 *
 * @param {object} options
 * @param {object=} io
 * @return {Promise<Array<object>>}
 */
async function rulesCommand(options = {}, {console = global.console, process = global.process} = {}) {
	const cwd = options.cwd || process.cwd();
	const rulesDir = path.resolve(__dirname, '../../rules');
	const categoriesPath = path.join(rulesDir, 'categories.json');
	const categories = fs.existsSync(categoriesPath)
		? JSON.parse(fs.readFileSync(categoriesPath, 'utf8'))
		: [];
	const catOrder = Object.fromEntries(categories.map((c) => [c.id, c.order]));

	const project = {};
	const manifestPath = path.join(cwd, 'manifest.lkml');
	if (fs.existsSync(manifestPath)) {
		try {
			project.manifest = lkmlParser.parse(fs.readFileSync(manifestPath, 'utf8'), {
				conditionalCommentString: 'LAMS',
			});
			project.manifest.$file_path = 'manifest.lkml';
		} catch (e) {
			// Ignore parse errors when introspecting rules
		}
	}

	const {manifest} = await loadManifest(project, {
		cwd,
		manifestDefaults: options.manifestDefaults,
		manifestOverrides: options.manifest,
	}, {process});
	const manifestRules = manifest && manifest.rule || {};

	const positionalIds = Array.isArray(options._) ? options._.slice(1) : [];
	const requestedIds = new Set([
		...positionalIds,
		...(Array.isArray(options.ids) ? options.ids : (options.ids ? String(options.ids).split(',') : [])),
	].map((s) => String(s).trim().toUpperCase()).filter(Boolean));
	const isLookup = requestedIds.size > 0;
	const includeDocs = Boolean(options.docs) || isLookup;
	const expandSet = new Set(
		(Array.isArray(options.expand)
			? options.expand.flatMap((v) => String(v).split(','))
			: options.expand ? String(options.expand).split(',') : [])
			.map((s) => s.trim())
			.filter(Boolean),
	);

	const builtInIds = new Set();
	const builtInSubRuleIds = new Set();

	let rules = fs.readdirSync(rulesDir, {withFileTypes: true})
		.filter((d) => d.isDirectory() && fs.existsSync(path.join(rulesDir, d.name, 'meta.json')))
		.flatMap((d) => {
			const meta = JSON.parse(fs.readFileSync(path.join(rulesDir, d.name, 'meta.json'), 'utf8'));
			const id = (meta.id || d.name).toUpperCase();
			builtInIds.add(id);
			const subRuleList = Array.isArray(meta.subRules) ? meta.subRules : [];
			for (const sub of subRuleList) {
				builtInSubRuleIds.add(sub);
			}
			const mr = manifestRules[id] && !manifestRules[id].custom ? manifestRules[id] : null;
			const lintOn = isEnabledInMode(mr, Boolean(meta.defaultEnabled), 'lint');
			const analyzeOn = isEnabledInMode(mr, meta.defaultAnalyze !== false, 'analyze');
			const enabled = formatEnabledLabel(lintOn, analyzeOn);
			const allowExemptions = mr && mr.allow_exemptions !== undefined ? Boolean(mr.allow_exemptions) : true;
			const passExisting = Boolean(mr && mr.pass_existing);

			const manifestOpts = mr && mr.options || null;
			const lintOptions = (meta.defaultOptions || manifestOpts)
				? {...(meta.defaultOptions || {}), ...(manifestOpts || {})}
				: undefined;
			const analyzeBase = meta.analyzeOptions || meta.defaultOptions || null;
			const analyzeOptions = (analyzeBase || manifestOpts)
				? {...(analyzeBase || {}), ...(manifestOpts || {})}
				: undefined;

			const readmePath = path.join(rulesDir, d.name, 'README.md');
			const readDocs = () => (fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8').trim() : undefined);

			const docs = (includeDocs && (!requestedIds.size || requestedIds.has(id))) ? readDocs() : undefined;

			const effectiveConfig = {
				id,
				source: 'built-in',
				category: meta.category || 'other',
				enabled,
				allow_exemptions: allowExemptions,
				pass_existing: passExisting,
				tags: Array.isArray(meta.tags) ? meta.tags : [],
				doc_url: (mr && mr.doc_url) || `${BUILTIN_DOCS_BASE}${id.toLowerCase()}`,
				...(meta.summary ? {summary: meta.summary} : {}),
				...(lintOptions ? {lint_options: lintOptions} : {}),
				...(analyzeOptions ? {analyze_options: analyzeOptions} : {}),
				...(subRuleList.length ? {sub_rules: subRuleList} : {}),
			};

			const parentEntry = {
				id,
				source: 'built-in',
				category: meta.category || 'other',
				order: meta.order ?? 999,
				subOrder: 0,
				defaultEnabled: Boolean(meta.defaultEnabled),
				defaultAnalyze: meta.defaultAnalyze !== false,
				enabled,
				allowExemptions,
				passExisting,
				tags: Array.isArray(meta.tags) ? meta.tags : [],
				shortSummary: meta.shortSummary || '',
				summary: meta.summary || '',
				docUrl: effectiveConfig.doc_url,
				...(docs ? {docs} : {}),
				subRules: subRuleList.length ? subRuleList : undefined,
				...(lintOptions ? {lintOptions} : {}),
				...(analyzeOptions ? {analyzeOptions} : {}),
				effectiveConfig,
			};

			const defaultEnabledSubSet = Array.isArray(meta.defaultEnabledSubRules)
				? new Set(meta.defaultEnabledSubRules)
				: null;

			const subEntries = subRuleList.map((subId, idx) => {
				const subMr = manifestRules[subId] && !manifestRules[subId].custom ? manifestRules[subId] : null;
				const subDefaultLint = defaultEnabledSubSet
					? defaultEnabledSubSet.has(subId)
					: Boolean(meta.defaultEnabled);
				const subLintOn = subMr
					? isEnabledInMode(subMr, subDefaultLint, 'lint')
					: (mr ? lintOn : subDefaultLint);
				const subAnalyzeOn = subMr
					? isEnabledInMode(subMr, meta.defaultAnalyze !== false, 'analyze')
					: (mr ? analyzeOn : meta.defaultAnalyze !== false);
				const subEnabled = formatEnabledLabel(subLintOn, subAnalyzeOn);
				const subAllowExemptions = subMr && subMr.allow_exemptions !== undefined
					? Boolean(subMr.allow_exemptions)
					: allowExemptions;
				const subPassExisting = subMr && subMr.pass_existing !== undefined
					? Boolean(subMr.pass_existing)
					: passExisting;
				const subShortSummary = (meta.subRuleShortSummaries && meta.subRuleShortSummaries[subId]) || '';
				const subDocUrl = (subMr && subMr.doc_url) || `${BUILTIN_DOCS_BASE}${id.toLowerCase()}`;
				const subDocs = (includeDocs && (!requestedIds.size || requestedIds.has(subId.toUpperCase())))
					? readDocs()
					: undefined;

				const subEffectiveConfig = {
					id: subId,
					parent_rule: id,
					source: 'built-in',
					category: meta.category || 'other',
					enabled: subEnabled,
					allow_exemptions: subAllowExemptions,
					pass_existing: subPassExisting,
					tags: Array.isArray(meta.tags) ? meta.tags : [],
					doc_url: subDocUrl,
					...(subShortSummary ? {summary: subShortSummary} : {}),
				};

				return {
					id: subId,
					parentRule: id,
					source: 'built-in',
					category: meta.category || 'other',
					order: meta.order ?? 999,
					subOrder: idx + 1,
					defaultEnabled: subDefaultLint,
					defaultAnalyze: meta.defaultAnalyze !== false,
					enabled: subEnabled,
					allowExemptions: subAllowExemptions,
					passExisting: subPassExisting,
					tags: Array.isArray(meta.tags) ? meta.tags : [],
					shortSummary: subShortSummary,
					summary: subShortSummary || meta.summary || '',
					docUrl: subDocUrl,
					...(subDocs ? {docs: subDocs} : {}),
					effectiveConfig: subEffectiveConfig,
				};
			});

			return [parentEntry, ...subEntries];
		})
		.sort((a, b) => (catOrder[a.category] ?? 99) - (catOrder[b.category] ?? 99) || a.order - b.order || (a.subOrder ?? 0) - (b.subOrder ?? 0) || a.id.localeCompare(b.id));

	// Include custom rules declared in the effective manifest
	for (const [id, mr] of Object.entries(manifestRules)) {
		if (!mr || id.startsWith('$')) continue;
		const isBuiltIn = builtInIds.has(id) && !mr.custom;
		const isBuiltInSub = builtInSubRuleIds.has(id) && !mr.custom && !mr.match && !mr.expr_rule;
		if (isBuiltIn || isBuiltInSub) continue;

		const lintOn = isEnabledInMode(mr, false, 'lint');
		const analyzeOn = isEnabledInMode(mr, false, 'analyze');
		const enabled = formatEnabledLabel(lintOn, analyzeOn);
		const allowExemptions = mr.allow_exemptions !== undefined ? Boolean(mr.allow_exemptions) : true;
		const passExisting = Boolean(mr.pass_existing);

		const effectiveConfig = {
			id,
			source: 'custom',
			category: 'custom',
			enabled,
			allow_exemptions: allowExemptions,
			pass_existing: passExisting,
			...Object.fromEntries(
				Object.entries(mr).filter(([k]) => !k.startsWith('$') && !['enabled', 'allow_exemptions', 'pass_existing'].includes(k)),
			),
		};

		rules.push({
			id,
			source: 'custom',
			category: 'custom',
			order: 1000,
			defaultEnabled: false,
			defaultAnalyze: false,
			enabled,
			allowExemptions,
			passExisting,
			tags: Array.isArray(mr.tags) ? mr.tags : [],
			shortSummary: mr.short_summary || '',
			summary: mr.description || '',
			...(mr.doc_url ? {docUrl: mr.doc_url} : {}),
			...(mr.options ? {lintOptions: mr.options, analyzeOptions: mr.options} : {}),
			effectiveConfig,
		});
	}

	if (requestedIds.size) {
		rules = rules.filter((r) => requestedIds.has(r.id.toUpperCase()));
	}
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
	} else if (isLookup || Boolean(options.docs)) {
		for (const r of rules) {
			const title = r.shortSummary ? `${r.id} (${r.shortSummary})` : r.id;
			console.log(`## ${title}`);
			for (const [k, v] of Object.entries(r.effectiveConfig || {})) {
				if (k === 'id') continue;
				console.log(`  ${k}: ${formatAttrValue(k, v, expandSet)}`);
			}
			if (r.docs) {
				console.log(`\n${r.docs}\n`);
			}
		}
	} else {
		const showAllowExemptions = rules.some((r) => r.allowExemptions === false);
		const showPassExisting = rules.some((r) => r.passExisting === true);
		const headers = [
			'Rule',
			'Enabled?',
			...(showAllowExemptions ? ['Allow exemptions?'] : []),
			...(showPassExisting ? ['Pass Existing?'] : []),
			'Tags',
		];
		console.log(headers.join('\t'));
		for (const r of rules) {
			const label = r.shortSummary ? `${r.id} (${r.shortSummary})` : r.id;
			const row = [
				label,
				r.enabled,
				...(showAllowExemptions ? [r.allowExemptions ? 'Yes' : 'No'] : []),
				...(showPassExisting ? [r.passExisting ? 'Yes' : 'No'] : []),
				r.tags.join(', '),
			];
			console.log(row.join('\t'));
		}
	}

	return rules;
}

module.exports = rulesCommand;
