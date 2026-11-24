#! /usr/bin/env node
/* Copyright (c) 2018 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */
const defaultConsole = console;
const defaultProcess = process;
const path = require('path');
const {runBuiltInRules} = require('./lib/runner/run-rules-parallel.js');
const {getProjectTempDir, buildSummaryReport} = require('./lib/reporting/project-summary.js');

/**
 * Determine whether a built-in rule should run for the given mode (`lint`, `analyze`, `summary`).
 *
 * @param {object} ruleMeta - Built-in rule metadata
 * @param {object=} manifestRule - Rule declaration from manifest (if any)
 * @param {string} mode - 'lint' | 'analyze' | 'summary'
 * @return {object} Status object `{run, enforcement}`
 */
function resolveBuiltInRuleStatus(ruleMeta, manifestRule, mode) {
	if (mode === 'summary') {
		if (ruleMeta.category === 'analysis' && manifestRule?.enabled !== false) {
			return {run: true, enforcement: manifestRule ? 'enforced' : 'advisory'};
		}
		return {run: false, enforcement: 'skipped'};
	}

	if (manifestRule) {
		const enabled = manifestRule.enabled;
		if (enabled === false) {
			return {run: false, enforcement: 'skipped'};
		}
		if (Array.isArray(enabled)) {
			const allowed = enabled.map((v) => String(v).toLowerCase());
			return allowed.includes(mode)
				? {run: true, enforcement: 'enforced'}
				: {run: false, enforcement: 'skipped'};
		}
		return {run: true, enforcement: 'enforced'};
	}

	if (mode === 'analyze') {
		return ruleMeta.defaultAnalyze !== false
			? {run: true, enforcement: 'advisory'}
			: {run: false, enforcement: 'skipped'};
	}

	return ruleMeta.defaultEnabled
		? {run: true, enforcement: 'enforced'}
		: {run: false, enforcement: 'skipped'};
}

/**
 * Fast pre-check to see if W1 might be enabled so we can skip $strings construction when unused.
 *
 * @param {object} params
 * @return {boolean}
 */
function mayUseW1({fs, cwd, manifestOverrides, manifestDefaults, mode}) {
	if (mode === 'summary') return false;
	const checkText = (txt) => typeof txt === 'string' && /\bW1\b|\$strings\b/i.test(txt);
	const checkObj = (obj) => obj && typeof obj === 'object' && (Boolean(obj.rule?.W1) || /\$strings\b/i.test(JSON.stringify(obj)));
	if (checkText(manifestOverrides) || checkObj(manifestOverrides)) return true;
	if (checkText(manifestDefaults) || checkObj(manifestDefaults)) return true;
	try {
		const manifestPath = path.join(cwd, 'manifest.lkml');
		if (fs.existsSync(manifestPath)) {
			return /\bW1\b|\$strings\b/i.test(fs.readFileSync(manifestPath, 'utf8'));
		}
	} catch (e) {
		return true;
	}
	return false;
}

/**
 * Load all built-in rule metadata from `rules/<id>/meta.json`.
 *
 * @param {object} fs
 * @return {Array<object>}
 */
function loadBuiltInRulesMeta(fs) {
	const rulesDir = path.join(__dirname, 'rules');
	return fs.readdirSync(rulesDir, {withFileTypes: true})
		.filter((dirent) => dirent.isDirectory() && fs.existsSync(path.join(rulesDir, dirent.name, 'index.js')))
		.map((dirent) => {
			const metaPath = path.join(rulesDir, dirent.name, 'meta.json');
			const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
			return {
				name: dirent.name.toUpperCase(),
				category: meta.category || 'other',
				defaultEnabled: Boolean(meta.defaultEnabled),
				defaultAnalyze: meta.defaultAnalyze !== false,
				subRules: Array.isArray(meta.subRules) ? meta.subRules : [],
				tags: Array.isArray(meta.tags) ? meta.tags : [],
				shortSummary: meta.shortSummary || '',
				summary: meta.summary || '',
			};
		});
}

