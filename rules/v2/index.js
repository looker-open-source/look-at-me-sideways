/* Copyright (c) 2027 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

const SQL_TABLE_NAME_REF_REGEX = /\$\{\s*([a-zA-Z0-9_]+)\.SQL_TABLE_NAME\s*\}/g;

function addSqlTableNameRefs(set, sql) {
	if (typeof sql !== 'string') return;
	let m;
	SQL_TABLE_NAME_REF_REGEX.lastIndex = 0;
	while ((m = SQL_TABLE_NAME_REF_REGEX.exec(sql)) !== null) {
		if (m[1] !== 'TABLE' && m[1] !== 'EXTENDED') {
			set.add(m[1]);
		}
	}
}

function collectReferencedViewsByModel(project) {
	const byModel = {};
	for (const [modelName, model] of Object.entries(project?.model || {})) {
		if (!model || typeof model !== 'object') continue;
		const refs = new Set();

		// 1. Explores, joins, and aggregate tables
		for (const [expName, explore] of Object.entries(model.explore || {})) {
			if (!explore || typeof explore !== 'object') continue;
			refs.add(explore.from || explore.view_name || expName);
			addSqlTableNameRefs(refs, explore.sql_always_where);
			addSqlTableNameRefs(refs, explore.sql_always_having);

			for (const [joinName, join] of Object.entries(explore.join || {})) {
				if (!join || typeof join !== 'object') continue;
				refs.add(join.from || joinName);
				addSqlTableNameRefs(refs, join.sql_table_name);
				addSqlTableNameRefs(refs, join.sql);
				addSqlTableNameRefs(refs, join.sql_on);
				addSqlTableNameRefs(refs, join.sql_where);
			}

			for (const agg of Object.values(explore.aggregate_table || {})) {
				if (!agg || typeof agg !== 'object') continue;
				addSqlTableNameRefs(refs, agg.materialization && agg.materialization.sql_trigger_value);
			}
		}

		// 2. Datagroup triggers
		for (const dg of Object.values(model.datagroup || {})) {
			if (!dg || typeof dg !== 'object') continue;
			addSqlTableNameRefs(refs, dg.sql_trigger);
		}

		// 3. View extends and ${view.SQL_TABLE_NAME} references in derived_table, sql_table_name, and fields
		for (const view of Object.values(model.view || {})) {
			if (!view || typeof view !== 'object') continue;
			const exts = Array.isArray(view.extends) ? view.extends : (view.extends ? [view.extends] : []);
			for (const ext of exts) {
				if (typeof ext === 'string') refs.add(ext);
			}
			addSqlTableNameRefs(refs, view.sql_table_name);
			const dt = view.derived_table;
			if (dt && typeof dt === 'object') {
				addSqlTableNameRefs(refs, dt.sql);
				addSqlTableNameRefs(refs, dt.sql_create);
				addSqlTableNameRefs(refs, dt.sql_trigger_value);
				const steps = dt.create_process && dt.create_process.sql_step;
				const stepList = Array.isArray(steps) ? steps : (steps ? [steps] : []);
				for (const step of stepList) {
					addSqlTableNameRefs(refs, typeof step === 'string' ? step : (step && step.sql));
				}
			}
			for (const ft of ['dimension', 'dimension_group', 'measure', 'filter', 'parameter']) {
				for (const field of Object.values(view[ft] || {})) {
					if (!field || typeof field !== 'object') continue;
					addSqlTableNameRefs(refs, field.sql);
					addSqlTableNameRefs(refs, field.sql_start);
					addSqlTableNameRefs(refs, field.sql_end);
				}
			}
		}

		byModel[modelName] = Object.fromEntries([...refs].map((v) => [v, true]));
	}
	return byModel;
}

module.exports = function(project) {
	const rule = {
		$name: 'V2',
		match: '$.model.*.view.*',
		description: 'Views included in a model should be referenced by an explore, join, extends, or ${view.SQL_TABLE_NAME} reference in that model.',
		before_all: {
			referenced_views: {
				initFn: collectReferencedViewsByModel,
			},
		},
		expr_rule: `
			($let modelName ($get? path 1))
			($let viewName ($get? path 3))
			($if ($get-in before_all "referenced_views" modelName viewName)
				true
				($concat "View \\"" viewName "\\" is included in model \\"" modelName "\\" but is not referenced by any explore, join, extends, or SQL_TABLE_NAME expression in that model.")
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
