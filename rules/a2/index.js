/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const {msg} = require('../../lib/message/message.js');

function isPersistedDt(dt) {
	return Boolean(dt && (dt.datagroup_trigger || dt.sql_trigger_value || dt.persist_for || dt.interval_trigger));
}

/**
 * Count distinct PDTs/aggregate tables in files vs instantiated (x models) across models.
 *
 * @param {object} project
 * @return {object}
 */
function computeMaterializationFootprint(project) {
	const pdtViewsInFiles = new Set();
	for (const file of Object.values(project?.file || {})) {
		if (!file) continue;
		for (const [vName, view] of Object.entries(file.view || {})) {
			if (view && isPersistedDt(view.derived_table)) {
				pdtViewsInFiles.add(vName);
			}
		}
	}

	let pdtInstances = 0;
	let aggregateTableInstances = 0;
	for (const model of Object.values(project?.model || {})) {
		if (!model) continue;
		for (const view of Object.values(model.view || {})) {
			if (view && isPersistedDt(view.derived_table)) {
				pdtInstances += 1;
			}
		}
		for (const explore of Object.values(model.explore || {})) {
			if (!explore) continue;
			for (const agg of Object.values(explore.aggregate_table || {})) {
				if (agg && agg.materialization) {
					aggregateTableInstances += 1;
				}
			}
		}
	}

	return {
		pdtsInFiles: pdtViewsInFiles.size,
		pdtInstances,
		aggregateTableInstances,
		totalRebuiltTables: pdtInstances + aggregateTableInstances,
	};
}

module.exports = function(project) {
	const footprint = computeMaterializationFootprint(project);
	const messages = [
		msg({
			rule: 'A2',
			level: 'info',
			description: `Materialization footprint: ${footprint.pdtInstances} PDT instances across models (${footprint.pdtsInFiles} distinct in files), ${footprint.aggregateTableInstances} aggregate table instances (${footprint.totalRebuiltTables} total rebuilt tables)`,
			data: footprint,
		}),
	];
	return {
		messages,
		footprint,
		rule: {
			$name: 'A2',
			description: 'PDT & aggregate table instantiation summary',
		},
	};
};

module.exports.computeMaterializationFootprint = computeMaterializationFootprint;
