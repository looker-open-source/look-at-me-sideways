/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project, ruleConfig = {}) {
	const defaultOptions = ruleConfig.defaultOptions || {
		max: ruleConfig.mode === 'analyze' ? 4 : 8,
	};
	const rule = {
		$name: 'S5',
		match: '$.model.*',
		defaultOptions,
		description: 'Limit the number of independent materialization triggers in each model.',
		expr_rule: `
			($let max (?? ($get? options "max") 8))
			($let modelName ($get? path 1))
			($let triggerDatagroups ($get? ($filter ($object-values ($get? match "datagroup")) (-> (dg)
				($boolean ($any ($get? dg "sql_trigger") ($get? dg "interval_trigger")))
			)) "length"))
			($let independentPdts ($get? ($filter ($object-values ($get? match "view")) (-> (v)
				($boolean ($any ($get? v "derived_table" "sql_trigger_value") ($get? v "derived_table" "interval_trigger")))
			)) "length"))
			($let allAggTables ($flatten ($map ($object-values ($get? match "explore")) (-> (e)
				($object-values ($get? e "aggregate_table"))
			))))
			($let independentAggs ($get? ($filter allAggTables (-> (agg)
				($boolean ($any ($get? agg "materialization" "sql_trigger_value") ($get? agg "materialization" "interval_trigger")))
			)) "length"))
			($let count (+ triggerDatagroups independentPdts independentAggs))
			($if (> count max)
				($concat "Model \\"" modelName "\\" has " count " independent materialization triggers (" triggerDatagroups " trigger datagroups, " independentPdts " independently triggered PDTs, " independentAggs " independently triggered aggregate tables), exceeding the recommended maximum of " max ".")
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