/**
 * Evaluate all applicable rules on a parsed project.
 *
 * @param {object} project
 * @param {object} options
 * @param {object} ctx
 * @return {Promise<object>}
 */
async function evaluateProject(project, options, {console, process, fs, get, builtInRules, mode, workers}) {
	const cwd = options.cwd || process.cwd();
	const checkCustomRule = require('./lib/custom-rule/custom-rule.js');
	let messages = [];

	/* Loading project manifest settings */ {
		console.log('Getting manifest and rule info...');
		const loadManifest = require('./lib/loaders/manifest/manifest.js');
		const loadManifestResult = await loadManifest(project, {
			cwd,
			manifestDefaults: options.manifestDefaults,
			manifestOverrides: options.manifest,
		}, {process});
		project.manifest = loadManifestResult.manifest;
		messages = messages.concat(loadManifestResult.messages);
	}

	/* Loading central exemptions */ {
		const {lamsRuleExemptionsPath} = options;
		const loadLamsExemptions = require('./lib/loaders/lams-exemptions.js');
		const result = await loadLamsExemptions({cwd, lamsRuleExemptionsPath});
		messages = messages.concat(result.messages || []);
		project.centralExemptions = result.centralExemptions;
	}

	project.name = false
		|| project.manifest && project.manifest.project_name
		|| options.projectName
		|| (options.cwd || process.cwd() || '').split(path.sep).filter(Boolean).slice(-1)[0]
		|| 'unknown_project';

	console.log('> Manifest and exemptions done');
	console.log('Checking rules... ');

	const builtInRuleMap = {};
	const builtInSubRuleMap = {};
	for (const r of builtInRules) {
		builtInRuleMap[r.name] = r;
		for (const sub of r.subRules) {
			builtInSubRuleMap[sub] = r;
		}
	}

	const allRulesDocUrl = 'https://github.com/looker-open-source/look-at-me-sideways/blob/master/docs/all-rules.md';
	if (!project.manifest) {
		const msgText = `No project manifest available in which to find rule declarations/settings. As of LAMS v3, built-in rules must be opted-in to. See ${allRulesDocUrl}`;
		console.log(` > ${msgText}`);
		messages.push({rule: 'LAMS5', level: 'info', location: 'project', description: msgText});
	} else if (!project.manifest.rule) {
		const msgText = `No rules specified in manifest. As of LAMS v3, built-in rules must be opted-in to. See ${allRulesDocUrl}`;
		console.log(` > ${msgText}`);
		messages.push({rule: 'LAMS5', level: 'info', location: 'manifest', description: msgText});
	}

	const manifestRules = project.manifest && project.manifest.rule || {};
	const ruleStatuses = {};
	const builtInTasks = [];
	const customRules = [];

	for (const rMeta of builtInRules) {
		const manifestRule = manifestRules[rMeta.name];
		if (manifestRule && manifestRule.custom) {
			continue;
		}
		const status = resolveBuiltInRuleStatus(rMeta, manifestRule, mode);
		ruleStatuses[rMeta.name] = status.enforcement;
		if (status.run) {
			const ruleObj = manifestRule || {$name: rMeta.name, _defaultOnly: true};
			if (manifestRule && (manifestRule.match || manifestRule.expr_rule || manifestRule.before_all || manifestRule.description)) {
				messages.push({
					rule: 'LAMS3',
					level: 'info',
					description: `Rule ${rMeta.name} is a built-in rule. Some rule declaration properties (e.g. match, expr_rule, before_all) have been ignored.`,
				});
			}
			builtInTasks.push({rule: ruleObj, meta: rMeta, enforcement: status.enforcement});
		}
	}

	for (const rule of Object.values(manifestRules)) {
		if (rule.enabled === false) continue;
		if (Array.isArray(rule.enabled) && !rule.enabled.map((v) => String(v).toLowerCase()).includes(mode)) {
			continue;
		}
		if (builtInSubRuleMap[rule.$name] && !rule.custom && !rule.match && !rule.expr_rule) {
			continue;
		}
		if (builtInRuleMap[rule.$name] && !rule.custom) {
			continue;
		}
		customRules.push(rule);
	}

	const rulesDir = path.join(__dirname, 'rules');
	const builtInResults = await runBuiltInRules(project, builtInTasks, {rulesDir, workers});
	for (let i = 0; i < builtInResults.length; i++) {
		const res = builtInResults[i];
		const task = builtInTasks[i];
		if (res.resultRule) {
			task.rule.match = task.rule.match ?? res.resultRule.match;
			task.rule.description = task.rule.description ?? res.resultRule.description;
		}
		for (const m of res.messages) {
			messages.push({
				...m,
				enforcement: task.enforcement,
				tags: task.meta.tags,
			});
		}
	}

	for (const rule of customRules) {
		console.log('> ' + rule.$name);
		const customMsgs = checkCustomRule(rule, project, {console});
		for (const m of customMsgs) {
			messages.push({
				...m,
				enforcement: 'enforced',
				tags: [],
			});
		}
	}

	console.log('> Rules done!');

	// Legacy custom rules
	if (project.manifest && project.manifest.custom_rules) {
		console.warn('\x1b[33m%s\x1b[0m', 'Legacy (Javascript) custom rules are unsafe and may be removed in a future major version!');
		console.log('For details, see https://looker-open-source.github.io/look-at-me-sideways/customizing-lams.html');
		if (options.allowCustomRules === undefined) {
			console.warn([
				'> Your project specifies custom Javascript-based rules. Run LAMS with `--allow-custom-rules`',
				'if you want to allow potentially unsafe local execution of this remotely-defined Javascript code:',
			].concat(project.manifest.custom_rules).join('\n  '));
		} else {
			console.log('Checking legacy custom rules...');
			let requireFromString = require('require-from-string');
			let customRuleRequests = [];
			project.manifest.custom_rules.forEach(async (url, u) => {
				try {
					let request = get(url);
					customRuleRequests.push(request);
					let ruleSrc = await request;
					console.log('> #' + u);
					let rule = requireFromString(ruleSrc, {
						prependPaths: path.resolve(__dirname, './rules'),
					});
					let result = rule(project);
					messages = messages.concat(result.messages.map((msg) => ({
						rule: `LCR ${u}`,
						level: 'error',
						enforcement: 'enforced',
						...msg,
					})));
				} catch (e) {
					let msg = `URL #${u}: ${e && e.message || e}`;
					console.error('> ' + msg);
					messages.push({
						rule: 'LAMS2',
						level: 'error',
						message: `An error occurred while checking legacy custom rule in ${msg}`,
					});
				}
			});
			await Promise.all(customRuleRequests).catch(() => { });
			console.log('> Legacy custom rules done!');
		}
	}

	// Filter out any messages for rules/sub-rules explicitly disabled in manifest
	messages = messages.filter((m) => {
		const mr = manifestRules[m.rule];
		if (!mr) return true;
		if (mr.enabled === false) return false;
		if (Array.isArray(mr.enabled)) {
			return mr.enabled.map((v) => String(v).toLowerCase()).includes(mode);
		}
		return true;
	});

	return {messages, ruleStatuses};
}

