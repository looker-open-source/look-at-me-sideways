/* Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt */
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const rulesDir = path.join(rootDir, 'rules');
const outputPath = path.join(rootDir, 'docs', 'rules.html');

const categories = JSON.parse(
	fs.readFileSync(path.join(rulesDir, 'categories.json'), 'utf8'),
).sort((a, b) => a.order - b.order);

const deprecatedRules = JSON.parse(
	fs.readFileSync(path.join(rulesDir, 'deprecated.json'), 'utf8'),
);

const rules = fs.readdirSync(rulesDir, {withFileTypes: true})
	.filter((dirent) => dirent.isDirectory())
	.map((dirent) => {
		const metaPath = path.join(rulesDir, dirent.name, 'meta.json');
		const readmePath = path.join(rulesDir, dirent.name, 'README.md');
		if (!fs.existsSync(metaPath) || !fs.existsSync(readmePath)) {
			return null;
		}
		const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
		const body = fs.readFileSync(readmePath, 'utf8').trim();
		return {...meta, body};
	})
	.filter(Boolean);

const rulesByCategory = {};
for (const rule of rules) {
	rulesByCategory[rule.category] = rulesByCategory[rule.category] || [];
	rulesByCategory[rule.category].push(rule);
}
for (const catRules of Object.values(rulesByCategory)) {
	catRules.sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.id.localeCompare(b.id));
}

/**
 * Render simple inline Markdown if the text is not already an HTML block.
 * Preserves raw HTML blocks (<p>, <code>, <details>, <ul>, <img>, etc.).
 * @param {string} markdown
 * @return {string}
 */
