#!/usr/bin/env bun
// Assemble the theme-survey talk from slides.html, notes.ts, deck.css, charts.js and deck-data.json,
// then build one self-contained HTML file with the slide-deck skill's build.ts.
//   bun docs/talks/theme-survey/build.ts [--skill <slide-deck skill folder>]
import { join } from "node:path";
import { homedir } from "node:os";
import { notes } from "./notes.ts";

const here = import.meta.dir;
const skillArg = process.argv.indexOf("--skill");
const skill = skillArg > 0 ? process.argv[skillArg + 1]! : join(homedir(), ".claude", "skills", "slide-deck");

let html = await Bun.file(join(skill, "template.html")).text();
const a = html.indexOf("<!-- SLIDES:"), b = html.indexOf("</main>");
let slides = await Bun.file(join(here, "slides.html")).text();
// The QR code: drop the XML prologue and paint it with theme tokens, always dark modules on light (deck.css).
const qr = (await Bun.file(join(here, "qr.svg")).text())
  .replace(/<\?xml[^>]*\?>/, "").replace(/<!DOCTYPE[^>]*>/, "")
  .replace(/fill="#ffffff"/g, 'fill="var(--qr-light)"').replace(/stroke="#000000"/g, 'stroke="var(--qr-dark)"')
  .replace("<svg ", '<svg role="img" aria-label="QR code linking to the theme survey" ');
slides = slides.replaceAll("<!--QR-->", qr);
html = html.slice(0, a) + slides + "\n" + html.slice(b);

const notesJson = JSON.stringify(notes, null, 1).replaceAll("<", "\\u003c");
html = html.replace(/(<script type="application\/json" id="deck-notes">)[\s\S]*?(<\/script>)/, (_m, open, close) => `${open}\n${notesJson}\n${close}`);
html = html.replace("/*__GSAP__*/\n</script>", "/*__GSAP__*/\n</script>\n<script>\n/*__D3__*/\n</script>");
html = html
  .replaceAll("{{DECK_TITLE}}", "Fifty Rooms: what the top VS Code themes agree on")
  .replaceAll("{{BRAND}}", "theme-book")
  .replaceAll("{{BRAND_SUBTITLE}}", "Theme survey")
  .replaceAll("{{AUTHOR}}", "theme-book")
  .replaceAll("{{DATE}}", "2026-11-29");

const data = (await Bun.file(join(here, "deck-data.json")).text()).trim().replaceAll("<", "\\u003c");
const css = await Bun.file(join(here, "deck.css")).text();
const js = await Bun.file(join(here, "charts.js")).text();
html = html.replace("</head>", `<style>\n${css}\n</style>\n</head>`);
html = html.replace("</body>", `<script type="application/json" id="deck-data">${data}</script>\n<script>\n${js}\n</script>\n</body>`);

const templateOut = join(here, "deck.template.html");
await Bun.write(templateOut, html);
const proc = Bun.spawnSync(["bun", join(skill, "build.ts"), templateOut, join(here, "theme-survey.html")], { stdout: "inherit", stderr: "inherit" });
if (proc.exitCode !== 0) process.exit(proc.exitCode ?? 1);
