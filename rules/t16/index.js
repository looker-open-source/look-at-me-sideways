/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const checkCustomRule = require('../../lib/custom-rule/custom-rule.js');

const IS_PERSISTED_DT_EXPR = `
	($boolean ($any
		($get? dt "persist_for")
		($get? dt "sql_trigger_value")
		($get? dt "datagroup_trigger")
		($get? dt "interval_trigger")
		($get? dt "create_process")
		($get? dt "sql_create")
		($get? dt "materialized_view")
	))
`;

const HAS_MODEL_NAME_LIQUID_EXPR = `
	($let rawSteps ($get? dt "create_process" "sql_step"))
	($let steps ($if ($is-array rawSteps) rawSteps ($if rawSteps ($list rawSteps) ($list ))))
	($let stepSqls ($join ($map steps (-> (s) ($if ($is-string s) s (?? ($get? s "sql") "")))) "\\n"))
	($let allSql ($concat (?? ($get? dt "sql") "") "\\n" (?? ($get? dt "sql_create") "") "\\n" stepSqls))
	($boolean ($match "\\\\{\\\\{[^}]*_model\\\\._name[^}]*\\\\}\\\\}|\\\\{%[^%]*_model\\\\._name[^%]*%\\\\}" allSql))
`;

module.exports = function(project) {
	const match = '$.model.*.view.*.derived_table';
	const rule = {
		$name: 'T16',
		match,
		description: 'Persisted derived tables should not be instantiated across multiple models unless they intentionally parameterize on {{_model._name}}.',
		before_all: {
			index_pdts: {
				expr_init: `(# )`,
				match,
				expr_reduce: `
					($let modelName ($get? path 1))
					($let viewName ($get? path 3))
					($let dt match)
					($let isPersisted ($last ${IS_PERSISTED_DT_EXPR}))
					($let hasModelName ($last ${HAS_MODEL_NAME_LIQUID_EXPR}))
					($if ($all isPersisted ($not hasModelName))
						($last
							($let existing (?? ($get-in acc viewName) ($list )))
							($if ($not ($includes existing modelName))
								($push existing modelName)
								existing
							)
							($set-prop acc viewName existing)
						)
						acc
					)
				`,
			},
		},
		expr_rule: `
			($let viewName ($get? path 3))
			($let dt match)
			($let isPersisted ($last ${IS_PERSISTED_DT_EXPR}))
			($let hasModelName ($last ${HAS_MODEL_NAME_LIQUID_EXPR}))
			($if ($all isPersisted ($not hasModelName))
				($last
					($let models (?? ($get-in before_all "index_pdts" viewName) ($list )))
					($if (> ($get? models "length") 1)
						($concat "Persisted derived table \\"" viewName "\\" is instantiated in " ($get? models "length") " models (" ($join models ", ") "), causing duplicate rebuilds. Scope model includes or use {{_model._name}} if per-model tables are intentional.")
						true
					)
				)
				true
			)
		`,
	};
	const messages = checkCustomRule(rule, project, {ruleSource: 'internal'});
	return {messages, rule};
};
