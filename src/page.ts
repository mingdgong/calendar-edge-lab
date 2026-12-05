export const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Calendar Edge Lab</title>
<style>
:root{color-scheme:light;background:#f4f2eb;color:#1c2924;font:17px/1.55 system-ui,sans-serif}
body{max-width:740px;margin:clamp(2rem,8vw,6rem) auto;padding:0 1.25rem}
h1{font-family:Georgia,serif;font-size:clamp(2.7rem,8vw,5rem);line-height:1;margin:.3em 0}
button,select{font:inherit;padding:.55rem .8rem;border-radius:.35rem;border:1px solid #315143}
button{background:#214e3c;color:white;cursor:pointer}button:disabled{opacity:.6;cursor:wait}
select{background:white;color:inherit}label{display:block;margin:0 0 .45rem}
section{background:#fffdf7;border:1px solid #d3d7cb;padding:1.2rem;border-radius:.5rem;margin:1.5rem 0}
li{padding:.22rem 0}ol{padding-left:1.5rem}code{font-size:.9em}small{display:block;color:#42594c}
</style></head><body>
<header><h1>Calendar Edge Lab</h1><p>The request returned 200. The event time was still wrong.</p></header>
<main><section aria-label="Replay controls">
<label for="scenario">Fixture source simulation</label>
<select id="scenario">
<option value="moved">Publisher moves the event</option>
<option value="canceled">Publisher cancels the event</option>
<option value="unavailable">Source becomes unavailable</option>
<option value="after">Publisher cancels after review</option>
</select>
<p><button id="run" type="button">Run replay</button> <button id="approve" type="button" hidden></button></p>
<small>Times shown in America/Los_Angeles. Calendar writes are simulated in this tab.</small>
</section><section aria-labelledby="steps"><h2 id="steps">Replay log</h2>
<ol id="log" aria-live="polite"><li>Run the replay to discover Park Day.</li></ol></section>
</main><script type="module" src="/demo.js"></script></body></html>`;