/**
 * Diff current error findings against baseline error findings.
 *
 * @param {Array} currentMessages
 * @param {Array} baselineMessages
 * @return {{messages: Array, resolvedMessages: Array, gitComparison: {new: number, existing: number, resolved: number}}}
 */
function compareWithBaseline(currentMessages, baselineMessages) {
	const keyFor = (m) => `${m.rule || ''}::${m.location || ''}::${m.description || ''}`;
	const baselineCounts = new Map();
	for (const m of baselineMessages) {
		if (m.level === 'error' && !m.exempt) {
			const k = keyFor(m);
			baselineCounts.set(k, (baselineCounts.get(k) || 0) + 1);
		}
	}

	const remainingCounts = new Map(baselineCounts);
	let newCount = 0;
	let existingCount = 0;

	const annotated = currentMessages.map((m) => {
		if (m.level !== 'error' || m.exempt) {
			return m;
		}
		const k = keyFor(m);
		const rem = remainingCounts.get(k) || 0;
		if (rem > 0) {
			remainingCounts.set(k, rem - 1);
			existingCount += 1;
			return {...m, status: 'existing'};
		}
		newCount += 1;
		return {...m, status: 'new'};
	});

	const resolvedMessages = [];
	let resolvedCount = 0;
	for (const m of baselineMessages) {
		if (m.level !== 'error' || m.exempt) continue;
		const k = keyFor(m);
		const rem = remainingCounts.get(k) || 0;
		if (rem > 0) {
			remainingCounts.set(k, rem - 1);
			resolvedCount += 1;
			resolvedMessages.push({...m, level: 'info', status: 'resolved'});
		}
	}

	return {
		messages: annotated,
		resolvedMessages,
		gitComparison: {
			new: newCount,
			existing: existingCount,
			resolved: resolvedCount,
		},
	};
}

