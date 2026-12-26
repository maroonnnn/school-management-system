/**
 * Codemod: wraps every Arabic UI text in src/ with tr(...) from src/i18n.ts, then writes the list of keys.
 *
 *   node scripts/i18n-wrap.mjs            → wrap new Arabic texts, then list keys missing from src/locales/en.json
 *   node scripts/i18n-wrap.mjs --keys     → only check tr("...") keys against en.json (scripts/i18n-missing.json)
 *
 * Rules: JSX text → {tr("…")}; "…" in a JSX attribute → {tr("…")}; other string / template literals → tr("…")
 * (a template with ${x} becomes tr("… {{v0}} …", { v0: x })). Left alone: comparisons (=== "…"), switch cases,
 * object keys, type literals, strings already inside tr(...), and files listed in SKIP. Idempotent.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const SRC = path.join(ROOT, "src");
const SKIP = new Set(["i18n.ts", "components/LanguageSwitch.tsx"]);
const AR = /[؀-ۿ]/;
const keysOnly = process.argv.includes("--keys");

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === "locales" ? [] : files(p);
    return /\.(tsx?|)$/.test(d.name) && /\.tsx?$/.test(d.name) && !SKIP.has(path.relative(SRC, p).replace(/\\/g, "/")) ? [p] : [];
  });
}

const q = (s) => JSON.stringify(s);
const isTrCall = (n) => n && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "tr";

function insideTr(node) {
  for (let p = node.parent; p; p = p.parent) if (isTrCall(p)) return true;
  return false;
}

function skipLiteral(node) {
  const p = node.parent;
  if (!p) return true;
  if (ts.isLiteralTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p) || ts.isEnumMember(p)) && p.name === node) return true;
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return true;
  if (ts.isCaseClause(p)) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true;
  return insideTr(node);
}

const keys = new Set();

for (const file of files(SRC)) {
  const text = fs.readFileSync(file, "utf8");
  if (!AR.test(text)) continue;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = []; // [start, end, replacement]

  const visit = (node) => {
    if (isTrCall(node)) {
      const a = node.arguments[0];
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) keys.add(a.text);
    }
    if (!keysOnly) {
      if (ts.isJsxText(node) && AR.test(node.text)) {
        const raw = node.getFullText(sf);
        const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
        const body = raw.trim().replace(/\s+/g, " ");
        // JSX drops whitespace-with-newlines at the edges; keep a single space where JSX would keep one
        const keep = (ws) => (ws && !ws.includes("\n") ? ws : "");
        edits.push([node.getFullStart(), node.getEnd(), `${keep(lead)}{tr(${q(body)})}${keep(trail)}`]);
        keys.add(body);
      } else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && AR.test(node.text) && !skipLiteral(node)) {
        const inAttr = ts.isJsxAttribute(node.parent);
        edits.push([node.getStart(sf), node.getEnd(), inAttr ? `{tr(${q(node.text)})}` : `tr(${q(node.text)})`]);
        keys.add(node.text);
      } else if (ts.isTemplateExpression(node) && !insideTr(node)
        && [node.head, ...node.templateSpans.map((s) => s.literal)].some((p) => AR.test(p.text))) {
        let key = node.head.text;
        const vals = [];
        node.templateSpans.forEach((span, i) => {
          key += `{{v${i}}}` + span.literal.text;
          vals.push(`v${i}: ${span.expression.getText(sf)}`);
        });
        edits.push([node.getStart(sf), node.getEnd(), `tr(${q(key)}, { ${vals.join(", ")} })`]);
        keys.add(key);
        return; // the spans are now inside the call text; do not edit them separately
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (keysOnly || !edits.length) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  const existing = /import\s*\{([^}]*)\}\s*from\s*(["'][./]*i18n["'])/.exec(out);
  if (existing && !/\btr\b/.test(existing[1])) {
    out = out.replace(existing[0], `import {${existing[1].replace(/\s*$/, "")}, tr } from ${existing[2]}`);
  } else if (!existing) {
    let rel = path.relative(path.dirname(file), path.join(SRC, "i18n")).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    const imp = `import { tr } from "${rel}";\n`;
    const m = [...out.matchAll(/^import[\s\S]*?;\s*$/gm)].pop();
    out = m ? out.slice(0, m.index + m[0].length) + "\n" + imp + out.slice(m.index + m[0].length).replace(/^\n/, "") : imp + out;
  }
  fs.writeFileSync(file, out);
  console.log(`${path.relative(ROOT, file)}: ${edits.length}`);
}

// Report keys that have no English entry yet (src/locales/en.json is the translation source of truth)
const en = JSON.parse(fs.readFileSync(path.join(SRC, "locales", "en.json"), "utf8"));
const missing = [...keys].filter((k) => !(k in en)).sort();
fs.writeFileSync(path.join(ROOT, "scripts", "i18n-missing.json"), JSON.stringify(missing, null, 1));
console.log(`keys: ${keys.size}, missing English: ${missing.length}${missing.length ? " (scripts/i18n-missing.json)" : ""}`);
