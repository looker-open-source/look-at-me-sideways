const outputters = {
	addExemptions: require('./add-exemptions'),
	agent: require('./agent.js'),
	evalLines: require('./eval-lines.js'),
	jenkins: require('./jenkins.js'),
	json: require('./json.js'),
	legacyCli: require('./legacy-cli.js'),
	lines: require('./lines.js'),
	markdown: require('./markdown.js'),
	markdownDeveloper: require('./markdown-developer.js'),
	ndjson: require('./ndjson.js'),
	githubJobSummary: require('./github-job-summary.js'),
};

module.exports = outputters;
