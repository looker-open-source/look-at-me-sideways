/* Copyright (c) 2027 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

module.exports = function(project) {
	const rule = {
		$name: 'M1',
		match: '$.inclusions.byModel.*[?(@.type=="pattern")]',
		description: 'Include directives should match at least one LookML file.',
		expr_rule: `
			($let matchedCount (?? ($get? match "matched" "length") 0))
			($let dupCount (?? ($get? match "duplicates" "length") 0))
			($if ($all (=== matchedCount 0) (=== dupCount 0))
				($concat "Include pattern \\"" ($get? match "pattern") "\\" in \\"" ($get? match "from") "\\" matched 0 files (model \\"" ($get? path 2) "\\").")
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
