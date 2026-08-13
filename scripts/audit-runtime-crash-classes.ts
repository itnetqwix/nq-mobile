/**
 * Static audit for JS crash classes caught by AppErrorBoundary:
 * 1. Reanimated withTiming + Easing imported from react-native (not a worklet)
 * 2. React hooks called after an early return in a component body
 *
 * Run: npm run audit:crash-classes
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..", "src");
const REANIMATED_TIMING = /\bwith(?:Timing|Repeat|Sequence)\s*\(/;
const REANIMATED_IMPORT =
  /from\s+["']react-native-reanimated["']|require\s*\(\s*["']react-native-reanimated["']\s*\)/;
const RN_EASING_IMPORT =
  /import\s*\{[^}]*\bEasing\b[^}]*\}\s*from\s*["']react-native["']/;
const REANIMATED_EASING_IMPORT =
  /import\s*\{[^}]*\bEasing\b[^}]*\}\s*from\s*["']react-native-reanimated["']/;
const HOOK_CALL =
  /\buse(?:Memo|Effect|State|Callback|Ref|LayoutEffect|ImperativeHandle|Reducer|Context|SyncExternalStore|InsertionEffect|Query|Mutation|FocusEffect|AnimatedStyle|SharedValue|DerivedValue)\s*\(/;
const COMPONENT_FN =
  /^(?:export\s+)?function\s+([A-Z]\w*)\s*\(|^export\s+const\s+([A-Z]\w*)\s*=\s*(?:\([^)]*\)|\w+)\s*=>\s*\{/m;

type Finding = { file: string; rule: string; detail: string };

function walk(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === "__tests__") continue;
      walk(p, out);
    } else if (/\.(tsx|ts)$/.test(name) && !/\.(test|check|spec)\.(tsx|ts)$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

function rel(file: string): string {
  return path.relative(path.join(__dirname, ".."), file);
}

function auditReanimatedEasing(file: string, src: string): Finding[] {
  if (!REANIMATED_IMPORT.test(src) || !REANIMATED_TIMING.test(src)) return [];
  if (!RN_EASING_IMPORT.test(src)) return [];
  if (REANIMATED_EASING_IMPORT.test(src)) {
    // Both imports — still bad if RN Easing is passed to withTiming
    const usesRnEasingInReanimated = /\beasing:\s*Easing\./.test(src);
    if (!usesRnEasingInReanimated) return [];
  }
  return [
    {
      file: rel(file),
      rule: "reanimated-easing",
      detail:
        "uses Reanimated withTiming/withRepeat/withSequence but imports Easing from react-native — use react-native-reanimated Easing or theme/motion easings",
    },
  ];
}

function extractFunctionBody(src: string, openBrace: number): string | null {
  if (src[openBrace] !== "{") return null;
  let depth = 0;
  for (let i = openBrace; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(openBrace + 1, i);
    }
  }
  return null;
}

function findComponentBodies(src: string): { name: string; body: string; offset: number }[] {
  const out: { name: string; body: string; offset: number }[] = [];
  const fnRe = /(?:^|\n)(export\s+)?function\s+([A-Z]\w*)\s*\([^)]*\)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(src))) {
    const name = m[2];
    const open = m.index + m[0].length - 1;
    const body = extractFunctionBody(src, open);
    if (body) out.push({ name, body, offset: open + 1 });
  }
  const arrowRe = /(?:^|\n)export\s+const\s+([A-Z]\w*)\s*=\s*(?:\([^)]*\)|\w+)\s*=>\s*\{/g;
  while ((m = arrowRe.exec(src))) {
    const name = m[1];
    const open = m.index + m[0].length - 1;
    const body = extractFunctionBody(src, open);
    if (body) out.push({ name, body, offset: open + 1 });
  }
  return out;
}

function auditHooksAfterReturn(file: string, src: string): Finding[] {
  const findings: Finding[] = [];
  for (const { name, body } of findComponentBodies(src)) {
    let depth = 0;
    let earlyReturnLine = -1;
    const lines = body.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      for (const ch of line) {
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
      }
      // Body is extracted without the component's outer braces — top level is depth 0.
      if (depth !== 0) continue;
      if (/^if\s*\(.+\)\s*return\s+(?:null|<|\()/i.test(trimmed) || /^return\s+null\s*;/.test(trimmed)) {
        if (earlyReturnLine < 0) earlyReturnLine = i;
      }
      if (earlyReturnLine >= 0 && i > earlyReturnLine && HOOK_CALL.test(line)) {
        findings.push({
          file: rel(file),
          rule: "hooks-after-return",
          detail: `${name}: hook after early return (line ~${i + 1} in component body)`,
        });
        break;
      }
    }
  }
  return findings;
}

function main() {
  const files = walk(ROOT);
  const findings: Finding[] = [];
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    findings.push(...auditReanimatedEasing(file, src));
    if (file.endsWith(".tsx")) findings.push(...auditHooksAfterReturn(file, src));
  }

  if (findings.length === 0) {
    console.log(`audit-runtime-crash-classes: ok (${files.length} files)`);
    return;
  }

  console.error(`audit-runtime-crash-classes: ${findings.length} finding(s)\n`);
  for (const f of findings) {
    console.error(`  [${f.rule}] ${f.file}\n    ${f.detail}`);
  }
  process.exit(1);
}

main();
