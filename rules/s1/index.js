/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project, ruleConfig = {}) {
	const defaultOptions = ruleConfig.defaultOptions || {
		max: ruleConfig.mode === 'analyze' ? 25 : 100,
	};
	const rule = {
		$name: 'S1',
		match: '$.model',
		defaultOptions,
		description: 'Limit the number of models in a LookML project.',
		expr_rule: `
			($let max (?? ($get? options "max") 100))
			($let count ($get? ($object-keys match) "length"))
			($if (> count max)
				($concat "Project has " count " models, exceeding the recommended maximum of " max ".")
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
