#! /usr/bin/env node
/* Copyright (c) 2018 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */
const defaultConsole = console;
const defaultProcess = process;
const path = require('path');
const deepGet = require('./lib/deep-get.js');
const {getProjectTempDir, getRunResultsFile, buildSummaryReport} = require('./lib/outputters/agent.js');

/**
 * Determine whether a built-in rule should run for the given mode (`lint` or `analyze`).
 *
 * @param {object} ruleMeta - Built-in rule metadata
 * @param {object=} manifestRule - Rule declaration from manifest (if any)
 * @param {string} mode - 'lint' | 'analyze'
 * @return {boolean}
 */
function shouldRunBuiltInRule(ruleMeta, manifestRule, mode) {
	if (manifestRule) {
		const enabled = manifestRule.enabled;
		if (enabled === false) {
			return false;
		}
		if (Array.isArray(enabled)) {
			const allowed = enabled.map((v) => String(v).toLowerCase());
			return allowed.includes(mode);
		}
		return true;
	}

	if (mode === 'analyze') {
		return ruleMeta.defaultAnalyze !== false;
	}

	return Boolean(ruleMeta.defaultEnabled);
}

/**
 * Fast pre-check to see if W1 might be enabled so we can skip $strings construction when unused.
 *
 * @param {object} params
 * @return {boolean}
 */
