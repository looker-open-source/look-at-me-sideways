/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const HELP_TEXT = {
	root: `Look At Me Sideways (LAMS) - LookML linter and project analyzer

Usage:
  lams [command] [options]

Commands:
  lint      Run opted-in rules from manifest.lkml (default; exits 1 on errors)
  analyze   Agent-first analysis across all non-disabled rules (exits 0; two-tier output)
  query     Query/filter full Tier 2 results from a previous run
  rules     List built-in rules, impact tags, and effective manifest status
  summary   Output project inventory and analysis summary

Run \`lams <command> --help\` for command-specific options.

Common Options:
  -i, --input, --source <glob>   LookML files glob pattern
  --cwd <path>                   Working directory (default: current directory)
  --ignore <glob>                Ignore pattern (default: "node_modules/**")
  --manifest <path|json|yaml>    Override manifest settings
  --git-ref <ref>                Parse LookML at a historical git commit/branch/tag
  --baseline <ref>               Compare working tree findings against a baseline git ref
  --cache-dir <path>             Parser cache directory (default: OS temp dir)
  --no-cache                     Disable parser disk caching
  --workers <n>                  Number of worker threads for rule evaluation (default: 1)
  -h, --help                     Show help
`,
	lint: `Usage: lams [lint] [options]

Run opted-in built-in and custom rules from manifest.lkml (CI gate mode).
Exits with code 1 if any unexempted error-level findings are reported.

Options:
  --output <modes>               Comma-separated: lines (default), agent, markdown,
                                 markdown-developer, jenkins, github-job-summary,
                                 add-exemptions, legacy-cli
  -i, --input, --source <glob>   LookML files glob pattern
  --cwd <path>                   Working directory
  --ignore <glob>                Ignore pattern (default: "node_modules/**")
  --manifest <path|json|yaml>    Override manifest settings
  --git-ref <ref>                Lint LookML at a specific git ref
  --baseline <ref>               Compare findings against a baseline git ref
  --cache-dir <path>             Parser cache directory
  --no-cache                     Disable parser disk caching
  --workers <n>                  Worker threads for parallel rule evaluation
  --results-file <path>          Tier 2 NDJSON path (when --output=agent is used)
  --verbose                      Include verbose messages
  -h, --help                     Show this help
`,
	analyze: `Usage: lams analyze [options]

Run agent-first analysis across all built-in rules (except those with enabled: no
or defaultAnalyze: false when omitted from manifest.lkml) plus custom rules.
Prints a compact Tier 1 Markdown summary and writes full Tier 2 NDJSON results.
Exits with code 0 unless a fatal error occurs (or --fail-on-error is passed).

Options:
  --results-file <path>          Tier 2 NDJSON output path (default: OS temp dir)
  --output <modes>               Override output mode (default: agent)
  --baseline <ref>               Compare against baseline git ref (tags new/existing/resolved)
  --git-ref <ref>                Analyze LookML at a specific git ref
  --fail-on-error                Exit 1 if any error-level findings are reported
  --cache-dir <path>             Parser cache directory
  --no-cache                     Disable parser disk caching
  --workers <n>                  Worker threads for parallel rule evaluation
  --verbose                      Include verbose messages in Tier 2 output
  -h, --help                     Show this help
`,
	summary: `Usage: lams summary [options]

Output project inventory and A-group analysis summary without running lint rules.

Options:
  --cwd <path>                   Working directory
  --git-ref <ref>                Summarize LookML at a specific git ref
  --results-file <path>          Tier 2 NDJSON output path
  --cache-dir <path>             Parser cache directory
  --no-cache                     Disable parser disk caching
  -h, --help                     Show this help
`,
	query: `Usage: lams query [options]

Filter and paginate full Tier 2 results written by \`lams analyze\` (or \`--output=agent\`).

Options:
  --results-file <path>          Path to Tier 2 NDJSON file (default: OS temp dir for cwd)
  --cwd <path>                   Working directory used to locate default results file
  --rule <id>                    Filter by rule ID (e.g. F12, K1)
  --level <level>                Filter by level (error, info, verbose)
  --location <substr>            Filter by location substring
  --status <status>              Filter by git comparison status (new, existing, resolved)
  --enforcement <mode>           Filter by enforcement (enforced, advisory)
  --tag <tag>                    Filter by impact-area tag (e.g. "Data correctness")
  --exempt <true|false>          Filter by exemption status
  --limit <n>                    Max results to return (default: 50)
  --offset <n>                   Pagination offset (default: 0)
  --format <fmt>                 Output format: lines (default), json, ndjson
  -h, --help                     Show this help
`,
	rules: `Usage: lams rules [options]

List all built-in LAMS rules, impact-area tags, and effective manifest status.

Options:
  --cwd <path>                   Working directory to inspect manifest.lkml
  --tag <tag>                    Filter by impact-area tag
  --category <id>                Filter by category ID
  --format <fmt>                 Output format: table (default) or json
  --json                         Shorthand for --format=json
  -h, --help                     Show this help
`,
};

/**
 * Print help text for a command (or root CLI).
 *
 * @param {string=} command
 * @param {object=} io
 */
function printHelp(command = 'root', {console = global.console} = {}) {
	const text = HELP_TEXT[command] || HELP_TEXT.root;
	console.log(text);
}

module.exports = {
	HELP_TEXT,
	printHelp,
};
