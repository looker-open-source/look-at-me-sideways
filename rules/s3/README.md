<p>Including too many views into a single model (often caused by broad wildcard <code>include: "*.view.lkml"</code> patterns) inflates LookML compilation memory and validator latency.</p>
<p>Default maximum: <code>400</code> in <code>lams lint</code> (CI) and <code>100</code> in <code>lams analyze</code> (AI). Override via <code>options: { max: &lt;number&gt; }</code>.</p>
