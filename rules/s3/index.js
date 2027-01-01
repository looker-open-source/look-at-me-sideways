/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project, ruleConfig = {}) {
	const defaultOptions = ruleConfig.defaultOptions || {
		max: ruleConfig.mode === 'analyze' ? 100 : 400,
	};
	const rule = {
		$name: 'S3',
		match: '$.model.*',
		defaultOptions,
		description: 'Limit the number of views included in each model.',
		expr_rule: `
			($let max (?? ($get? options "max") 400))
			($let modelName ($get? path 1))
			($let count ($get? ($object-keys ($get? match "view")) "length"))
			($if (> count max)
				($concat "Model \\"" modelName "\\" has " count " views, exceeding the recommended maximum of " max ".")
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
