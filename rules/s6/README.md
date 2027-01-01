<p>Large numbers of triggered persisted derived tables and materialized aggregate tables in a model can saturate Looker's regenerator queue and drive up data warehouse build costs.</p>
<p>Default maximum: <code>100</code> in <code>lams lint</code> (CI) and <code>25</code> in <code>lams analyze</code> (AI). Override via <code>options: { max: &lt;number&gt; }</code>.</p>
