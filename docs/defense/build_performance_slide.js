/**
 * One "School performance & need index" slide in the deck design → _performance_slide.pptx, to be inserted into
 * the manually edited deck with PowerPoint (InsertFromFile) and renumbered with renumber_pptx.py.
 * Weights = the defaults in database/defaults.sql (school_performance_weights / school_need_weights).
 */
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa6");

const C = { gold: "D4B97A", goldDk: "9E7E38", cream: "F4F1E8", muted: "A9BDB3", card: "123F32", card2: "0B2E24", line: "2E5E4E", green: "2F8A68", bg2: "06221A", white: "FFFFFF" };
const HEAD = "Segoe UI Semibold", BODY = "Segoe UI", LIGHT = "Segoe UI Light";
const W = 13.333, H = 7.5;
const ROOT = path.resolve(__dirname, "..", "..");

async function icon(Comp, color = C.gold) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: 256 }));
  return "image/png;base64," + (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
}
const size = (p) => { const b = fs.readFileSync(p); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

async function main() {
  const BG = "image/png;base64," + fs.readFileSync(path.join(__dirname, "en_assets", "bg.png")).toString("base64");
  const eagle = "image/png;base64," + fs.readFileSync(path.join(__dirname, "en_assets", "eagle_big.png")).toString("base64");
  const I = { up: await icon(fa.FaArrowTrendUp), need: await icon(fa.FaHandHoldingHeart) };
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  const s = pres.addSlide();
  s.background = { data: BG };
  const txt = (text, o) => s.addText(text, { fontFace: BODY, color: C.cream, margin: 0, isTextBox: true, valign: "top", ...o });
  // frame (renumber_pptx.py fills in the numbers)
  s.addImage({ data: eagle, x: 12.18, y: 0.32, w: 0.72, h: 0.55 });
  s.addShape(pres.shapes.OVAL, { x: 11.42, y: 0.34, w: 0.58, h: 0.58, fill: { color: C.gold }, line: { color: C.gold } });
  txt("99", { x: 11.42, y: 0.34, w: 0.58, h: 0.58, fontFace: HEAD, fontSize: 16, bold: true, color: C.bg2, align: "center", valign: "middle" });
  txt([{ text: "99 / 99", options: { bold: true } }, { text: "   ·   IMPLEMENTATION" }], { x: 0.6, y: 0.38, w: 8, h: 0.3, fontSize: 11, color: C.gold, charSpacing: 1 });
  txt("School performance and need index", { x: 0.6, y: 0.68, w: 10.6, h: 0.75, fontFace: HEAD, fontSize: 32, valign: "middle" });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - 0.06, w: W, h: 0.06, fill: { color: C.gold, transparency: 85 }, line: { type: "none" } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - 0.06, w: W * 0.8, h: 0.06, fill: { color: C.gold }, line: { type: "none" } });

  const block = (x, y, k, title, sub, rows, barColor) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 6.0, h: 2.45, rectRadius: 0.12, fill: { color: C.card, transparency: 10 }, line: { color: C.line, width: 1 } });
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: y + 0.2, w: 0.6, h: 0.6, fill: { color: C.card2 }, line: { color: C.gold, width: 1.25 } });
    s.addImage({ data: I[k], x: x + 0.35, y: y + 0.35, w: 0.3, h: 0.3 });
    txt([{ text: title, options: { bold: true, color: C.gold, fontSize: 15, breakLine: true } }, { text: sub, options: { color: C.muted, fontSize: 11 } }], { x: x + 0.95, y: y + 0.18, w: 4.9, h: 0.7 });
    rows.forEach(([name, w, how], i) => {
      const ry = y + 1.0 + i * 0.35;
      txt(name, { x: x + 0.25, y: ry, w: 1.55, h: 0.3, fontSize: 11.5, bold: true, valign: "middle" });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 1.85, y: ry + 0.07, w: 1.6, h: 0.17, rectRadius: 0.05, fill: { color: C.card2 }, line: { color: C.line } });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 1.85, y: ry + 0.07, w: 1.6 * w / 0.35, h: 0.17, rectRadius: 0.05, fill: { color: barColor }, line: { type: "none" } });
      txt(w.toFixed(2), { x: x + 3.5, y: ry, w: 0.45, h: 0.3, fontSize: 11, color: C.gold, valign: "middle" });
      txt(how, { x: x + 4.0, y: ry, w: 1.95, h: 0.3, fontSize: 10, color: C.muted, valign: "middle" });
    });
  };
  block(0.6, 1.65, "up", "Performance index  0–100", "higher = better · monthly", [
    ["Attendance", 0.35, "80% → 0 · 100% → 1"], ["Teaching load", 0.30, "executed ÷ required"],
    ["Term scores", 0.20, "average result"], ["Request speed", 0.15, "0 at 2× overdue limit"]], C.gold);
  block(0.6, 4.25, "need", "Need index  0–100", "higher = needs more support", [
    ["Staff shortage", 0.30, "2 open requests → 1"], ["Possible absence", 0.30, "10% → 1"],
    ["Overdue requests", 0.20, "3 → 1"], ["Results decline", 0.20, "10 points → 1"]], C.green);
  // real screen
  const img = path.join(ROOT, "docs", "report", "screenshots", "08_school_ranking.png");
  const { w: iw, h: ih } = size(img);
  const bx = 6.85, by = 1.65, bw = 5.85, bh = 4.2, k = Math.min((bw - 0.3) / iw, (bh - 0.3) / ih);
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: bx, y: by, w: bw, h: bh, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.gold, width: 1 } });
  s.addImage({ path: img, x: bx + (bw - iw * k) / 2, y: by + (bh - ih * k) / 2, w: iw * k, h: ih * k });
  txt("School ranking with each factor's contribution (Arabic UI)", { x: bx, y: by + bh + 0.08, w: bw, h: 0.3, fontSize: 11, color: C.gold, bold: true, align: "center" });
  txt([{ text: "Explained, not automatic: ", options: { bold: true, color: C.gold } },
    { text: "each factor is normalised 0–1 and weighted (weights in settings); a factor with no data is dropped and the rest re-weighted — the explanation says so. Directorate and Ministry only; 7 unit tests.", options: {} }],
    { x: bx, y: by + bh + 0.45, w: bw, h: 1.0, fontSize: 11.5 });
  s.addNotes("[B — 1 min]\n(B) The directorate also needs to compare its schools. [click] The performance index, from zero to a hundred, combines four factors: attendance, teaching load, term scores and how fast the school's requests are decided — attendance weighs most. [click] A separate need index points to schools that need support: staff shortage, possible absence, overdue requests and a decline in results. [click] Every school appears with each factor's contribution, so the ranking is explained. If a factor has no data it is dropped and the weights are re-normalised — and the explanation says so. Only the directorate and the Ministry see it, and it never acts on its own.\n► Transition: Here is what all this looks like in the real interface.");
  await pres.writeFile({ fileName: path.join(__dirname, "_performance_slide.pptx") });
  console.log("saved _performance_slide.pptx");
}
main().catch((e) => { console.error(e); process.exit(1); });