function renderMarkdownBlocks(markdown) {
	if (!markdown) return '';
	// Protect multi-line HTML blocks (especially <code class="... block"> with blank lines)
	// from being split on double newlines.
	const preserved = [];
	const withPlaceholders = markdown.replace(/<(pre|ul|ol|table|details)\b[^>]*>[\s\S]*?<\/\1>|<code\b[^>]*class="[^"]*block[^"]*"[^>]*>[\s\S]*?<\/code>/gi, (match) => {
		const idx = preserved.length;
		preserved.push(match);
		return `\n\n@@HTML_BLOCK_${idx}@@\n\n`;
	});

	const blocks = withPlaceholders.split(/\n{2,}/);
	return blocks.map((block) => {
		const trimmed = block.trim();
		if (!trimmed) return '';
		const phMatch = trimmed.match(/^@@HTML_BLOCK_(\d+)@@$/);
		if (phMatch) {
			return preserved[Number(phMatch[1])];
		}
		if (/^<[a-zA-Z]/.test(trimmed)) {
			return trimmed.replace(/@@HTML_BLOCK_(\d+)@@/g, (_, i) => preserved[Number(i)]);
		}
		const headingMatch = trimmed.match(/^(#{2,6})\s+(.+)$/);
		if (headingMatch) {
			const level = headingMatch[1].length;
			const content = headingMatch[2]
				.replace(/`([^`]+)`/g, '<code>$1</code>')
				.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
				.replace(/@@HTML_BLOCK_(\d+)@@/g, (_, i) => preserved[Number(i)]);
			return `<h${level}>${content}</h${level}>`;
		}
		const inline = trimmed
			.replace(/`([^`]+)`/g, '<code>$1</code>')
			.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
			.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
			.replace(/@@HTML_BLOCK_(\d+)@@/g, (_, i) => preserved[Number(i)]);
		return `<p>${inline}</p>`;
	}).filter(Boolean).join('\n\n');
}

const navItems = [
	...categories.map((cat) => `<li> <a href="#${cat.id}">${cat.title}</a></li>`),
	'<li> <a href="#linter-errors">Linter Errors</a></li>',
	'<li> <a href="#deprecated-rules">Deprecated Rules</a></li>',
	'<li> <a href="#glossary">Glossary</a></li>',
].join('\n');

const categorySections = categories.map((cat) => {
	const catRules = rulesByCategory[cat.id] || [];
	const rulesHtml = catRules.map((rule) => {
		const bodyHtml = renderMarkdownBlocks(rule.body)
			.split('\n')
			.map((line) => line ? `\t${line}` : '')
			.join('\n');
		return `<details id="${rule.id}">
\t<summary><b><a href="#${rule.id}">${rule.id.toUpperCase()}.</a></b> ${rule.summary}</summary>
${bodyHtml}
\t</details>`;
	}).join('\n');

	return `<h1 id="${cat.id}">${cat.title}</h1>
${cat.intro ? cat.intro + '\n' : ''}${rulesHtml}`;
}).join('\n\n');

const deprecatedRulesHtml = deprecatedRules
	.map((rule) => `\t<li><a href="#${rule.id}" id="${rule.id}" name="${rule.id}">${rule.id.toUpperCase()}</a> ${rule.description}</li>`)
	.join('\n');

const html = `<!doctype html>
<!-- This file is generated, and any manual changes will be overwritten. See scripts/build-docs.js -->
<!-- Copyright (c) 2026 Looker Data Sciences, Inc. See https://github.com/looker-open-source/look-at-me-sideways/blob/master/LICENSE.txt -->
<html>
<head>
\t<title>LAMS Style Guide</title>
\t<meta charset="utf8" />
\t<meta name="viewport" content="width=device-width, initial-scale=1.0">
\t<link rel="shortcut icon" type="image/png" href="img/logo.png"/>
</head>
<body>
<style>
\thtml {width:100%}
\tbody {background-color: #FAFAFA; margin: 2em auto; width: 90%; max-width: 600px;}
\tp,ul {line-height: 1.35;}
\tli{margin-bottom: 0.5em;}
\tdetails {padding-left:3em; margin: 7.5px 0;}
\tsummary {margin-left:-3em; cursor: pointer}
\ta {color:#44B;}
\ta.subtle {color:#559; text-decoration: none;}
\tcode{background-color: #EEF; color:#333;}
\tcode.block {display:block; white-space: pre-wrap; max-width:90%;margin:1em 0 1.5em 0; tab-size:2em;box-shadow: 2px 2px 10px 0px #99C;}
\tcode.good.block {background-color: #EFE; box-shadow: 2px 2px 10px 0px #9C9;}
\tcode.good.block::before {content:"# GOOD:"}
\tcode.good.block.sql::before {content:"-- GOOD:"}
\tcode.questionable.block {background-color: #FFE; box-shadow: 2px 2px 10px 0px #CC9;}
\tcode.questionable.block::before {content:"# QUESTIONABLE:"}
\tcode.questionable.block.sql::before {content:"-- QUESTIONABLE:"}
\tcode.bad.block{background-color: #FEE; box-shadow: 2px 2px 10px 0px #C99;}
\tcode.bad.block::before {content:"# BAD:"}
\tcode.bad.block.sql::before {content:"-- BAD:"}
</style>
<p style="font-size: 0.8em"><a href="https://github.com/looker-open-source/look-at-me-sideways">Look At Me Sideways</a> > </p>
<h1>LAMS Style Guide</h1>
<p>This is a style guide for <a href="https://www.looker.com/">Looker</a>'s LookML data modeling language. This style guide, as well as the associated <a href="https://github.com/looker-open-source/look-at-me-sideways">linter, Look At Me Sideways (LAMS)</a>, are designed to help make your LookML project more maintainable.</p>
<p>These rules are opinionated, and might imply significant changes to a LookML project that has been developed organically. We've tried to provide rationales throughout so you can come to your own conclusions. However, at their core, these rules are about making your LookML and SQL reusable, self-explanatory, and reliable.</p>

<nav><ul>
${navItems}
</ul></nav>

${categorySections}

<h1 id="linter-errors">Linter Errors</h1>
<p>In some circumstances, the linter may run into errors while running that are recoverable, and may report them along with its rule findings.</p>
<ul>
\t<li><a href="#lams1" id="lams1" name="lams1">LAMS1.</a> Unhandled Rule Error - An execution error occurred while running a rule. Please <a href="https://github.com/looker-open-source/look-at-me-sideways/issues/new?template=Blank+issue">submit a ticket</a> about this.</li>
\t<li><a href="#lams2" id="lams2" name="lams2">LAMS2.</a> Legacy Custom Rule Error - An execution error occured while running a Javascript-based (Deprecated) custom rule</li>
\t<li><a href="#lams3" id="lams3" name="lams3">LAMS3.</a> Error loading JSON data from an individual line of lams-exemptions.ndjson</li>
\t<li><a href="#lams4" id="lams4" name="lams4">LAMS4.</a> Error or info/warning in overall loading of exemptions from lams-exemptions.ndjson</li>
\t<li><a href="#lams5" id="lams5" name="lams5">LAMS5.</a> Error or info/warning in the loading of manifest values</li>
</ul>
<h1 id="deprecated-rules">Deprecated Rules</h1>
<ul>
${deprecatedRulesHtml}
</ul>
<h1 id="glossary">Glossary</h1>
<ul>
\t<li id="glossary-dist-key">Distribution key - In Redshift, Vertica, MemSQL, MS PDW and possibly some others, data can be distributed according to a particular value. For simplicity, I use the name distribution key, though different dialects may have different names for this.</li>
\t<li id="glossary-sort-key">Sort/cluster key - Sort keys in Redshift, or partition & cluster columns in Big Query, clustered indexes in MS SQL Server or PDW, etc.</li>
\t<li>View - The style guide deals exclusively with LookML Views. That is, database views are not in scope.</li>
</ul>
</body></html>
`;

fs.writeFileSync(outputPath, html);
console.log(`Built ${outputPath} with ${rules.length} rules across ${categories.length} categories.`);

/**
 * Format an options object as a compact LookML block string (e.g. ` { options: { strict_mode: yes } }`).
 * @param {object=} opts
 * @return {string}
 */
function formatLookmlOptions(opts) {
	if (!opts || !Object.keys(opts).length) return '{}';
	const inner = Object.entries(opts)
		.map(([k, v]) => `${k}: ${typeof v === 'boolean' ? (v ? 'yes' : 'no') : JSON.stringify(v)}`)
		.join(' ');
	return ` { options: { ${inner} } }`;
}

/**
 * Build the LookML and YAML opt-in snippets for all built-in rules.
 * @return {string}
 */
function buildAllRulesDoc() {
	const lookmlLines = ['#LAMS'];
	const yamlLines = ['rule:'];

	for (const cat of categories) {
		const catRules = rulesByCategory[cat.id] || [];
		if (!catRules.length) continue;
		lookmlLines.push(`## ${cat.title}`);
		yamlLines.push(`  # ${cat.title}`);
		for (const rule of catRules) {
			if (rule.subRulesOptIn !== false && Array.isArray(rule.subRules) && rule.subRules.length && rule.subRuleShortSummaries) {
				for (const subId of rule.subRules) {
					const comment = rule.subRuleShortSummaries[subId] || rule.shortSummary || '';
					lookmlLines.push(`#rule: ${subId}{} # ${comment}`);
					yamlLines.push(`  ${subId}: {} # ${comment}`);
				}
			} else {
				const id = rule.id.toUpperCase();
				const comment = rule.shortSummary || '';
				lookmlLines.push(`#rule: ${id}${formatLookmlOptions(rule.sampleOptions)} # ${comment}`);
				if (rule.sampleOptions && Object.keys(rule.sampleOptions).length) {
					yamlLines.push(`  ${id}: # ${comment}`);
					yamlLines.push(`    options:`);
					for (const [k, v] of Object.entries(rule.sampleOptions)) {
						yamlLines.push(`      ${k}: ${JSON.stringify(v)}`);
					}
				} else {
					yamlLines.push(`  ${id}: {} # ${comment}`);
				}
			}
		}
	}

	return `---
favicon: img/logo.png
---
<!-- This file is generated, and any manual changes will be overwritten. See scripts/build-docs.js -->
# Opting In to Built-in Rules

Built-in rule defaults depend on which LAMS command you run:

- **\`lams lint\` (CI gate)**: Built-in rules are **opt-in** via your project's manifest (except \`P0\` and \`P1\`, which are enabled by default). Pick and choose the rules that make sense for your team's CI checks.
- **\`lams analyze\` (project analysis)**: All built-in rules are **enabled by default** (except \`W1\`) unless explicitly disabled in your manifest (e.g. \`enabled: no\`).

You can also scope any rule to a single mode with \`enabled: [lint]\` or \`enabled: [analyze]\`, or inspect effective rule configuration with \`lams rules\`.

The snippets below are provided as a ready-to-use copy-and-paste starting point to opt in to all currently available built-in rules (remove or comment out any you do not want to enforce).

## LookML (\`manifest.lkml\`)

\`\`\`lkml
${lookmlLines.join('\n')}
\`\`\`

## YAML (for \`manifest\` CLI / config)

\`\`\`yaml
${yamlLines.join('\n')}
\`\`\`
`;
}

const allRulesPath = path.join(rootDir, 'docs', 'all-rules.md');
fs.writeFileSync(allRulesPath, buildAllRulesDoc());
console.log(`Built ${allRulesPath}.`);
