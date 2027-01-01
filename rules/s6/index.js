/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project, ruleConfig = {}) {
	const defaultOptions = ruleConfig.defaultOptions || {
		max: ruleConfig.mode === 'analyze' ? 25 : 100,
	};
	const rule = {
		$name: 'S6',
		match: '$.model.*',
		defaultOptions,
		description: 'Limit the number of triggered materializations (PDTs and aggregate tables) in each model.',
		expr_rule: `
			($let max (?? ($get? options "max") 100))
			($let modelName ($get? path 1))
			($let triggeredPdts ($get? ($filter ($object-values ($get? match "view")) (-> (v)
				($boolean ($any
					($get? v "derived_table" "datagroup_trigger")
					($get? v "derived_table" "sql_trigger_value")
					($get? v "derived_table" "interval_trigger")
				))
			)) "length"))
			($let allAggTables ($flatten ($map ($object-values ($get? match "explore")) (-> (e)
				($object-values ($get? e "aggregate_table"))
			))))
			($let triggeredAggs ($get? ($filter allAggTables (-> (agg)
				($boolean ($any
					($get? agg "materialization" "datagroup_trigger")
					($get? agg "materialization" "sql_trigger_value")
					($get? agg "materialization" "interval_trigger")
				))
			)) "length"))
			($let count (+ triggeredPdts triggeredAggs))
			($if (> count max)
				($concat "Model \\"" modelName "\\" has " count " triggered materializations (" triggeredPdts " PDTs, " triggeredAggs " aggregate tables), exceeding the recommended maximum of " max ".")
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
