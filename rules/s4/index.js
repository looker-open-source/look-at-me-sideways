/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project, ruleConfig = {}) {
	const defaultOptions = ruleConfig.defaultOptions || {
		max: ruleConfig.mode === 'analyze' ? 100 : 400,
	};
	const rule = {
		$name: 'S4',
		match: '$.model.*.view.*',
		defaultOptions,
		description: 'Limit the number of fields in each view (including hidden fields).',
		expr_rule: `
			($let max (?? ($get? options "max") 400))
			($let viewName ($get? path 3))
			($let count (+
				($get? ($object-keys ($get? match "dimension")) "length")
				($get? ($object-keys ($get? match "dimension_group")) "length")
				($get? ($object-keys ($get? match "measure")) "length")
				($get? ($object-keys ($get? match "filter")) "length")
				($get? ($object-keys ($get? match "parameter")) "length")
			))
			($if (> count max)
				($concat "View \\"" viewName "\\" has " count " fields, exceeding the recommended maximum of " max ".")
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
