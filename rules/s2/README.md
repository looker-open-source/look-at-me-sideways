<p>Models with too many explores (including hidden explores) slow down LookML compilation and validation and make models harder to maintain.</p>
<p>Default maximum: <code>100</code> in <code>lams lint</code> (CI) and <code>25</code> in <code>lams analyze</code> (AI). Override via <code>options: { max: &lt;number&gt; }</code>.</p>
