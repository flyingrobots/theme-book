#!/usr/bin/env bun
/**
 * Capture the theme survey's data from its sources (network and files live here only).
 *
 *   bun scripts/benchmark/survey/capture.ts [--cache <dir>]
 *
 * Writes `data/vscode.json`, `data/base16.json`, `data/flexoki.json` and `data/radix.json`, then
 * `data/summary.json` via report.ts. Only measured colours are stored, never theme files. Each run
 * records its date; the Marketplace ranking moves, so a later capture is a new snapshot.
 *
 * Needs `unzip` on PATH. `--cache` keeps downloaded packages between runs.
 */
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { converter, differenceEuclidean } from "culori";
import { readTheme, type ThemeColors, type ThemeFiles } from "./theme-colors";
import { buildSummary } from "./report";

const DATA = resolve(import.meta.dir, "data");
const UA = { "User-Agent": "theme-book-survey" };
const oklch = converter("oklch");
const distance = differenceEuclidean("oklab");
const argCache = process.argv.indexOf("--cache");
const CACHE = argCache > 0 ? resolve(process.argv[argCache + 1]!) : mkdtempSync(join(tmpdir(), "theme-survey-"));
mkdirSync(CACHE, { recursive: true });
const capturedAt = new Date().toISOString().slice(0, 10);

async function get(url: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { ...UA, ...(init?.headers ?? {}) } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
}
const write = (name: string, value: unknown) => writeFileSync(join(DATA, name), JSON.stringify(value, null, 2) + "\n");

// ---------------------------------------------------------------- VS Code Marketplace

interface Listing { extension: string; installs: number; version: string; manifest: string; vsix: string }

async function marketplace(pages: number): Promise<Listing[]> {
  const out: Listing[] = [];
  for (let page = 1; page <= pages; page++) {
    const body = { filters: [{ criteria: [{ filterType: 8, value: "Microsoft.VisualStudio.Code" }, { filterType: 5, value: "Themes" }, { filterType: 12, value: "4096" }], pageNumber: page, pageSize: 100, sortBy: 4, sortOrder: 0 }], flags: 914 };
    const r = await get("https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery", {
      method: "POST", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Accept: "application/json;api-version=7.2-preview.1" },
    });
    const json = (await r.json()) as any;
    for (const e of json.results[0].extensions) {
      const files: { assetType: string; source: string }[] = e.versions[0].files;
      const asset = (t: string) => files.find((f) => f.assetType === t)?.source;
      const manifest = asset("Microsoft.VisualStudio.Code.Manifest"), vsix = asset("Microsoft.VisualStudio.Services.VSIXPackage");
      if (!manifest || !vsix) continue;
      out.push({
        extension: `${e.publisher.publisherName}.${e.extensionName}`,
        installs: Math.floor(e.statistics.find((s: any) => s.statisticName === "install")?.value ?? 0),
        version: e.versions[0].version, manifest, vsix,
      });
    }
  }
  return out;
}

function packageFiles(vsixPath: string): ThemeFiles {
  const listing = Bun.spawnSync(["unzip", "-Z1", vsixPath]);
  if (listing.exitCode !== 0) throw new Error(`cannot list ${vsixPath}`);
  const members = new TextDecoder().decode(listing.stdout).split("\n").filter(Boolean);
  return {
    read(path) {
      // Manifest paths may start with "/" or "./"; match exactly, then ignoring case, as VS Code
      // does on macOS and Windows, whose filesystems ignore case.
      const want = "extension/" + path.split("/").filter((p) => p && p !== ".").join("/");
      const member = members.find((m) => m === want) ?? members.find((m) => m.toLowerCase() === want.toLowerCase());
      if (!member) throw new Error(`no ${want} in ${vsixPath}`);
      // unzip reads a member name as a wildcard pattern, so escape its pattern characters.
      const r = Bun.spawnSync(["unzip", "-p", vsixPath, member.replace(/[[\]*?\\]/g, "\\$&")]);
      if (r.exitCode !== 0) throw new Error(`cannot read ${member} in ${vsixPath}`);
      return new TextDecoder().decode(r.stdout).replace(/^\uFEFF/, "");
    },
  };
}

