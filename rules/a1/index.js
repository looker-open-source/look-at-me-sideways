/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const path = require('path');
const {msg} = require('../../lib/message/message.js');

/**
 * Convert a LookML `include` pattern into a RegExp matching `$file_path` values.
 *
 * @param {string} pattern
 * @param {string} fromFilePath
 * @return {RegExp}
 */
function includePatternToRegex(pattern, fromFilePath) {
	const dir = path.posix.dirname(fromFilePath || '');
	let resolved = pattern.startsWith('/')
		? pattern.slice(1)
		: path.posix.normalize(dir === '.' ? pattern : path.posix.join(dir, pattern));
	// Escape regex chars except * and ?
	let regexStr = resolved
		.replace(/[.+^${}()|[\]\\]/g, '\\$&')
		.replace(/\*\*/g, '::GLOBSTAR::')
		.replace(/\*/g, '[^/]*')
		.replace(/::GLOBSTAR::/g, '.*')
		.replace(/\?/g, '[^/]');
	// LookML includes without extension match .lkml / .lookml
	if (!/\.(lkml|lookml)$/i.test(resolved) && !regexStr.endsWith('.*')) {
		regexStr += '(?:\\.(?:view|model|explore|dashboard))?\\.(?:lkml|lookml)';
	}
	return new RegExp(`^${regexStr}$`);
}

/**
 * Resolve all file paths transitively included by a model file.
 *
 * @param {object} modelFile
 * @param {Array<object>} allFiles
 * @return {Set<string>}
 */
function getIncludedFilesForModel(modelFile, allFiles) {
	const included = new Set();
	if (!modelFile || !modelFile.$file_path) return included;
	const queue = [modelFile];
	included.add(modelFile.$file_path);

	while (queue.length) {
		const curr = queue.shift();
		const includes = Array.isArray(curr.include) ? curr.include : (curr.include ? [curr.include] : []);
		for (const pattern of includes) {
			if (typeof pattern !== 'string') continue;
			const re = includePatternToRegex(pattern, curr.$file_path);
			for (const f of allFiles) {
				if (f && f.$file_path && !included.has(f.$file_path) && re.test(f.$file_path)) {
					included.add(f.$file_path);
					queue.push(f);
				}
			}
		}
	}
	return included;
}

/**
 * Compute project inventory and file/view model-inclusion counts.
 *
 * @param {object} project - Parsed LookML project
 * @return {object} Inventory counts
 */