/**
 * LAMS main function
 *
 * @param {object}	options - options
 * @param {string=}	options.mode - Execution mode: 'lint' (default), 'analyze', or 'summary'
 * @param {string=}	options.output - Comma-separated string of output modes from among: lines (default for lint), agent (default for analyze/summary), markdown, markdown-developer, jenkins, legacy-cli, github-job-summary, add-exemptions
 * @param {string=}	options.source - An optional glob specifying which files to read
 * @param {string=}	options.ignore - An optional glob specifying patterns to ignore. Defaults to `node_modules/**`
 * @param {object}	options.cwd - Override the current working directory
 * @param {string=}	options.projectName - An optional name for the project, if not specified in the manifest, used to generate links back to the project in mardown output
 * @param {string=}	options.manifest - An override/alternative for the contents of the manifest file
 * @param {boolean} options.verbose Set to also output verbose level messages, for output modes that support it (lines, agent)
 * @param {string=}	options.transformations - An optional object specifying transformation overrides to provide to node-lookml-parser
 * @param {string=}	options.dateOutput - Set to "none" to skip printing the date in the issues.md
 * @param {string=}	options.gitRef - Optional git ref to parse instead of working tree
 * @param {string=}	options.baseline - Optional git ref to compare working tree findings against
 * @param {string=}	options.cacheDir - Optional parser cache directory (defaults to temp dir; pass cache:false to disable)
 * @param {boolean=} options.cache - Set false to disable parser disk caching
 * @param {string=}	options.resultsFile - Optional path for Tier 2 NDJSON results in agent output mode
 * @param {number=}	options.workers - Optional worker thread count for parallel rule evaluation
 * @param {*=}		options.allowCustomRules - Experimental option. DO NOT USE TO RUN UNTRUSTED CODE. Pass a value to allow running of externally defined JS for custom rules
 * @param {*=}		options.jenkins - Deprecated. Use `output=jenkins,markdown` insead. Indicates that LAMS is being run by Jenkins and to include the build URL from ENV variables in the markdown output
 * @param {object=} io - IO overrides, primarily for testing
 * @return Returns messages array or calls process.exit
 */