const polarityOf = (c: ThemeColors) => ((oklch(c.page)?.l ?? 0) < 0.5 ? "dark" : "light");
const isClone = (a: ThemeColors, b: ThemeColors) =>
  distance(a.page, b.page) < 0.03 && distance(a.ink, b.ink) < 0.03 &&
  (Object.keys(a.marks) as (keyof ThemeColors["marks"])[]).every((k) => !a.marks[k] || !b.marks[k] || distance(a.marks[k]!, b.marks[k]!) < 0.03);

async function captureVscode(perPolarity: number) {
  const listings = await marketplace(4);
  const themes: any[] = [], clones: any[] = [], failures: any[] = [];
  const count = (p: string) => themes.filter((t) => t.polarity === p).length;
  let rank = 0;
  for (const l of listings) {
    rank++;
    if (count("light") >= perPolarity && count("dark") >= perPolarity) break;
    let manifest: any;
    try { manifest = await (await get(l.manifest)).json(); } catch (e) { failures.push({ extension: l.extension, reason: String(e) }); continue; }
    const contributed: any[] = manifest?.contributes?.themes ?? [];
    const first = (ui: string) => contributed.find((t) => t.uiTheme === ui && typeof t.path === "string");
    const picks = [first("vs"), first("vs-dark")].filter(Boolean);
    if (!picks.length) continue;
    const vsixPath = join(CACHE, `${l.extension}-${l.version}.vsix`);
    if (!existsSync(vsixPath)) writeFileSync(vsixPath, new Uint8Array(await (await get(l.vsix)).arrayBuffer()));
    for (const t of picks) {
      const declared = t.uiTheme === "vs" ? "light" : "dark";
      let colors: ThemeColors;
      try { colors = readTheme(packageFiles(vsixPath), t.path.replace(/^\.\//, ""), declared); }
      catch (e) { failures.push({ extension: l.extension, theme: t.label ?? t.id, reason: String(e).slice(0, 200) }); continue; }
      const polarity = polarityOf(colors);
      if (count(polarity) >= perPolarity) continue;
      if (themes.some((x) => x.polarity === polarity && x.extension === l.extension)) continue;
      const twin = themes.find((x) => x.polarity === polarity && isClone(x.colors, colors));
      if (twin) { clones.push({ extension: l.extension, theme: t.label ?? t.id, clone_of: `${twin.theme} (${twin.extension})` }); continue; }
      themes.push({
        rank, extension: l.extension, version: l.version, installs: l.installs,
        license: typeof manifest.license === "string" && manifest.license ? manifest.license : "UNKNOWN: the manifest names none",
        theme: t.label ?? t.id, path: t.path, declared, polarity, colors,
      });
    }
  }
  const flat = themes.map(({ colors, ...t }) => ({ ...t, page: colors.page, ink: colors.ink, comment: colors.comment, marks: colors.marks, defaults: colors.defaults }));
  write("vscode.json", {
    source: "Visual Studio Marketplace, category Themes, sorted by installs",
    captured_at: capturedAt,
    selection: "In install order, the first light (`vs`) and first dark (`vs-dark`) theme each extension contributes; high-contrast themes excluded; polarity from the measured page lightness (OKLCH L < 0.5 is dark), not the declared type; at most one theme per extension per polarity; a theme within OKLab 0.03 of an earlier one on page, ink and every shared syntax colour is a clone and dropped.",
    themes: flat, clones, failures,
  });
  console.log(`vscode: ${count("light")} light, ${count("dark")} dark, ${clones.length} clones, ${failures.length} failures`);
}

// ---------------------------------------------------------------- GitHub sources

async function headCommit(repo: string, ref: string) {
  return ((await (await get(`https://api.github.com/repos/${repo}/commits/${ref}`)).json()) as any).sha as string;
}
const raw = async (repo: string, sha: string, path: string) => (await get(`https://raw.githubusercontent.com/${repo}/${sha}/${path}`)).text();

async function captureBase16() {
  const repo = "tinted-theming/schemes", sha = await headCommit(repo, "spec-0.11");
  const tree = ((await (await get(`https://api.github.com/repos/${repo}/git/trees/${sha}?recursive=1`)).json()) as any).tree as { path: string }[];
  const files = tree.map((t) => t.path).filter((p) => /^base16\/[^/]+\.yaml$/.test(p)).sort();
  const schemes: any[] = [], collapsed: any[] = [];
  for (const file of files) {
    const text = await raw(repo, sha, file);
    // Text fields are quoted or bare; colour fields may carry a trailing comment (`"#090300" # ----`).
    const field = (k: string) => {
      const m = new RegExp(`^\\s*${k}:\\s*(?:"([^"]*)"|([^#\\n]*?))\\s*(?:#.*)?$`, "m").exec(text);
      return m ? (m[1] ?? m[2]) : undefined;
    };
    const pal: Record<string, string> = {};
    for (const c of "0123456789ABCDEF") {
      const v = field(`base0${c}`);
      if (!v || !/^#?[0-9a-fA-F]{6}$/.test(v)) throw new Error(`${file}: base0${c} is ${v}`);
      pal[`base0${c}`] = ("#" + v.replace(/^#/, "")).toLowerCase();
    }
    const marks = Object.fromEntries(["base08", "base09", "base0A", "base0B", "base0C", "base0D", "base0E"].map((k) => [k, pal[k]!]));
    const polarity = (oklch(pal.base00!)?.l ?? 0) < 0.5 ? "dark" : "light";
    const family = schemes.find((s) => s.polarity === polarity && Object.keys(marks).every((k) => distance(s.marks[k], marks[k]!) < 0.03));
    if (family) { collapsed.push({ file, same_accents_as: family.file }); continue; }
    schemes.push({ file, name: field("name"), author: field("author"), declared: field("variant") ?? null, polarity, page: pal.base00, ink: pal.base05, comment: pal.base03, marks });
  }
  write("base16.json", {
    source: `https://github.com/${repo}`, commit: sha, license: "MIT", captured_at: capturedAt,
    selection: "Every base16 scheme; page base00, ink base05, comment base03, accents base08 to base0E; polarity from the measured page lightness; a scheme whose seven accents are all within OKLab 0.03 of an earlier scheme's of the same polarity is the same family and collapsed into it.",
    schemes, collapsed,
  });
  console.log(`base16: ${schemes.length} schemes, ${collapsed.length} collapsed`);
}

async function captureFlexoki() {
  const repo = "kepano/flexoki", sha = await headCommit(repo, "main");
  const modes: any = {};
  for (const [polarity, file] of [["light", "vscode/Flexoki-Light-color-theme.json"], ["dark", "vscode/Flexoki-Dark-color-theme.json"]] as const) {
    const text = await raw(repo, sha, file);
    const c = readTheme({ read: () => text }, file, polarity);
    modes[polarity] = { file, page: c.page, ink: c.ink, comment: c.comment, marks: c.marks };
  }
  write("flexoki.json", { source: `https://github.com/${repo}`, commit: sha, license: "MIT", captured_at: capturedAt, ...modes });
  console.log("flexoki: light and dark");
}

async function captureRadix() {
  const repo = "radix-ui/colors", sha = await headCommit(repo, "main");
  const scales = (text: string, suffix: string) => {
    const out: Record<string, string[]> = {};
    for (const m of text.matchAll(new RegExp(`export const (\\w+?)${suffix} = \\{([\\s\\S]*?)\\};`, "g"))) {
      const name = m[1]!;
      if (/A$|P3/.test(name)) continue;
      const steps = [...m[2]!.matchAll(/\w+?(\d+): "(#[0-9a-f]{6})"/g)].sort((a, b) => Number(a[1]) - Number(b[1])).map((s) => s[2]!);
      if (steps.length === 12) out[name] = steps;
    }
    return out;
  };
  const light = scales(await raw(repo, sha, "src/light.ts"), ""), dark = scales(await raw(repo, sha, "src/dark.ts"), "Dark");
  const names = Object.keys(light).filter((n) => dark[n]).sort();
  write("radix.json", {
    source: `https://github.com/${repo}`, commit: sha, license: "MIT", captured_at: capturedAt,
    grays: ["gray", "mauve", "slate", "sage", "olive", "sand"].filter((g) => names.includes(g)),
    light: Object.fromEntries(names.map((n) => [n, light[n]])), dark: Object.fromEntries(names.map((n) => [n, dark[n]])),
  });
  console.log(`radix: ${names.length} scales`);
}

mkdirSync(DATA, { recursive: true });
await captureVscode(50);
await captureBase16();
await captureFlexoki();
await captureRadix();
write("summary.json", buildSummary(DATA));
console.log(`wrote ${DATA}; packages cached in ${CACHE}`);