function computeProjectInventory(project) {
	const allFiles = Object.values(project?.file || {}).filter(Boolean);
	const files = allFiles.length;
	const modelsObj = project?.model || {};
	const modelNames = Object.keys(modelsObj);
	const models = modelNames.length;

	// Track file inclusions per model
	const fileModelCounts = new Map();
	for (const f of allFiles) {
		if (f.$file_path) fileModelCounts.set(f.$file_path, 0);
	}
	const filesPerModel = [];
	for (const f of allFiles) {
		if (f.$file_type === 'model' || /\.model\.(lkml|lookml)$/i.test(f.$file_path || '')) {
			const inc = getIncludedFilesForModel(f, allFiles);
			filesPerModel.push({model: f.$file_name || f.$file_path, count: inc.size});
			for (const fp of inc) {
				fileModelCounts.set(fp, (fileModelCounts.get(fp) || 0) + 1);
			}
		}
	}
	const fileInclusion = {in0Models: 0, in1Model: 0, in2PlusModels: 0};
	for (const c of fileModelCounts.values()) {
		if (c === 0) fileInclusion.in0Models += 1;
		else if (c === 1) fileInclusion.in1Model += 1;
		else fileInclusion.in2PlusModels += 1;
	}
	filesPerModel.sort((a, b) => b.count - a.count);
	if (filesPerModel.length > 1) {
		fileInclusion.topModel = filesPerModel[0];
		fileInclusion.bottomModel = filesPerModel[filesPerModel.length - 1];
	}

	// Track view declarations in files vs model inclusions
	const declaredViews = new Set();
	let fileExplores = 0;
	let fileDashboards = 0;
	const fileFields = {dimension: 0, dimension_group: 0, measure: 0, filter: 0, parameter: 0};
	for (const f of allFiles) {
		for (const vName of Object.keys(f.view || {})) {
			declaredViews.add(vName);
		}
		fileExplores += Object.keys(f.explore || {}).length;
		fileDashboards += Object.keys(f.dashboard || {}).length;
		for (const view of Object.values(f.view || {})) {
			if (!view) continue;
			for (const ft of Object.keys(fileFields)) {
				fileFields[ft] += Object.keys(view[ft] || {}).length;
			}
		}
	}

	const viewModelCounts = new Map();
	for (const vName of declaredViews) {
		viewModelCounts.set(vName, 0);
	}
	const viewsPerModel = [];
	let explores = 0;
	let views = 0;
	let derivedTables = 0;
	let pdts = 0;
	let dashboards = 0;
	const fields = {dimension: 0, dimension_group: 0, measure: 0, filter: 0, parameter: 0};

	for (const [mName, model] of Object.entries(modelsObj)) {
		if (!model) continue;
		explores += Object.keys(model.explore || {}).length;
		dashboards += Object.keys(model.dashboard || {}).length;
		const modelViewNames = Object.keys(model.view || {});
		viewsPerModel.push({model: mName, count: modelViewNames.length});
		for (const vName of modelViewNames) {
			viewModelCounts.set(vName, (viewModelCounts.get(vName) || 0) + 1);
		}
		for (const view of Object.values(model.view || {})) {
			if (!view) continue;
			views += 1;
			if (view.derived_table) {
				derivedTables += 1;
				const dt = view.derived_table;
				if (dt.datagroup_trigger || dt.sql_trigger_value || dt.persist_for || dt.interval_trigger) {
					pdts += 1;
				}
			}
			for (const ft of Object.keys(fields)) {
				fields[ft] += Object.keys(view[ft] || {}).length;
			}
		}
	}

	const viewInclusion = {declaredInFiles: declaredViews.size, in0Models: 0, in1Model: 0, in2PlusModels: 0};
	for (const c of viewModelCounts.values()) {
		if (c === 0) viewInclusion.in0Models += 1;
		else if (c === 1) viewInclusion.in1Model += 1;
		else viewInclusion.in2PlusModels += 1;
	}
	viewsPerModel.sort((a, b) => b.count - a.count);
	if (viewsPerModel.length > 1) {
		viewInclusion.topModel = viewsPerModel[0];
		viewInclusion.bottomModel = viewsPerModel[viewsPerModel.length - 1];
	}

	const totalFields = Object.values(fields).reduce((a, b) => a + b, 0);
	const totalFileFields = Object.values(fileFields).reduce((a, b) => a + b, 0);
	return {
		files,
		models,
		explores,
		views,
		derivedTables,
		pdts,
		dashboards,
		totalFields,
		fields,
		fileExplores,
		fileDashboards,
		totalFileFields,
		fileFields,
		fileInclusion,
		viewInclusion,
	};
}

module.exports = function(project) {
	const inventory = computeProjectInventory(project);
	const messages = [
		msg({
			rule: 'A1',
			level: 'info',
			description: `Project inventory: ${inventory.files} files (0 models: ${inventory.fileInclusion.in0Models}, 1: ${inventory.fileInclusion.in1Model}, 2+: ${inventory.fileInclusion.in2PlusModels}), ${inventory.models} models, ${inventory.viewInclusion.declaredInFiles} views in files (${inventory.views} in models)`,
			data: inventory,
		}),
	];
	return {
		messages,
		inventory,
		rule: {
			$name: 'A1',
			description: 'Project inventory & inclusion summary',
		},
	};
};

module.exports.computeProjectInventory = computeProjectInventory;