module.exports = async function(
	options = {},
	{
		console = defaultConsole,
		process = defaultProcess,
		fs,
		get,
	} = {},
) {
	let messages = [];
	try {
		fs = fs || require('fs');
		get = get || require('./lib/https-get.js');
		const parser = require('lookml-parser');

		const mode = options.mode || 'lint';
		const cwd = options.cwd || process.cwd();
		const ignore = options.ignore || 'node_modules/**';
		const tempDir = getProjectTempDir(cwd);
		const useCache = options.cache !== false;
		const cacheDir = useCache ? (options.cacheDir || path.join(tempDir, 'parser-cache')) : undefined;
		const resultsFile = options.resultsFile || path.join(tempDir, 'results.ndjson');
		const workers = options.workers !== undefined ? Number(options.workers) : 1;

		const needsStrings = options.strings !== undefined
			? Boolean(options.strings)
			: mayUseW1({fs, cwd, manifestOverrides: options.manifest, manifestDefaults: options.manifestDefaults, mode});

		const baseParseOpts = {
			source: options.source,
			conditionalCommentString: 'LAMS',
			fileOutput: 'by-name',
			strings: needsStrings,
			...(cacheDir ? {cacheDir} : {cache: false}),
			...(options.cacheMaxMb ? {cacheMaxMb: Number(options.cacheMaxMb)} : {}),
			transformations: {
				applyExtensionsRefinements: true,
				removeAbstract: true,
				...(options.transformations || {}),
			},
			cwd,
			globOptions: {
				ignore,
			},
		};

		console.log('Parsing project...');
		const [project, baselineProject] = await Promise.all([
			parser.parseFiles({
				...baseParseOpts,
				...(options.gitRef ? {gitRef: options.gitRef} : {}),
			}),
			options.baseline
				? parser.parseFiles({...baseParseOpts, gitRef: options.baseline})
				: Promise.resolve(null),
		]);

		if (project.error) { // Fatal error
			throw (project.error);
		}
		if (baselineProject && baselineProject.error) {
			throw (baselineProject.error);
		}
		console.log('> Parsing done!');

		const builtInRules = loadBuiltInRulesMeta(fs);
		const currentEval = await evaluateProject(project, options, {console, process, fs, get, builtInRules, mode, workers});
		messages = currentEval.messages;

		let gitComparison = null;
		let resolvedMessages = [];
		if (baselineProject) {
			const baselineEval = await evaluateProject(baselineProject, options, {console, process, fs, get, builtInRules, mode, workers});
			const diff = compareWithBaseline(messages, baselineEval.messages);
			messages = diff.messages;
			resolvedMessages = diff.resolvedMessages;
			gitComparison = diff.gitComparison;
		}

		// Output
		const outputters = require('./lib/outputters/index.js');
		let errors = messages.filter((msg) => {
			return msg.level === 'error' && !msg.exempt;
		});

		const defaultOutput = (mode === 'analyze' || mode === 'summary') ? 'agent' : 'lines';
		const outputModes =
			options.jenkins ? 'jenkins,markdown'
				: options.output ? options.output
					: defaultOutput;

		const summary = outputModes.split(',').includes('agent')
			? buildSummaryReport({
				project,
				messages,
				builtInRules,
				ruleStatuses: currentEval.ruleStatuses,
				mode,
				gitRef: options.gitRef || null,
				baseline: options.baseline || null,
				gitComparison,
			})
			: null;

		for (let output of outputModes.split(',')) {
			switch (output) {
			case '': break;
			case 'agent':
				await outputters.agent([...messages, ...resolvedMessages], {
					summary,
					resultsFile,
					verbose: options.verbose || false,
					console,
				});
				break;
			case 'github-job-summary':
				parser.transformations.addPositions(project);
				await outputters.githubJobSummary(messages, {
					verbose: options.verbose || false,
					project,
				});
				break;
			case 'add-exemptions': {
				await outputters.addExemptions(messages, {
					cwd, console,
					lamsRuleExemptionsPath: options.lamsRuleExemptionsPath,
				});
				break;
			}
			case 'markdown': {
				await outputters.markdown(messages, {
					dateOutput: options.dateOutput,
					console,
				});
				break;
			}
			case 'markdown-developer':
				await outputters.markdownDeveloper(messages, {console});
				break;
			case 'lines': {
				await outputters.lines(messages, {
					verbose: options.verbose || false,
					console,
				});
				break;
			}
			case 'legacy-cli':
				await outputters.legacyCli(messages);
				break;
			default:
				console.warn(`Unrecognized output mode: ${output}`);
			}
		}

		if (errors.length && (mode === 'lint' || options.failOnError)) {
			process.exit(1);
		}

		return messages;
	} catch (e) {
		console.error(e);
		process.exit(1);
	}

	return;
};
