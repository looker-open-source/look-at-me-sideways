/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project) {
	const rule = {
		$name: 'V1',
		match: '$.file.*.view.*',
		description: 'Non-abstract views declared in files should be included in at least one model.',
		before_all: {
			model_views: {
				expr_init: `(# )`,
				match: '$.model.*.view.*',
				expr_reduce: `
					($let viewName ($get? path 3))
					($set-prop acc viewName true)
				`,
			},
		},
		expr_rule: `
			($let fileName ($get? path 1))
			($let viewName ($get? path 3))
			($let modelCount ($get? ($object-keys ($get? project "model")) "length"))
			($let isAbstract (=== ($get? match "extension") "required"))
			($let isRefinement ($boolean ($match "^\\\\+" viewName)))
			($if ($any (=== modelCount 0) isAbstract isRefinement)
				true
				($if ($get-in before_all "model_views" viewName)
					true
					($concat "View \\"" viewName "\\" declared in \\"" fileName "\\" is not included in any model.")
				)
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
