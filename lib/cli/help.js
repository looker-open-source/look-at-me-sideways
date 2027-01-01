/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */

const path = require('path');

const LIYAD_SKILL_PATH = path.resolve(__dirname, '../../.agents/skills/liyad-rules/SKILL.md');

const HELP_TEXT = {
	root: `Look At Me Sideways (LAMS) - LookML linter and project analyzer

Usage:
  lams [command] [options]

Commands:
  lint      Run opted-in rules from manifest.lkml (default; exits 1 on errors)
  analyze   Agent-first analysis across all non-disabled rules (exits 0; two-tier output)
  eval      Run a single ad-hoc LIYAD rule (--match, --expr) without manifest rules
  rules     List built-in and custom rules, effective config, and local rule docs
  help      Show help for lams or a specific subcommand

Run \`lams <command> --help\` or \`lams help <command>\` for command-specific options.

Common Options:
  -i, --input, --source <glob>   LookML files glob pattern
  --cwd <path>                   Working directory (default: current directory)
  --ignore <glob>                Ignore pattern (default: "node_modules/**")
  --manifest <spec>              Override manifest (inline JSON, or path to .json/.lkml/.yaml)
  --manifest-defaults <spec>     Default manifest merged before manifest.lkml (same <spec> formats)
  --git-ref <ref[,ref...]>       Parse LookML at one or more git refs (use WORKING_TREE for cwd)
  --baseline <ref>               Diff each target ref (default: WORKING_TREE) against <ref>
  --cache-dir <path>             Parser cache directory (default: OS temp dir)
  --no-cache                     Disable parser disk caching
  -h, --help                     Show help
`,
	lint: `Usage: lams [lint] [options]

Run opted-in built-in and custom rules from manifest.lkml (CI gate mode).
Exits with code 1 if any unexempted error-level findings are reported.

Options:
  --output <modes>               Comma-separated: lines (default), eval-lines, agent,
                                 json, ndjson, markdown, markdown-developer, jenkins,
                                 github-job-summary, add-exemptions, legacy-cli
  -i, --input, --source <glob>   LookML files glob pattern
  --cwd <path>                   Working directory
  --ignore <glob>                Ignore pattern (default: "node_modules/**")
  --manifest <spec>              Override manifest (inline JSON, or path to .json/.lkml/.yaml)
  --manifest-defaults <spec>     Default manifest merged before manifest.lkml
  --git-ref <ref[,ref...]>       Lint LookML at one or more git refs
  --baseline <ref>               Diff each target ref (default: WORKING_TREE) against <ref>
  --pass-existing                In CI/lint mode, pass pre-existing errors vs baseline (fail only on new)
  --cache-dir <path>             Parser cache directory
  --no-cache                     Disable parser disk caching
  --results-file <path>          Tier 2 NDJSON path (when --output=agent is used)
  --max-results-files <n>        Max retained auto-generated run files (default: 10)
  --focus <jsonpath[,...]>       JSONPath prefix(es) to favor for Tier 1 sample findings
  --verbose                      Include verbose messages
  -h, --help                     Show this help
`,
	analyze: `Usage: lams analyze [options]

Run agent-first analysis across all built-in rules (except those with enabled: no
or defaultAnalyze: false when omitted from manifest.lkml) plus custom rules.
Prints a compact Tier 1 Markdown summary to stdout (progress logs to stderr) and
writes full Tier 2 NDJSON results to a per-run file in the OS temp dir.
Exits with code 0 unless a fatal error occurs (or --fail-on-error is passed).

Options:
  --results-file <path>          Override Tier 2 NDJSON output path
  --max-results-files <n>        Max retained auto-generated run files (default: 10)
  --focus <jsonpath[,...]>       JSONPath prefix(es) to favor when selecting Tier 1 sample findings
  --output <modes>               Override output mode (default: agent)
  --git-ref <ref[,ref...]>       Analyze one or a sequence of git refs (pairwise diffs unless --baseline is set)
  --baseline <ref>               Diff each target ref (default: WORKING_TREE) against <ref>
  --manifest <spec>              Override manifest (inline JSON, or path to .json/.lkml/.yaml)
  --manifest-defaults <spec>     Default manifest merged before manifest.lkml
  --fail-on-error                Exit 1 if any error-level findings are reported
  --cache-dir <path>             Parser cache directory
  --no-cache                     Disable parser disk caching
  --verbose                      Include verbose messages in Tier 2 output
  -h, --help                     Show this help

Tier 2 NDJSON Record Schema (one JSON object per line):
  rule         string    Rule ID (e.g. "F12", "K1", "P1", "S1", "T16", "V1")
  level        string    "error" | "info" | "verbose"
  path         string[]? Matched JSON path in parsed project (e.g. ["model","m","view","v","dimension","d"])
  file         string?   Source LookML file path
  line         number?   1-indexed start line in source file
  description  string    Human-readable finding or rule summary message
  exempt       boolean?  True if finding was exempted (omitted if not exempt)
  hint         string?   Optional extra context (e.g. parser syntax context)
  ref          string?   Git ref label (present on multi-ref / --git-ref / --baseline runs)
  status       string?   Diff status vs baseline/previous ref ("new" | "existing")
`,
	eval: `Usage: lams eval --match="<jsonpath>" --expr="<liyad>" [options]

Evaluate a single ad-hoc LIYAD rule directly against the parsed LookML project
without loading or merging rules from manifest.lkml.

For LIYAD syntax, built-in helpers, and examples, see:
  ${LIYAD_SKILL_PATH}

Options:
  --match <jsonpath>             JSONPath expression to match LookML nodes (required)
  --expr <liyad>                 LIYAD expression returning true, false, string, or string[] (required)
  --output <modes>               Comma-separated: eval-lines (default), lines, json, ndjson
  --json                         Shorthand for --output=json
  --cwd <path>                   Working directory
  -i, --input, --source <glob>   LookML files glob pattern
  --git-ref <ref>                Parse LookML at a specific git ref
  --strings                      Force $strings whitespace metadata parsing
  --cache-dir <path>             Parser cache directory
  --no-cache                     Disable parser disk caching
  -h, --help                     Show this help
`,
	rules: `Usage: lams rules [ID...] [options]

List built-in and custom LAMS rules with effective configuration, or pass one or
more rule IDs (e.g. \`lams rules T16 F12\`) to inspect all effective rule attributes
and expand full local rule documentation.

Options:
  --cwd <path>                   Working directory to inspect manifest.lkml
  --manifest <spec>              Override manifest (inline JSON, or path to .json/.lkml/.yaml)
  --manifest-defaults <spec>     Default manifest merged before manifest.lkml
  --expand <field[,field...]>    Expand truncated (>50 char) attribute values in lookup output (or "all")
  --docs                         Include full local README documentation for listed rules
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
