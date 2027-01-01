<p>Views with too many fields (including hidden fields) slow down LookML compilation and Explore metadata loading and are difficult to maintain.</p>
<p>Default maximum: <code>400</code> in <code>lams lint</code> (CI) and <code>100</code> in <code>lams analyze</code> (AI). Override via <code>options: { max: &lt;number&gt; }</code>.</p>
