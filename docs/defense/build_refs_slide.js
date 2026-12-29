/**
 * One "References" slide in the v2 deck design, written to _refs_slide.pptx so it can be inserted into the
 * manually edited deck with PowerPoint (InsertFromFile) without rebuilding — and losing — the user's edits.
 * Numbers in brackets are the report's reference numbers; Otsu (1979) is cited in the report's update.
 */
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");

const C = { gold: "D4B97A", cream: "F4F1E8", muted: "A9BDB3", card: "123F32", line: "2E5E4E", bg2: "06221A" };
const HEAD = "Segoe UI Semibold", BODY = "Segoe UI";
const W = 13.333, H = 7.5;

const REFS = [
  ["Context", [
    ["[2]", "A. J. Visscher, “Computer-assisted school information systems,” in Information Technology in Educational Management, Springer, 2001."],
    ["[3]", "H. Abdul-Hamid, Data for Learning: Building a Smart Education Data System, World Bank, 2017."],
    ["[4]", "N. Chaudhury et al., “Missing in action: Teacher and health worker absence,” J. Economic Perspectives, 20(1), 2006."],
  ]],
  ["Existing systems", [
    ["[7]", "PowerSchool Group, PowerSchool Student Information System, feature sheet, 2022."],
    ["[8–10]", "Foradian Technologies, Fedena school and multi-school ERP, n.d.; OS4ED, openSIS Classic 9.3, 2026."],
  ]],
  ["Face recognition", [
    ["[11]", "Y. Zhong et al., “SFace: Sigmoid-constrained hypersphere loss,” IEEE Trans. Image Processing, 30, 2021."],
    ["[12]", "W. Wu, H. Peng and S. Yu, “YuNet: A tiny millisecond-level face detector,” Machine Intelligence Research, 20(5), 2023."],
    ["[—]", "N. Otsu, “A threshold selection method from gray-level histograms,” IEEE Trans. SMC, 9(1), pp. 62–66, 1979."],
    ["[17–18]", "ISO/IEC 30107-3:2023 presentation attack detection; NIST FRVT Part 2: Identification, NISTIR 8271, 2019."],
  ]],
  ["Algorithms", [
    ["[13]", "N. Pillay, “A survey of school timetabling research,” Annals of Operations Research, 218(1), 2014."],
    ["[14]", "V. Chandola, A. Banerjee and V. Kumar, “Anomaly detection: A survey,” ACM Computing Surveys, 41(3), 2009."],
    ["[15]", "OECD / EU JRC, Handbook on Constructing Composite Indicators, OECD Publishing, 2008."],
    ["[16]", "T. Saito and M. Rehmsmeier, “The precision-recall plot is more informative than the ROC plot…,” PLOS ONE, 10(3), 2015."],
  ]],
  ["Security", [
    ["[20]", "D. F. Ferraiolo and D. R. Kuhn, “Role-based access controls,” 15th National Computer Security Conference, 1992."],
    ["[21]", "M. Jones, J. Bradley and N. Sakimura, JSON Web Token (JWT), RFC 7519, IETF, 2015."],
    ["[22–23]", "N. Provos and D. Mazières, bcrypt, USENIX 1999; M. Dworkin, AES-GCM, NIST SP 800-38D, 2007."],
    ["[24]", "OWASP, API1:2023 Broken Object Level Authorization, OWASP API Security Top 10, 2023."],
  ]],
];

async function main() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><radialGradient id="g" cx="78%" cy="18%" r="95%">
    <stop offset="0" stop-color="#14503f"/><stop offset="0.55" stop-color="#0b3328"/><stop offset="1" stop-color="#05190f"/></radialGradient></defs>
    <rect width="1920" height="1080" fill="url(#g)"/><circle cx="1650" cy="120" r="420" fill="none" stroke="#D4B97A" stroke-opacity="0.10" stroke-width="2"/>
    <circle cx="160" cy="1000" r="300" fill="none" stroke="#D4B97A" stroke-opacity="0.08" stroke-width="2"/></svg>`;
  const bgBuf = await sharp(Buffer.from(svg)).png().toBuffer();
  fs.writeFileSync(path.join(__dirname, "en_assets", "bg.png"), bgBuf); // used when the slide is inserted with PowerPoint
  const BG = "image/png;base64," + bgBuf.toString("base64");
  const eagle = "image/png;base64," + fs.readFileSync(path.join(__dirname, "en_assets", "eagle_big.png")).toString("base64");

  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  const s = pres.addSlide();
  s.background = { data: BG };
  const txt = (text, o) => s.addText(text, { fontFace: BODY, color: C.cream, margin: 0, isTextBox: true, valign: "top", ...o });
  // frame (number filled in later by renumber_pptx.py: "NN / TOTAL" header and the badge digits)
  s.addImage({ data: eagle, x: 12.18, y: 0.32, w: 0.72, h: 0.55 });
  s.addShape(pres.shapes.OVAL, { x: 11.42, y: 0.34, w: 0.58, h: 0.58, fill: { color: C.gold }, line: { color: C.gold } });
  txt("99", { x: 11.42, y: 0.34, w: 0.58, h: 0.58, fontFace: HEAD, fontSize: 16, bold: true, color: C.bg2, align: "center", valign: "middle" });
  txt([{ text: "99 / 99", options: { bold: true } }, { text: "   ·   REFERENCES" }], { x: 0.6, y: 0.38, w: 8, h: 0.3, fontSize: 11, color: C.gold, charSpacing: 1 });
  txt("References", { x: 0.6, y: 0.68, w: 10.6, h: 0.75, fontFace: HEAD, fontSize: 32, valign: "middle" });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - 0.06, w: W, h: 0.06, fill: { color: C.gold, transparency: 85 }, line: { type: "none" } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - 0.06, w: W * 0.95, h: 0.06, fill: { color: C.gold }, line: { type: "none" } });

  // two columns: groups 0–2 left, 3–4 right
  const cols = [[0, 1, 2], [3, 4]];
  cols.forEach((groups, ci) => {
    const x = 0.6 + ci * 6.15, w = 5.95;
    let y = 1.6;
    groups.forEach((gi) => {
      const [title, items] = REFS[gi];
      txt(title.toUpperCase(), { x, y, w, h: 0.28, fontSize: 11, bold: true, color: C.gold, charSpacing: 2 });
      y += 0.32;
      items.forEach(([n, t]) => {
        txt([{ text: n + "  ", options: { bold: true, color: C.gold } }, { text: t, options: { color: C.cream } }], { x, y, w, h: 0.42, fontSize: 10 });
        y += 0.42;
      });
      y += 0.12;
    });
  });
  txt("Numbers refer to the reference list of the project report (33 entries); Otsu (1979) supports the threshold calibration added after printing.",
    { x: 0.6, y: 6.95, w: 12.1, h: 0.3, fontSize: 10, italic: true, color: C.muted });
  s.addNotes("[A — 0.5 min]\n(A) These are the main references, grouped by topic: the school-information context, the existing systems we compared, the face models and standards, the algorithms, and the security sources. The full list of 33 references is in the report.");
  await pres.writeFile({ fileName: path.join(__dirname, "_refs_slide.pptx") });
  console.log("saved _refs_slide.pptx");
}
main().catch((e) => { console.error(e); process.exit(1); });