function mayUseW1({fs, cwd, manifestOverrides, manifestDefaults}) {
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
				defaultOptions: meta.defaultOptions || null,
				analyzeOptions: meta.analyzeOptions || null,
				subRules: Array.isArray(meta.subRules) ? meta.subRules : [],
				subRuleShortSummaries: meta.subRuleShortSummaries || null,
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
async function evaluateProject(project, options, {console, process, fs, get, builtInRules, mode, progressLog}) {
	const logProgress = progressLog || ((...args) => console.log(...args));
	const cwd = options.cwd || process.cwd();
	const checkCustomRule = require('./lib/custom-rule/custom-rule.js');
	let messages = [];

	/* Loading project manifest settings */ {
		logProgress('Getting manifest and rule info...');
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

	logProgress('> Manifest and exemptions done');
	logProgress('Checking rules... ');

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
		const msgText = `No project manifest available in which to find rule declarations/settings. For \`lams lint\`, built-in rules must be opted-in to. See ${allRulesDocUrl}`;
		logProgress(` > ${msgText}`);
		messages.push({rule: 'LAMS5', level: 'info', location: 'project', description: msgText});
	} else if (!project.manifest.rule) {
		const msgText = `No rules specified in manifest. For \`lams lint\`, built-in rules must be opted-in to. See ${allRulesDocUrl}`;
		logProgress(` > ${msgText}`);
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
		const run = shouldRunBuiltInRule(rMeta, manifestRule, mode);
		ruleStatuses[rMeta.name] = run ? 'evaluated' : 'skipped';
		if (run) {
			const ruleObj = manifestRule || {$name: rMeta.name, _defaultOnly: true};
			if (manifestRule && (manifestRule.match || manifestRule.expr_rule || manifestRule.before_all || manifestRule.description)) {
				messages.push({
					rule: 'LAMS3',
					level: 'info',
					description: `Rule ${rMeta.name} is a built-in rule. Some rule declaration properties (e.g. match, expr_rule, before_all) have been ignored.`,
				});
			}
			builtInTasks.push({rule: ruleObj, meta: rMeta});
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
	for (const task of builtInTasks) {
		logProgress('> ' + task.rule.$name);
		try {
			const ruleModule = require(path.join(rulesDir, task.rule.$name.toLowerCase(), 'index.js'));
			const modeDefaultOptions = mode === 'analyze'
				? (task.meta.analyzeOptions || task.meta.defaultOptions)
				: task.meta.defaultOptions;
			const res = ruleModule(project, {...task.rule, mode, defaultOptions: modeDefaultOptions});
			if (res.rule) {
				task.rule.match = task.rule.match ?? res.rule.match;
				task.rule.description = task.rule.description ?? res.rule.description;
			}
			for (const m of res.messages || []) {
				messages.push({...m});
			}
		} catch (e) {
			messages.push({
				rule: 'LAMS1',
				level: 'error',
				description: `LAMS error evaluating rule ${task.rule.$name.toUpperCase()}: ${e.message || e}`,
			});
		}
	}

	for (const rule of customRules) {
		logProgress('> ' + rule.$name);
		const customMsgs = checkCustomRule(rule, project, {console});
		for (const m of customMsgs) {
			messages.push({...m});
		}
	}

	logProgress('> Rules done!');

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
 * Parse `--git-ref` and `--baseline` into a structured ref plan:
 * - If `baseline` is set, every ref in `targets` (default `[WORKING_TREE]`) is diffed against `baseline`.
 * - Otherwise, consecutive pairs along `targets` are diffed pairwise.
 *
 * @param {object} params
 * @return {object}
 */
function resolveRefPlan({gitRef, baseline}) {
	const toSpec = (raw) => {
		const trimmed = String(raw || '').trim();
		if (!trimmed || /^working[_-]?tree$/i.test(trimmed)) {
			return {label: 'WORKING_TREE', gitRef: null};
		}
		return {label: trimmed, gitRef: trimmed};
	};

	const targets = gitRef
		? (Array.isArray(gitRef)
			? gitRef.flatMap((v) => String(v).split(','))
			: String(gitRef).split(',')).map(toSpec)
		: [{label: 'WORKING_TREE', gitRef: null}];

	const baselineSpec = baseline ? toSpec(baseline) : null;
	return {baselineSpec, targets};
}

/**
 * Attach resolved source `file` and 1-indexed `line` to messages using `project.positions`.
 *
 * @param {Array} messages
 * @param {object} project
 * @return {Array}
 */
function attachPositionsToMessages(messages, project) {
	if (!project || !project.positions) return messages;
	return messages.map((m) => {
		if (!m || (m.file && m.line !== undefined) || !Array.isArray(m.path) || m.path.length < 2) {
			return m;
		}
		const pos = deepGet(project.positions, [...m.path, '$p']);
		const root = m.path[0];
		let file = m.file;
		let line = m.line;
		if (root === 'file') {
			file = file || project.file?.[m.path[1]]?.$file_path || m.path[1];
			if (Array.isArray(pos) && pos[0] !== undefined) {
				line = pos[0] + 1;
			}
		} else if (root === 'model') {
			const model = project.model?.[m.path[1]];
			if (Array.isArray(pos)) {
				file = file || model?.$file_path?.[pos[0]];
				if (pos[1] !== undefined) {
					line = pos[1] + 1;
				}
			}
		}
		return {
			...m,
			...(file ? {file} : {}),
			...(line !== undefined ? {line} : {}),
		};
	});
}

/**
 * Diff error findings between two consecutive refs by unique `(rule, path, level)` tuple presence.
 *
 * @param {Array} prevMessages
 * @param {Array} currMessages
 * @param {string} fromLabel
 * @param {string} toLabel
 * @return {object}
 */
function compareRefPair(prevMessages, currMessages, fromLabel, toLabel) {
	const pathKey = (m) => Array.isArray(m.path) ? JSON.stringify(m.path) : (m.location || '');
	const tupleKey = (m) => `${m.rule || ''}\0${pathKey(m)}\0${m.level || ''}`;
	const prevErrorTuples = new Map();
	for (const m of prevMessages) {
		if (m.level === 'error' && !m.exempt) {
			const k = tupleKey(m);
			if (!prevErrorTuples.has(k)) {
				prevErrorTuples.set(k, m);
			}
		}
	}

	const currErrorTuples = new Map();
	for (const m of currMessages) {
		if (m.level === 'error' && !m.exempt) {
			const k = tupleKey(m);
			if (!currErrorTuples.has(k)) {
				currErrorTuples.set(k, m);
			}
		}
	}

	const byRule = {};
	const ensureRule = (r) => {
		if (!byRule[r]) byRule[r] = {added: 0, removed: 0, existing: 0};
		return byRule[r];
	};

	let added = 0;
	let existing = 0;
	for (const [k, m] of currErrorTuples.entries()) {
		const rd = ensureRule(m.rule || 'UNKNOWN');
		if (prevErrorTuples.has(k)) {
			existing += 1;
			rd.existing += 1;
		} else {
			added += 1;
			rd.added += 1;
		}
	}

	let removed = 0;
	for (const [k, m] of prevErrorTuples.entries()) {
		if (!currErrorTuples.has(k)) {
			removed += 1;
			const rd = ensureRule(m.rule || 'UNKNOWN');
			rd.removed += 1;
		}
	}

	const annotatedCurr = currMessages.map((m) => {
		const base = {...m, ref: toLabel};
		if (m.level !== 'error' || m.exempt) return base;
		return {
			...base,
			status: prevErrorTuples.has(tupleKey(m)) ? 'existing' : 'new',
		};
	});

	return {
		annotatedCurr,
		diff: {
			from: fromLabel,
			to: toLabel,
			added,
			removed,
			existing,
			byRule,
		},
	};
}

/**
 * LAMS main function
 *
 * @param {object}	options - options
 * @param {string=}	options.mode - Execution mode: 'lint' (default) or 'analyze'
 * @param {string=}	options.output - Comma-separated string of output modes from among: lines (default for lint), agent (default for analyze), markdown, markdown-developer, jenkins, legacy-cli, github-job-summary, add-exemptions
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
		const explicitResultsFile = Boolean(options.resultsFile);
		const resultsFile = options.resultsFile || getRunResultsFile(cwd);
		const maxResultsFiles = options.maxResultsFiles !== undefined ? Number(options.maxResultsFiles) : undefined;

		const defaultOutput = mode === 'analyze' ? 'agent' : 'lines';
		const outputModes =
			options.jenkins ? 'jenkins,markdown'
				: options.output ? options.output
					: defaultOutput;
		const outputList = outputModes.split(',');
		const wantsPositions = outputList.includes('agent') || outputList.includes('ndjson') || outputList.includes('json') || outputList.includes('github-job-summary');
		const needsStrings = options.strings !== undefined
			? Boolean(options.strings)
			: mayUseW1({fs, cwd, manifestOverrides: options.manifest, manifestDefaults: options.manifestDefaults});

		const baseParseOpts = {
			input: options.source,
			conditionalCommentString: 'LAMS',
			fileOutput: 'by-name',
			modelAssembly: true,
			extensions: true,
			strings: needsStrings,
			positions: wantsPositions,
			...(cacheDir ? {cacheDir} : {cache: false}),
			...(options.cacheMaxMb ? {cacheMaxMb: Number(options.cacheMaxMb)} : {}),
			...(options.transformations ? {transformations: options.transformations} : {}),
			cwd,
			globOptions: {
				ignore,
			},
		};

		const useStderrProgress = outputList.includes('agent');
		const progressLog = (...args) => {
			if (useStderrProgress) {
				if (process.stderr && typeof process.stderr.write === 'function') {
					process.stderr.write(args.join(' ') + '\n');
				}
			} else {
				console.log(...args);
			}
		};

		const {baselineSpec, targets} = resolveRefPlan({gitRef: options.gitRef, baseline: options.baseline});
		const allSpecs = baselineSpec ? [baselineSpec, ...targets] : targets;
		const hasDiff = Boolean(baselineSpec) || targets.length > 1;
		const showRefLabels = hasDiff || Boolean(options.gitRef);

		progressLog('Parsing project...');
		const parsedProjects = await Promise.all(
			allSpecs.map((spec) => parser.parseFiles({
				...baseParseOpts,
				...(spec.gitRef ? {gitRef: spec.gitRef} : {}),
			})),
		);

		for (const p of parsedProjects) {
			if (p.error) { // Fatal error
				throw (p.error);
			}
		}
		progressLog('> Parsing done!');

		const builtInRules = loadBuiltInRulesMeta(fs);
		const evalResults = [];
		for (let i = 0; i < parsedProjects.length; i++) {
			const res = await evaluateProject(parsedProjects[i], options, {console, process, fs, get, builtInRules, mode, progressLog});
			const enrichedMessages = wantsPositions
				? attachPositionsToMessages(res.messages, parsedProjects[i])
				: res.messages;
			evalResults.push({
				spec: allSpecs[i],
				project: parsedProjects[i],
				ruleStatuses: res.ruleStatuses,
				messages: enrichedMessages,
			});
		}

		const latestEval = evalResults[evalResults.length - 1];
		const project = latestEval.project;
		let refDiffs = null;
		let ndjsonMessages;

		if (baselineSpec) {
			const baseEval = evalResults[0];
			refDiffs = [];
			ndjsonMessages = baseEval.messages.map((m) => ({...m, ref: baseEval.spec.label}));
			let latestAnnotated = ndjsonMessages;
			for (let i = 1; i < evalResults.length; i++) {
				const targetEval = evalResults[i];
				const comparison = compareRefPair(baseEval.messages, targetEval.messages, baseEval.spec.label, targetEval.spec.label);
				refDiffs.push(comparison.diff);
				ndjsonMessages.push(...comparison.annotatedCurr);
				latestAnnotated = comparison.annotatedCurr;
			}
			messages = latestAnnotated;
		} else if (targets.length > 1) {
			refDiffs = [];
			ndjsonMessages = evalResults[0].messages.map((m) => ({...m, ref: evalResults[0].spec.label}));
			let prevMessages = evalResults[0].messages;
			let latestAnnotated = ndjsonMessages;
			for (let i = 1; i < evalResults.length; i++) {
				const curr = evalResults[i];
				const comparison = compareRefPair(prevMessages, curr.messages, evalResults[i - 1].spec.label, curr.spec.label);
				refDiffs.push(comparison.diff);
				ndjsonMessages.push(...comparison.annotatedCurr);
				latestAnnotated = comparison.annotatedCurr;
				prevMessages = curr.messages;
			}
			messages = latestAnnotated;
		} else {
			messages = showRefLabels
				? latestEval.messages.map((m) => ({...m, ref: latestEval.spec.label}))
				: latestEval.messages;
			ndjsonMessages = messages;
		}

		// Apply pass_existing (global --pass-existing or per-rule pass_existing: yes in manifest)
		// to CI outputters & exit code gating when status === 'existing'.
		const manifestRulesForGate = project.manifest && project.manifest.rule || {};
		const shouldPassExisting = (m) => {
			if (m.level !== 'error' || m.exempt || m.status !== 'existing') {
				return false;
			}
			return Boolean(options.passExisting) || Boolean(manifestRulesForGate[m.rule]?.pass_existing);
		};
		let passedExistingCount = 0;
		const ciMessages = messages.map((m) => {
			if (shouldPassExisting(m)) {
				passedExistingCount += 1;
				return {...m, level: 'info', passedExisting: true};
			}
			return m;
		});
		if (passedExistingCount > 0) {
			ciMessages.push({
				rule: 'LAMS',
				level: 'info',
				description: `Passed ${passedExistingCount} pre-existing error(s) via pass_existing.`,
			});
		}

		// Output
		const outputters = require('./lib/outputters/index.js');
		let errors = ciMessages.filter((msg) => {
			return msg.level === 'error' && !msg.exempt;
		});

		const summary = outputModes.split(',').includes('agent')
			? buildSummaryReport({
				messages,
				builtInRules,
				ruleStatuses: latestEval.ruleStatuses,
				mode,
				refs: showRefLabels ? targets.map((s) => s.label) : null,
				baseline: baselineSpec ? baselineSpec.label : null,
				refDiffs,
				focus: options.focus || null,
			})
			: null;

		for (let output of outputModes.split(',')) {
			switch (output) {
			case '': break;
			case 'agent':
				await outputters.agent(ndjsonMessages, {
					summary,
					resultsFile,
					autoPrune: !explicitResultsFile,
					maxResultsFiles,
					verbose: options.verbose || false,
					console,
				});
				break;
			case 'github-job-summary':
				await outputters.githubJobSummary(ciMessages, {
					verbose: options.verbose || false,
					project,
				});
				break;
			case 'add-exemptions': {
				await outputters.addExemptions(ciMessages, {
					cwd, console,
					lamsRuleExemptionsPath: options.lamsRuleExemptionsPath,
				});
				break;
			}
			case 'markdown': {
				await outputters.markdown(ciMessages, {
					dateOutput: options.dateOutput,
					console,
				});
				break;
			}
			case 'markdown-developer':
				await outputters.markdownDeveloper(ciMessages, {console});
				break;
			case 'lines': {
				await outputters.lines(ciMessages, {
					verbose: options.verbose || false,
					console,
				});
				break;
			}
			case 'eval-lines':
				await outputters.evalLines(ciMessages, {
					verbose: options.verbose || false,
					console,
				});
				break;
			case 'json':
				await outputters.json(ciMessages, {
					verbose: options.verbose || false,
					console,
				});
				break;
			case 'ndjson':
				await outputters.ndjson(ciMessages, {
					verbose: options.verbose || false,
					console,
				});
				break;
			case 'legacy-cli':
				await outputters.legacyCli(ciMessages);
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
