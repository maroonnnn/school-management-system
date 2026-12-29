/**
 * English defense deck, v2 — story-driven, native drawn diagrams, click animations (added by animate_pptx.py).
 *
 *   cd docs/defense && node build_pptx_en_v2.js && python animate_pptx.py Defense_Presentation_EN_v2.pptx
 *
 * Shapes named "aN_..." appear on click N (all shapes of one N together, with a fade). Unnamed shapes are static.
 * The demo slide keeps an empty video frame: the new demo video is inserted later.
 */
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa6");

const ROOT = path.resolve(__dirname, "..", "..");
const FIG = path.join(ROOT, "docs", "diagrams", "out");
const ASSETS = path.join(__dirname, "en_assets");
const OUT = path.join(__dirname, process.argv[2] || "Defense_Presentation_EN_v2.pptx");

// ---------- design tokens ----------
const C = {
  bg1: "0E3A2E", bg2: "06221A", card: "123F32", card2: "0B2E24", line: "2E5E4E",
  gold: "D4B97A", goldDk: "9E7E38", cream: "F4F1E8", muted: "A9BDB3", green: "2F8A68", greenDk: "1F6B52",
  red: "E0876A", white: "FFFFFF",
};
const HEAD = "Segoe UI Semibold", BODY = "Segoe UI", LIGHT = "Segoe UI Light";
const W = 13.333, H = 7.5;
const TOTAL = 26;
let SLIDE_NO = 1; // the title slide is 1; frame() numbers every following slide

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.title = "Central School Management and Monitoring System";
pres.author = "Abdalrhman Boubes, Lilas Desouki";

// ---------- helpers ----------
async function icon(Comp, color = C.gold, size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size }));
  const buf = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
async function gradientBg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
    <defs><radialGradient id="g" cx="78%" cy="18%" r="95%">
      <stop offset="0" stop-color="#14503f"/><stop offset="0.55" stop-color="#0b3328"/><stop offset="1" stop-color="#05190f"/>
    </radialGradient></defs><rect width="1920" height="1080" fill="url(#g)"/>
    <circle cx="1650" cy="120" r="420" fill="none" stroke="#D4B97A" stroke-opacity="0.10" stroke-width="2"/>
    <circle cx="160" cy="1000" r="300" fill="none" stroke="#D4B97A" stroke-opacity="0.08" stroke-width="2"/>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

let BG;
const I = {}; // icons

function txt(s, text, o) {
  s.addText(text, { fontFace: BODY, color: C.cream, margin: 0, isTextBox: true, valign: "top", ...o });
}
function box(s, x, y, w, h, o = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: o.r ?? 0.12, fill: { color: o.fill ?? C.card, transparency: o.t ?? 10 },
    line: { color: o.line ?? C.line, width: o.lw ?? 1 }, objectName: o.name,
    shadow: o.shadow ? { type: "outer", color: "000000", opacity: 0.35, blur: 8, offset: 3, angle: 90 } : undefined,
  });
}
function iconCircle(s, x, y, d, img, o = {}) {
  s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: o.fill ?? C.card2 }, line: { color: o.line ?? C.gold, width: 1.25 }, objectName: o.name });
  const p = d * 0.26;
  s.addImage({ data: img, x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, objectName: o.name ? o.name + "_i" : undefined });
}
function frame(_n, section, title) {
  const n = ++SLIDE_NO;
  const s = pres.addSlide();
  s.background = { data: BG };
  s.addImage({ data: I.eagle, x: 12.18, y: 0.32, w: 0.72, h: 0.55 });
  s.addShape(pres.shapes.OVAL, { x: 11.42, y: 0.34, w: 0.58, h: 0.58, fill: { color: C.gold }, line: { color: C.gold } });
  txt(s, String(n), { x: 11.42, y: 0.34, w: 0.58, h: 0.58, fontFace: HEAD, fontSize: 16, bold: true, color: C.bg2, align: "center", valign: "middle" });
  txt(s, [{ text: `${String(n).padStart(2, "0")} / ${TOTAL}`, options: { bold: true } }, { text: `   ·   ${section.toUpperCase()}` }],
    { x: 0.6, y: 0.38, w: 8, h: 0.3, fontSize: 11, color: C.gold, charSpacing: 1 });
  txt(s, title, { x: 0.6, y: 0.68, w: 10.6, h: 0.75, fontFace: HEAD, fontSize: 32, color: C.cream, valign: "middle" });
  // progress dots
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - 0.06, w: W, h: 0.06, fill: { color: C.gold, transparency: 85 }, line: { type: "none" } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - 0.06, w: W * n / TOTAL, h: 0.06, fill: { color: C.gold }, line: { type: "none" } });
  return s;
}
function figureCard(s, img, x, y, w, h, name) {
  box(s, x, y, w, h, { fill: C.white, t: 0, line: C.gold, r: 0.08, name, shadow: true });
  const { width, height } = sizeOf(img);
  const pad = 0.15, bw = w - 2 * pad, bh = h - 2 * pad;
  const k = Math.min(bw / width, bh / height);
  const iw = width * k, ih = height * k;
  s.addImage({ path: img, x: x + pad + (bw - iw) / 2, y: y + pad + (bh - ih) / 2, w: iw, h: ih, objectName: name ? name + "_img" : undefined });
}
function sizeOf(p) {
  const b = fs.readFileSync(p); // PNG header
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}
function stat(s, x, y, w, num, label, o = {}) {
  txt(s, num, { x, y, w, h: 0.9, fontFace: LIGHT, fontSize: o.size ?? 54, color: o.color ?? C.gold, align: o.align ?? "left", objectName: o.name });
  txt(s, label, { x, y: y + (o.size ? o.size / 60 : 0.92), w, h: 0.6, fontSize: 14, color: C.muted, align: o.align ?? "left", objectName: o.name ? o.name + "_l" : undefined });
}
function arrow(s, x, y, w, h, o = {}) {
  s.addShape(o.shape ?? pres.shapes.RIGHT_ARROW, { x, y, w, h, fill: { color: o.color ?? C.gold }, line: { type: "none" }, objectName: o.name });
}
function bullets(items, size = 15) {
  return items.map((t, i) => {
    const [h, rest] = Array.isArray(t) ? t : [null, t];
    const runs = [];
    if (h) runs.push({ text: h, options: { bold: true, color: C.gold } });
    runs.push({ text: rest, options: { breakLine: i < items.length - 1 } });
    return runs;
  }).flat().map((r) => ({ ...r, options: { ...r.options, fontSize: size, paraSpaceAfter: 8 } }));
}

async function main() {
  BG = await gradientBg();
  I.eagle = "image/png;base64," + fs.readFileSync(path.join(ASSETS, "eagle_big.png")).toString("base64");
  const ic = {
    school: fa.FaSchool, building: fa.FaBuildingColumns, landmark: fa.FaLandmark, clock: fa.FaClock, paper: fa.FaFileLines,
    hourglass: fa.FaHourglassHalf, eye: fa.FaEyeSlash, user: fa.FaUserCheck, layers: fa.FaLayerGroup, shield: fa.FaShieldHalved,
    lock: fa.FaLock, wifi: fa.FaWifi, scale: fa.FaScaleBalanced, list: fa.FaListCheck, face: fa.FaFaceSmile, cloud: fa.FaCloud,
    db: fa.FaDatabase, server: fa.FaServer, laptop: fa.FaLaptop, mobile: fa.FaMobileScreen, python: fa.FaPython, calendar: fa.FaCalendarDays,
    bolt: fa.FaBolt, chart: fa.FaChartLine, bell: fa.FaBell, magnifier: fa.FaMagnifyingGlassChart, flask: fa.FaFlask, robot: fa.FaRobot,
    check: fa.FaCircleCheck, rotate: fa.FaRotate, key: fa.FaKey, people: fa.FaPeopleGroup, upload: fa.FaArrowUp, download: fa.FaArrowDown,
    sitemap: fa.FaSitemap, star: fa.FaStar, route: fa.FaRoute, fingerprint: fa.FaFingerprint, plug: fa.FaPlug, code: fa.FaCode,
    play: fa.FaCirclePlay, qr: fa.FaQrcode, globe: fa.FaGlobe, gauge: fa.FaGaugeHigh, inbox: fa.FaInbox, ban: fa.FaBan,
  };
  for (const [k, v] of Object.entries(ic)) I[k] = await icon(v);
  I.goldDark = {};
  for (const k of ["school", "building", "landmark"]) I.goldDark[k] = await icon(ic[k], C.bg2);

  // =================================================================== 1 Title
  {
    const s = pres.addSlide();
    s.background = { data: BG };
    s.addShape(pres.shapes.OVAL, { x: 4.67, y: 0.4, w: 4, h: 4, fill: { color: C.gold, transparency: 94 }, line: { color: C.gold, transparency: 70, width: 1 } });
    s.addImage({ data: I.eagle, x: 5.47, y: 0.85, w: 2.4, h: 1.85 });
    txt(s, "SYRIAN ARAB REPUBLIC  ·  MINISTRY OF EDUCATION", { x: 0, y: 3.0, w: W, h: 0.35, fontSize: 12, color: C.gold, align: "center", charSpacing: 3 });
    txt(s, "Central School Management\nand Monitoring System", { x: 0.5, y: 3.4, w: W - 1, h: 1.55, fontFace: HEAD, fontSize: 40, align: "center", valign: "middle" });
    txt(s, "One platform from the classroom to the Ministry — decisions on live, trustworthy data", { x: 1, y: 5.0, w: W - 2, h: 0.45, fontSize: 17, color: C.muted, align: "center", italic: true });
    txt(s, [{ text: "Abdalrhman Boubes  ·  Lilas Desouki", options: { bold: true, color: C.cream, breakLine: true } },
      { text: "Supervised by Dr. Mustapha Dakkak and Eng. Faris Daddoush  ·  Graduation Project  ·  January 2027", options: { color: C.muted, fontSize: 12 } }],
      { x: 1, y: 5.85, w: W - 2, h: 0.8, fontSize: 15, align: "center" });
    s.addNotes("[A + B — 0.5 min]\n(A) Good morning, members of the committee. I am Abdalrhman Boubes, and this is my colleague Lilas Desouki. We are going to show you the Central School Management and Monitoring System, supervised by Dr. Mustapha Dakkak and Eng. Faris Daddoush.\n(B) But before any technology, let us start with a normal morning in a Syrian school.");
  }

  // =================================================================== 2 Story opening
  {
    const s = frame(2, "The story", "8:15 AM — a normal school morning");
    const cols = [
      ["school", "The school", "The principal fills a paper attendance register. Who arrived late? Who never came? Nobody can check it later."],
      ["building", "The directorate", "Waits for monthly sheets from dozens of schools — typed again by hand, weeks late."],
      ["landmark", "The Ministry", "Decides on last month's numbers, with no way to compare schools or see patterns."],
    ];
    cols.forEach(([k, h, t], i) => {
      const x = 0.6 + i * 4.1;
      box(s, x, 1.75, 3.85, 3.6, { name: `a${i + 1}_card` });
      iconCircle(s, x + 0.3, 2.05, 0.95, I[k], { name: `a${i + 1}_ic` });
      txt(s, h, { x: x + 0.3, y: 3.15, w: 3.3, h: 0.5, fontFace: HEAD, fontSize: 21, color: C.gold, objectName: `a${i + 1}_h` });
      txt(s, t, { x: x + 0.3, y: 3.7, w: 3.3, h: 1.5, fontSize: 15, objectName: `a${i + 1}_t` });
      if (i < 2) arrow(s, x + 3.88, 3.35, 0.2, 0.35, { name: `a${i + 2}_arr` });
    });
    txt(s, "Three levels. The same children. No shared truth.", { x: 0.6, y: 5.75, w: 12, h: 0.6, fontFace: LIGHT, fontSize: 26, color: C.cream, objectName: "a4_line" });
    s.addNotes("[A — 1 min]\n(A) It is 8:15 in the morning. In the school, the principal fills a paper register: who came, who was late. Nobody can verify it afterwards. [click]\nAt the directorate, someone waits for monthly sheets from dozens of schools, and types them again by hand — weeks later. [click]\nAt the Ministry, decisions are taken on last month's numbers, without any way to compare schools or notice a pattern. [click]\nThree levels of administration, caring for the same children — and no shared truth.\n► Transition: So what exactly is broken?");
  }

  // =================================================================== 3 Problem
  {
    const s = frame(3, "The problem", "Four problems behind that morning");
    const p = [
      ["layers", "Scattered data", "Attendance, teaching load and requests live in separate papers and files."],
      ["hourglass", "Late information", "Figures reach decision makers weeks after the moment to act."],
      ["fingerprint", "Hard to verify", "Manual attendance allows mistakes and manipulation, with no audit trail."],
      ["chart", "No indicators", "No common measure to compare schools or warn about unusual patterns."],
    ];
    p.forEach(([k, h, t], i) => {
      const x = 0.6 + (i % 2) * 6.15, y = 1.75 + Math.floor(i / 2) * 2.15;
      box(s, x, y, 5.95, 1.9, { name: `a${i + 1}_c` });
      iconCircle(s, x + 0.3, y + 0.45, 1.0, I[k], { name: `a${i + 1}_i` });
      txt(s, h, { x: x + 1.55, y: y + 0.35, w: 4.2, h: 0.45, fontFace: HEAD, fontSize: 20, color: C.gold, objectName: `a${i + 1}_h` });
      txt(s, t, { x: x + 1.55, y: y + 0.85, w: 4.2, h: 0.9, fontSize: 15, objectName: `a${i + 1}_t` });
    });
    txt(s, [{ text: "What if ", options: { color: C.cream } }, { text: "every level saw the same live data — each only what it is responsible for?", options: { color: C.gold } }],
      { x: 0.6, y: 6.2, w: 12.1, h: 0.6, fontFace: LIGHT, fontSize: 22, objectName: "a5_q" });
    s.addNotes("[A — 1 min]\n(A) Behind that morning there are four problems. [click] The data is scattered across papers and files. [click] The information is late. [click] Attendance is hard to verify and leaves no trail. [click] And there are no shared indicators.\n[click] So we asked one question: what if every level saw the same live data — but each level only what it is responsible for?\n► Transition: That question became our system.");
  }

  // =================================================================== 4 Our answer + related work
  {
    const s = frame(4, "Our answer", "One platform, three levels, six roles");
    const levels = [["landmark", "Ministry", "aggregated indicators"], ["building", "Directorates", "their schools only"], ["school", "Schools", "staff, students, timetables"]];
    levels.forEach(([k, h, t], i) => {
      const y = 1.8 + i * 1.18;
      box(s, 0.6, y, 5.2, 1.0, { name: `a1_l${i}` });
      iconCircle(s, 0.8, y + 0.15, 0.7, I[k], { name: `a1_li${i}` });
      txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { color: C.muted, fontSize: 13 } }],
        { x: 1.7, y: y + 0.17, w: 3.9, h: 0.7, fontSize: 17, objectName: `a1_lt${i}` });
    });
    txt(s, bullets([
      ["Face attendance ", "with liveness — also offline"],
      ["Timetables & teaching load ", "with an automatic assistant"],
      ["Requests & circulars ", "with an explained priority"],
      ["Results & promotion ", "with directorate approval"],
      ["Analytics ", "— every number with its reason"],
    ], 15), { x: 0.6, y: 5.45, w: 5.4, h: 1.8, objectName: "a2_feat" });
    // comparison — drawn as a matrix: a highlighted "Ours" column, one row per question, a mark + short answer per cell
    txt(s, "How it differs from existing systems", { x: 6.3, y: 1.7, w: 6.4, h: 0.4, fontFace: HEAD, fontSize: 17, color: C.gold, objectName: "a3_ct" });
    const colX = [6.3, 8.2, 9.75, 11.1], colW = [1.85, 1.5, 1.3, 1.6];
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: colX[3] - 0.05, y: 2.15, w: colW[3] + 0.1, h: 3.4, rectRadius: 0.1, fill: { color: C.gold, transparency: 82 }, line: { color: C.gold, width: 1.5 }, objectName: "a3_oc" });
    [["", 0], ["PowerSchool", 1], ["Fedena\nopenSIS", 2], ["Our system", 3]].forEach(([h, j]) =>
      txt(s, h, { x: colX[j], y: 2.2, w: colW[j], h: 0.55, fontFace: HEAD, fontSize: 13, color: j === 3 ? C.gold : C.cream, align: "center", valign: "middle", objectName: "a3_h" + j }));
    const MARK = { yes: ["●", C.gold], part: ["◐", C.muted], no: ["○", C.muted] };
    const cmp = [["fingerprint", "How is attendance taken?", ["part", "staff enter codes"], ["no", "typed by hand"], ["yes", "face + liveness, offline"]],
      ["calendar", "Is the timetable built for you?", ["part", "scheduling tools"], ["part", "manual entry"], ["yes", "automatic assistant"]],
      ["sitemap", "Does each level see only its scope?", ["no", "not specified"], ["part", "per role only"], ["yes", "Ministry → school"]],
      ["scale", "Are decisions explained?", ["part", "reports"], ["part", "reports"], ["yes", "priority & alerts with reasons"]]];
    cmp.forEach(([k, q, ...cells], i) => {
      const y = 2.8 + i * 0.68;
      s.addShape(pres.shapes.LINE, { x: 6.3, y, w: 6.4, h: 0, line: { color: C.line, width: 0.75 }, objectName: `a3_r${i}` });
      s.addImage({ data: I[k], x: 6.32, y: y + 0.17, w: 0.3, h: 0.3, objectName: `a3_ri${i}` });
      txt(s, q, { x: 6.7, y: y + 0.04, w: 1.45, h: 0.6, fontSize: 11.5, bold: true, valign: "middle", objectName: `a3_rq${i}` });
      cells.forEach(([m, t], j) => {
        const [sym, col] = MARK[m];
        txt(s, [{ text: sym + "  ", options: { color: col, fontSize: 14 } }, { text: t, options: { color: j === 2 ? C.cream : C.muted, bold: j === 2, fontSize: j === 2 ? 12 : 11.5 } }],
          { x: colX[j + 1] + 0.08, y: y + 0.04, w: colW[j + 1] - 0.12, h: 0.6, valign: "middle", objectName: `a3_c${i}${j}` });
      });
    });
    txt(s, "●  strong    ◐  partial    ○  not offered  —  from public documentation", { x: 6.3, y: 5.62, w: 6.4, h: 0.3, fontSize: 10.5, color: C.muted, italic: true, objectName: "a3_n" });
    txt(s, [{ text: "Our added value: ", options: { bold: true, color: C.gold } }, { text: "attendance is linked to the approved timetable, and every conclusion — a day's status, a priority, an alert — comes with its reason.", options: {} }],
      { x: 6.3, y: 6.05, w: 6.4, h: 1.0, fontSize: 14, objectName: "a4_v" });
    s.addNotes("[A — 1.5 min]\n(A) Our answer is one web platform with one database for the three levels. [click] It covers attendance by face — even offline — timetables, requests, results and analytics.\n[click] We compared it with PowerSchool and the open-source Fedena and openSIS, from their documentation. They are strong school information systems, but attendance is entered by staff and they give reports rather than explained decisions.\n[click] Our added value: attendance events are linked to the approved timetable, and every conclusion the system makes comes with its reason.\n► Transition: How did we build it?");
  }

  // =================================================================== 5 Methodology
  {
    const s = frame(5, "Method", "Iterative and incremental — four cycles");
    const cyc = [["layers", "Foundation", "Accounts, roles, scopes, schools, staff, students"],
      ["calendar", "Working time", "Timetables, daily attendance, corrections, load"],
      ["face", "Transactions", "Face, offline capture, requests, circulars"],
      ["chart", "Decision support", "Reports, assistant, promotion, analytics"]];
    s.addShape(pres.shapes.LINE, { x: 1.2, y: 2.75, w: 10.9, h: 0, line: { color: C.gold, width: 2, dashType: "dash" } });
    cyc.forEach(([k, h, t], i) => {
      const x = 0.6 + i * 3.15;
      iconCircle(s, x + 0.95, 2.1, 1.3, I[k], { fill: C.bg2, name: `a${i + 1}_ic` });
      txt(s, `CYCLE ${i + 1}`, { x, y: 3.55, w: 3.2, h: 0.3, fontSize: 12, color: C.gold, align: "center", bold: true, charSpacing: 2, objectName: `a${i + 1}_n` });
      txt(s, h, { x, y: 3.85, w: 3.2, h: 0.45, fontFace: HEAD, fontSize: 20, align: "center", objectName: `a${i + 1}_h` });
      txt(s, t, { x: x + 0.2, y: 4.35, w: 2.8, h: 0.9, fontSize: 14, color: C.muted, align: "center", objectName: `a${i + 1}_t` });
    });
    box(s, 0.6, 5.55, 12.1, 1.3, { name: "a5_why" });
    txt(s, [{ text: "Why iterative?  ", options: { bold: true, color: C.gold } },
      { text: "Requirements changed while we worked — permanent vs. contract teachers changed the load rules, and moving account creation to the directorate changed the workflow. Each cycle ended with working software, reviewed with our supervisors before the next.", options: {} }],
      { x: 0.9, y: 5.72, w: 11.5, h: 1.0, fontSize: 15, objectName: "a5_whyt" });
    s.addNotes("[B — 1 min]\n(B) We worked in four one-week cycles. Each cycle went through analysis, design, implementation and testing, and ended with something that works. [click] First the foundation — accounts, roles and data. [click] Then working time: timetables, attendance and teaching load. [click] Then transactions: face recognition, offline capture, requests and circulars. [click] And finally decision support: reports, the timetable assistant, promotion and analytics.\n[click] We chose this because the requirements really changed on the way, and short cycles let us absorb those changes and our supervisors' feedback.\n► Transition: These are the requirements we built.");
  }

  // =================================================================== 6 Requirements
  {
    const s = frame(6, "Requirements", "What it does — and how we made it trustworthy");
    txt(s, "FUNCTIONAL", { x: 0.6, y: 1.7, w: 5, h: 0.35, fontSize: 13, bold: true, color: C.gold, charSpacing: 2, objectName: "a1_fh" });
    const fr = [["face", "Face attendance", "with liveness"], ["list", "Daily status", "with a written reason"],
      ["calendar", "Teaching load", "and timetables"], ["bolt", "Timetable", "assistant"],
      ["inbox", "Requests", "life cycle + priority"], ["bell", "Circulars", "open / acknowledge"],
      ["star", "Results", "and promotion"], ["chart", "Reports", "Excel, PDF, dashboards"]];
    fr.forEach(([k, h, t], i) => {
      const x = 0.6 + (i % 2) * 2.4, y = 2.15 + Math.floor(i / 2) * 1.2;
      box(s, x, y, 2.25, 1.08, { name: `a1_fc${i}` });
      iconCircle(s, x + 0.14, y + 0.24, 0.6, I[k], { name: `a1_fi${i}` });
      txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { fontSize: 11.5, color: C.cream } }],
        { x: x + 0.86, y: y + 0.12, w: 1.32, h: 0.86, fontSize: 13.5, valign: "middle", objectName: `a1_ft${i}` });
    });
    txt(s, "NON-FUNCTIONAL  →  HOW WE ACHIEVED IT", { x: 5.6, y: 1.7, w: 7, h: 0.35, fontSize: 13, bold: true, color: C.gold, charSpacing: 2, objectName: "a2_nh" });
    const nfr = [["shield", "Security", "6 roles; scope checked on every API call; 30-min session; lock after 5 failed logins"],
      ["lock", "Privacy", "No face images kept — only an AES-256-GCM vector; every personal view audited"],
      ["db", "Integrity", "Raw attendance events cannot be edited or deleted (database triggers)"],
      ["wifi", "Availability", "Offline kiosk: signed challenges for 72 h, encrypted queue, sync on reconnect"],
      ["scale", "Explainability", "Every status, priority and alert shows the numbers behind it"]];
    nfr.forEach(([k, h, t], i) => {
      const y = 2.15 + i * 0.97;
      box(s, 5.6, y, 7.1, 0.85, { name: `a${i + 2}_n${i}` });
      iconCircle(s, 5.75, y + 0.12, 0.6, I[k], { name: `a${i + 2}_ni${i}` });
      txt(s, [{ text: h + "   ", options: { bold: true, color: C.gold } }, { text: t, options: {} }], { x: 6.5, y: y + 0.1, w: 6.05, h: 0.68, fontSize: 13.5, valign: "middle", objectName: `a${i + 2}_nt${i}` });
    });
    s.addNotes("[A — 1.5 min]\n(A) On the left, what the system does — the full list is in the report. On the right, the non-functional requirements, and for each one how we achieved it — because that is what you will ask about. [click] Security: six roles, and the scope is checked on every API call, not only in the interface. [click] Privacy: we never keep face images, only an encrypted vector. [click] Integrity: raw attendance events are protected by database triggers. [click] Availability: the attendance device keeps working without internet. [click] Explainability: every number the system produces shows its reason.\n► Transition: The most important design decision is the hierarchy.");
  }

  // =================================================================== User stories (two slides, every role)
  const storySlide = (section, title, groups, notes) => {
    const s = frame(0, section, title);
    const rowH = 0.4, gap = 0.16;
    let y = 1.65;
    groups.forEach(([k, role, items], gi) => {
      const h = Math.max(0.8, items.length * rowH + 0.12);
      const top = y + (h - items.length * rowH) / 2;
      box(s, 0.6, y, 12.1, h, { name: `a${gi + 1}_g` });
      iconCircle(s, 0.75, y + (h - 0.6) / 2, 0.6, I[k], { name: `a${gi + 1}_gi` });
      txt(s, role, { x: 1.45, y, w: 1.75, h, fontFace: HEAD, fontSize: 14, color: C.gold, valign: "middle", objectName: `a${gi + 1}_gr` });
      items.forEach(([want, why], i) => {
        txt(s, [{ text: "I want to " + want, options: { color: C.cream } }, { text: "   →  so that " + why, options: { color: C.muted, italic: true } }],
          { x: 3.45, y: top + i * rowH, w: 9.15, h: rowH, fontSize: 12.5, valign: "middle", objectName: `a${gi + 1}_s${i}` });
      });
      y += h + gap;
    });
    s.addNotes(notes);
  };
  storySlide("Analysis", "User stories — the school", [
    ["user", "Teacher", [["see my timetable, weekly load and attendance", "I know what is left this week"],
      ["enter and submit my students' term scores", "the supervisor can review them"],
      ["send exam papers to the principal only", "they stay confidential"]]],
    ["star", "Supervisor", [["review submitted scores and correct them with a reason", "marks are fair and traceable"]]],
    ["school", "Principal", [["enrol staff faces and run the attendance kiosk — even offline", "attendance is verified without paper"],
      ["review each day's status and approve corrections", "every day has the right status and its reason"],
      ["generate and approve a timetable draft", "the week is built in seconds, not days"],
      ["raise requests to the directorate and follow them", "the school's needs are tracked to the end"],
      ["review year results, add exceptions and run promotion", "every student lands in next year's section"]]],
    ["key", "Deputy", [["act for the principal only when delegated", "the school keeps running while the principal is away"]]],
  ], "[B — 1.5 min]\n(B) We analysed the system through user stories — every role, what it wants and why. First the school. [click] The teacher wants their own timetable, load and attendance, to submit term scores, and to send exam papers only to the principal. [click] The supervisor reviews and corrects scores — always with a reason. [click] The principal runs attendance by face, even offline; reviews each day; generates the timetable; raises requests; and runs end-of-year promotion. [click] And the deputy acts for the principal only when delegated.\n► Transition: Above the school, the directorate and the Ministry.");
  storySlide("Analysis", "User stories — the directorate and the Ministry", [
    ["building", "Director of\neducation", [["see school requests ranked with reasons and route them", "the most urgent is handled first"],
      ["compare my schools and see attendance alerts with evidence", "I act before problems grow"],
      ["approve or return each school's year results", "promotion runs only on checked results"],
      ["create the school accounts and forward ministry circulars", "access and information stay under control"],
      ["calibrate the face threshold from real scores (Otsu)", "the threshold is justified by data"]]],
    ["route", "Department head", [["handle only the requests routed to my department", "I focus on my own work"]]],
    ["landmark", "Ministry", [["compare directorates on live aggregated indicators", "decisions use today's data — without names"],
      ["send circulars and know who opened and acknowledged them", "decisions really reach the schools"],
      ["decide on directorate requests and create directorate accounts", "each directorate gets what it needs"]]],
  ], "[B — 1 min]\n(B) [click] The director of education wants requests ranked with reasons, to compare schools and see alerts with evidence, to approve year results, to manage school accounts and circulars, and to calibrate the face threshold from real data. [click] A department head only handles the requests routed to their department. [click] And the Ministry wants live aggregated indicators without names, to know that its circulars were read, and to decide on directorate requests.\n► Transition: All these stories depend on one thing — each level seeing exactly its own data.");

  // =================================================================== 7 Hierarchy
  {
    const s = frame(7, "Analysis", "Who sends what to whom");
    // pyramid tiers
    const tiers = [
      { y: 1.75, w: 3.4, label: "MINISTRY", roles: ["Ministry admin"], k: "landmark", step: 3 },
      { y: 3.15, w: 5.0, label: "DIRECTORATE", roles: ["Director & deputy", "Department heads"], k: "building", step: 2 },
      { y: 4.55, w: 6.6, label: "SCHOOL", roles: ["Principal", "Supervisor", "Teacher", "Deputy*"], k: "school", step: 1 },
    ];
    const cx = 4.15;
    tiers.forEach((t) => {
      const x = cx - t.w / 2;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: t.y, w: t.w, h: 1.15, rectRadius: 0.1, fill: { color: C.gold, transparency: t.step === 3 ? 0 : t.step === 2 ? 15 : 30 }, line: { type: "none" }, objectName: `a${t.step}_t` });
      s.addImage({ data: I.goldDark[t.k], x: x + 0.2, y: t.y + 0.15, w: 0.4, h: 0.4, objectName: `a${t.step}_ti` });
      txt(s, t.label, { x: x + 0.7, y: t.y + 0.15, w: t.w - 0.9, h: 0.4, fontFace: HEAD, fontSize: 15, color: C.bg2, charSpacing: 2, objectName: `a${t.step}_tl` });
      txt(s, t.roles.join("   ·   "), { x: x + 0.2, y: t.y + 0.62, w: t.w - 0.4, h: 0.4, fontSize: 13, color: C.bg2, bold: true, objectName: `a${t.step}_tr` });
    });
    // flows
    arrow(s, 0.3, 2.35, 0.36, 3.2, { shape: pres.shapes.UP_ARROW, color: C.green, name: "a4_up" });
    txt(s, "data &\nrequests", { x: 0.05, y: 1.65, w: 0.9, h: 0.6, fontSize: 10.5, color: C.green, bold: true, align: "center", objectName: "a4_upl" });
    arrow(s, 7.72, 2.35, 0.36, 3.2, { shape: pres.shapes.DOWN_ARROW, color: C.cream, name: "a4_dn" });
    txt(s, "circulars", { x: 7.45, y: 1.85, w: 0.9, h: 0.4, fontSize: 10.5, color: C.cream, bold: true, align: "center", objectName: "a4_dnl" });
    txt(s, [{ text: "Teacher → Supervisor: ", options: { bold: true, color: C.gold } }, { text: "term results     ", options: {} },
      { text: "Teacher → Principal: ", options: { bold: true, color: C.gold } }, { text: "confidential exam papers", options: {} }],
    { x: 0.7, y: 5.9, w: 7.2, h: 0.4, fontSize: 13, objectName: "a4_tp" });
    txt(s, "* the deputy acts only with the principal's delegation", { x: 0.7, y: 6.3, w: 7.2, h: 0.3, fontSize: 11, color: C.muted, italic: true, objectName: "a4_dp" });
    // who sees what
    const sees = [["landmark", "The Ministry sees", "Aggregated indicators per directorate. No names, no alert lists, no school ranking."],
      ["building", "A directorate sees", "Only its own schools. A department head sees only requests routed to their department."],
      ["school", "The school sees", "Principal: the whole school. Teacher: only their own timetable, load and attendance."]];
    sees.forEach(([k, h, t], i) => {
      const y = 1.75 + i * 1.6;
      box(s, 8.4, y, 4.3, 1.45, { name: `a5_s${i}` });
      iconCircle(s, 8.55, y + 0.2, 0.6, I[k], { name: `a5_si${i}` });
      txt(s, h, { x: 9.3, y: y + 0.18, w: 3.3, h: 0.35, fontFace: HEAD, fontSize: 15, color: C.gold, objectName: `a5_sh${i}` });
      txt(s, t, { x: 9.3, y: y + 0.55, w: 3.3, h: 0.85, fontSize: 12.5, objectName: `a5_st${i}` });
    });
    s.addNotes("[A — 1.5 min] THE KEY SLIDE\n(A) This is the most important idea in the system. [click] It starts at the school: the principal, the supervisor, the teacher, and the deputy only when delegated. [click] Above it, the directorate: the director and the department heads. [click] At the top, the Ministry.\n[click] Data and requests flow up, circulars flow down, and nobody skips a level. A teacher never sends anything to the directorate: the teacher submits term results to the supervisor, and confidential exam papers only to the principal. The principal sends the school's requests to the directorate; the directorate sends its own requests and aggregated indicators to the Ministry.\n[click] And permissions follow the same shape: the Ministry sees numbers but never names, a directorate sees only its schools, and a teacher sees only themselves — enforced on the server for every request.\n► Transition: The use case diagram shows the same roles.");
  }

  // =================================================================== 8 Use cases
  {
    const s = frame(8, "Analysis", "Use case diagram — school level");
    figureCard(s, path.join(FIG, "fig_use_case_school_management.png"), 0.6, 1.65, 8.1, 5.3, "a1_uc");
    const actors = [["Ministry", "indicators, directorate accounts, circulars, directorate requests"],
      ["Directorate", "school accounts, request review & routing, approve promotion"],
      ["Principal", "staff, timetable, attendance, face enrolment, promotion"],
      ["Supervisor", "reviews and corrects term results"],
      ["Teacher", "own timetable, load, attendance; submits results"]];
    actors.forEach(([h, t], i) => {
      const y = 1.7 + i * 1.04;
      box(s, 8.95, y, 3.75, 0.92, { name: `a2_a${i}` });
      txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { fontSize: 12 } }],
        { x: 9.1, y: y + 0.08, w: 3.5, h: 0.8, fontSize: 14, objectName: `a2_at${i}` });
    });
    s.addNotes("[B — 1 min]\n(B) This is the use case diagram at school level: the principal manages staff, timetables, attendance, face enrolment and promotion; the deputy works within the delegation. [click] On the right, a summary of every actor. The Ministry and directorate diagrams are in the appendix.\n► Transition: Now, how is it built?");
  }

  // =================================================================== 9 Architecture (drawn)
  {
    const s = frame(9, "Design", "System architecture");
    const node = (x, y, w, h, k, title, lines, name) => {
      box(s, x, y, w, h, { name, shadow: true });
      iconCircle(s, x + 0.25, y + 0.25, 0.75, I[k], { name: name + "_c" });
      txt(s, title, { x: x + 1.15, y: y + 0.28, w: w - 1.3, h: 0.4, fontFace: HEAD, fontSize: 18, color: C.gold, objectName: name + "_h" });
      txt(s, lines, { x: x + 1.15, y: y + 0.72, w: w - 1.3, h: h - 0.85, fontSize: 13, color: C.cream, objectName: name + "_t" });
    };
    node(0.6, 2.0, 3.6, 2.0, "laptop", "Client", "React 19 + TypeScript\nArabic / English\nInstallable PWA kiosk", "a1_cl");
    arrow(s, 4.3, 2.75, 0.75, 0.45, { name: "a2_ar1" });
    txt(s, "HTTPS · JWT", { x: 4.1, y: 2.35, w: 1.2, h: 0.3, fontSize: 11, color: C.gold, align: "center", objectName: "a2_ar1l" });
    node(5.15, 2.0, 3.6, 2.0, "server", "API server", "Node.js + Express 5\nrole + scope check on every route\naudit log", "a2_api");
    arrow(s, 8.85, 2.75, 0.75, 0.45, { name: "a3_ar2" });
    txt(s, "SQL", { x: 8.65, y: 2.35, w: 1.2, h: 0.3, fontSize: 11, color: C.gold, align: "center", objectName: "a3_ar2l" });
    node(9.7, 2.0, 3.0, 2.0, "db", "PostgreSQL", "50 tables, 110 FKs\nrules in triggers", "a3_db");
    arrow(s, 6.72, 4.1, 0.45, 0.6, { shape: pres.shapes.DOWN_ARROW, name: "a4_ar3" });
    node(5.15, 4.8, 3.6, 1.75, "python", "Face service", "Python · OpenCV YuNet + SFace\nisolated, keeps no image", "a4_fs");
    box(s, 0.6, 4.8, 4.2, 1.75, { fill: C.card2, name: "a5_br" });
    txt(s, [{ text: "Or in the browser  ", options: { bold: true, color: C.gold, breakLine: true } },
      { text: "face-api computes the vector on the device — the cloud deployment needs no Python and no image ever leaves the device.", options: { fontSize: 13 } }],
    { x: 0.85, y: 5.0, w: 3.8, h: 1.4, fontSize: 15, objectName: "a5_brt" });
    box(s, 9.1, 4.8, 3.6, 1.75, { fill: C.card2, name: "a6_cf" });
    iconCircle(s, 9.3, 5.05, 0.65, I.cloud, { name: "a6_cfi" });
    txt(s, [{ text: "Deployed", options: { bold: true, color: C.gold, breakLine: true } }, { text: "Cloudflare + Neon PostgreSQL — public HTTPS link, works on a phone", options: { fontSize: 12.5 } }],
      { x: 10.1, y: 5.0, w: 2.5, h: 1.45, fontSize: 15, objectName: "a6_cft" });
    s.addNotes("[A — 1 min]\n(A) [click] The client is React with TypeScript, in Arabic and English, and the attendance kiosk installs as a progressive web app. [click] Every request goes to an Express API that checks the token, the role and the scope on every route, and writes the audit log. [click] Data lives in PostgreSQL: fifty tables, and critical rules — like 'raw attendance can never be edited' — are enforced by triggers inside the database. [click] Face recognition runs in a separate Python service with OpenCV, so it can be replaced or scaled alone. [click] In the cloud deployment the browser computes the face vector itself, so no image ever leaves the device. [click] And the system is deployed on Cloudflare with Neon PostgreSQL — you can open it on your phone at the end.\n► Transition: Inside the server, these are the main classes.");
  }

  // =================================================================== 10 Class diagram
  {
    const s = frame(10, "Design", "Class diagram");
    figureCard(s, path.join(FIG, "fig_class_diagram.png"), 0.6, 1.6, 5.6, 5.45, "a1_cd");
    const pts = [["EmployeeAssignment is the hub", "an employee works at a school through it; teaching, timetables and attendance hang on it."],
      ["TeacherProfile decides the load", "permanent: 22 / 21 / 19 by years of service; contract: assigned hours, possibly across schools."],
      ["AttendanceEvent is immutable", "a mistake is fixed by a separate correction, approved by someone else."],
      ["priority() is computed, never stored", "so it always reflects the current situation."],
      ["ResultSheet and PromotionDecision", "follow submit → review → approve."]];
    pts.forEach(([h, t], i) => {
      const y = 1.65 + i * 1.08;
      iconCircle(s, 6.55, y + 0.12, 0.62, I.check, { name: `a${i + 2}_pi` });
      txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { fontSize: 13 } }], { x: 7.35, y, w: 5.35, h: 1.0, fontSize: 15, objectName: `a${i + 2}_pt` });
    });
    s.addNotes("[B — 1 min]\n(B) The class diagram shows the main domain classes. [click] The key one is EmployeeAssignment: it links an employee to a school, and a contract teacher can have more than one. [click] TeacherProfile decides the required load. [click] An attendance event is raw and can never change; mistakes are fixed by a separate, approved correction. [click] A request's priority is a method computed when it is displayed. [click] And results and promotion follow submit, review, approve.\n► Transition: The same structure as tables is the ERD.");
  }

  // =================================================================== 11 ERD
  {
    const s = frame(11, "Design", "Entity-relationship diagram — the core");
    figureCard(s, path.join(FIG, "fig_core_erd.png"), 0.6, 1.6, 8.6, 5.45, "a1_erd");
    stat(s, 9.6, 1.75, 3.1, "50", "tables in 7 groups", { name: "a2_s1" });
    stat(s, 9.6, 3.35, 3.1, "110", "foreign keys", { name: "a2_s2" });
    txt(s, bullets(["Immutable attendance events", "One active assignment per school", "A teacher can't be in two places — even across schools"], 13.5),
      { x: 9.6, y: 4.95, w: 3.1, h: 2.0, objectName: "a3_r" });
    s.addNotes("[A — 1 min]\n(A) Here is the core of the database: the organisation from ministries to schools, staff and assignments, classes and students, timetables, attendance, requests and results. [click] In total fifty tables and one hundred and ten foreign keys; the full ERD in nine parts is in the appendix. [click] And important rules live in the database itself, not only in code.\n► Transition: Now the implementation, starting with the hardest flow.");
  }

  // =================================================================== Sequence diagrams
  {
    const s = frame(0, "Design", "Sequence diagram — face check-in");
    figureCard(s, path.join(FIG, "fig_face_sequence.png"), 0.6, 1.6, 8.9, 5.45, "a1_sq");
    const pts = [["Signed challenge", "the API signs two random head turns (90 s)"], ["Two engines", "Python service — or face-api in the browser"],
      ["Images destroyed", "only the 128-value vector travels on"], ["Encrypted gallery", "AES-256-GCM vectors of this school only"], ["IN or OUT", "decided from the last movement of the day"]];
    pts.forEach(([h, t], i) => txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { fontSize: 12.5 } }],
      { x: 9.8, y: 1.7 + i * 1.07, w: 2.9, h: 0.95, fontSize: 14.5, objectName: `a${i + 2}_p` }));
    s.addNotes("[A — 1 min]\n(A) This sequence diagram shows the check-in from the device to the database. [click] The device asks the API for a challenge, which comes back signed and valid for ninety seconds. [click] The frames go either to the Python face service or are processed by face-api inside the browser. [click] Either way only the vector continues — the images are destroyed. [click] The API loads the encrypted vectors of this school only and compares them. [click] And it decides check-in or check-out from the employee's last movement that day.\n► Transition: And the same flow when the internet is down.");
  }
  {
    const s = frame(0, "Design", "Sequence diagram — offline capture and sync");
    figureCard(s, path.join(FIG, "fig_offline_sync.png"), 0.6, 1.6, 8.9, 5.45, "a1_sq");
    const pts = [["Before the outage", "150 signed one-time challenges stored on the device"], ["During", "capture + liveness locally; encrypted vector queued"],
      ["After", "sync in time order with a unique client id"], ["Server checks", "signature, nonce used once, time window, clock drift"], ["Doubtful?", "goes to the principal's review queue"]];
    pts.forEach(([h, t], i) => txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { fontSize: 12.5 } }],
      { x: 9.8, y: 1.7 + i * 1.07, w: 2.9, h: 0.95, fontSize: 14.5, objectName: `a${i + 2}_p` }));
    s.addNotes("[A — 1 min]\n(A) The offline sequence has three phases. [click] Before the outage the kiosk stores a bundle of signed, one-time challenges. [click] During the outage it captures and checks liveness locally, and queues only an encrypted vector. [click] After reconnecting it syncs in time order, each capture with a unique id so nothing is counted twice. [click] The server verifies the signature, that each challenge is used once, the time window and the clock drift. [click] Anything doubtful goes to the principal.\n► Transition: Now let us look at each part in more detail, starting with the face.");
  }

  // =================================================================== 12 Face
  {
    const s = frame(12, "Implementation", "Face attendance — the data picks the threshold");
    const steps = [["key", "Signed challenge", "two random head turns, valid 90 s"], ["face", "11 frames", "exactly one face, same person"],
      ["rotate", "Liveness", "a photo cannot turn its head"], ["lock", "128-value vector", "images destroyed at once"], ["user", "Match", "only this school's staff"]];
    steps.forEach(([k, h, t], i) => {
      const x = 0.6 + i * 2.5;
      iconCircle(s, x + 0.65, 1.75, 1.0, I[k], { name: `a${i + 1}_c` });
      txt(s, h, { x, y: 2.85, w: 2.3, h: 0.4, fontFace: HEAD, fontSize: 16, color: C.gold, align: "center", objectName: `a${i + 1}_h` });
      txt(s, t, { x, y: 3.25, w: 2.3, h: 0.6, fontSize: 12.5, color: C.muted, align: "center", objectName: `a${i + 1}_t` });
      if (i < 4) arrow(s, x + 2.0, 2.12, 0.42, 0.28, { name: `a${i + 2}_a` });
    });
    box(s, 0.6, 4.2, 7.6, 2.75, { name: "a6_otsu" });
    txt(s, "OTSU CALIBRATION", { x: 0.9, y: 4.38, w: 5, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a6_oh" });
    txt(s, "The system collects similarity scores for the same person and for different people — including rejected attempts the principal confirms — and picks the cut that maximises the variance between the groups, each group weighted equally.",
      { x: 0.9, y: 4.75, w: 4.6, h: 2.0, fontSize: 13.5, objectName: "a6_ot" });
    txt(s, "≈ 0.40", { x: 5.4, y: 4.45, w: 2.9, h: 1.0, fontFace: LIGHT, fontSize: 52, color: C.gold, align: "center", objectName: "a6_on" });
    txt(s, "Otsu threshold\nFAR 0% · FRR 0.3%\n(demo data, current 0.42)", { x: 5.6, y: 5.55, w: 2.5, h: 1.2, fontSize: 12.5, color: C.muted, align: "center", objectName: "a6_ol" });
    box(s, 8.5, 4.2, 4.2, 2.75, { fill: C.card2, name: "a7_dup" });
    iconCircle(s, 8.75, 4.45, 0.7, I.ban, { name: "a7_di" });
    txt(s, [{ text: "One face = one person", options: { bold: true, color: C.gold, breakLine: true } },
      { text: "Enrolling a face that already matches another employee is refused — found in our first real-camera test.", options: { fontSize: 13 } }],
    { x: 9.6, y: 4.45, w: 2.95, h: 2.35, fontSize: 15, objectName: "a7_dt" });
    s.addNotes("[A — 2 min]\n(A) This is the attendance flow. [click] The server issues a signed challenge: two random head turns. [click] The device captures eleven frames; there must be exactly one face, and the same person in all frames. [click] The head must really turn, so a printed photo fails. [click] Only a 128-number vector is kept, encrypted, and the images are destroyed. [click] And it is compared only with the staff of the same school.\n[click] A committee member asked us why we used a fixed threshold. Now the data chooses it: the system collects similarity scores for the same person and for different people — including rejected attempts that the principal confirms or denies — and applies Otsu's method, balanced so the small group of impostors counts as much as the large group of genuine scores. On our demo data it gives about 0.40 — very close to the 0.42 we started with — with no false accepts. A person still approves it; real calibration needs real school data.\n[click] And from our first real-camera test we added a rule: one face, one person.\n► Transition: What if the internet is cut?");
  }

  // =================================================================== 13 Offline
  {
    const s = frame(13, "Implementation", "When the internet is cut, attendance continues");
    s.addShape(pres.shapes.LINE, { x: 0.9, y: 3.1, w: 11.6, h: 0, line: { color: C.gold, width: 2.5 } });
    const ms = [["wifi", "Online", "Kiosk downloads 150 signed one-time challenges (72 h)"],
      ["plug", "Cut", "Capture + liveness on the device; encrypted vector queued"],
      ["inbox", "Queued", "Each capture keeps its real time and a unique id"],
      ["rotate", "Reconnect", "Sync in time order, automatically"],
      ["shield", "Verified", "Signature, one-time nonce, time window, clock drift → match"]];
    ms.forEach(([k, h, t], i) => {
      const x = 0.6 + i * 2.5;
      iconCircle(s, x + 0.7, 2.6, 1.0, I[k], { fill: i === 1 ? C.greenDk : C.bg2, name: `a${i + 1}_c` });
      txt(s, h, { x, y: 3.75, w: 2.4, h: 0.4, fontFace: HEAD, fontSize: 17, color: C.gold, align: "center", objectName: `a${i + 1}_h` });
      txt(s, t, { x: x + 0.05, y: 4.15, w: 2.3, h: 1.0, fontSize: 12.5, color: C.cream, align: "center", objectName: `a${i + 1}_t` });
    });
    box(s, 0.6, 5.45, 12.1, 1.45, { fill: C.card2, line: C.gold, name: "a6_test" });
    txt(s, "REAL TEST · REAL CAMERA", { x: 0.9, y: 5.6, w: 4, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a6_th" });
    stat(s, 0.9, 5.9, 3.0, "01:42:45", "captured, server down", { size: 34, color: C.cream, name: "a6_s1" });
    arrow(s, 4.1, 6.15, 0.6, 0.35, { name: "a6_a" });
    stat(s, 4.9, 5.9, 3.0, "01:43:34", "synced when it returned", { size: 34, color: C.cream, name: "a6_s2" });
    txt(s, "Recorded at the capture time — not the sync time. Doubtful captures go to the principal; nothing is lost twice or counted twice.",
      { x: 8.2, y: 5.7, w: 4.3, h: 1.1, fontSize: 13, objectName: "a6_tt" });
    s.addNotes("[A — 1.5 min]\n(A) Internet cuts are a daily reality. [click] While online, the kiosk downloads a bundle of signed, one-time challenges valid for 72 hours. [click] When the connection drops, it keeps capturing: liveness runs on the device and only an encrypted vector is stored. [click] Every capture keeps its real time and a unique id. [click] When the connection returns, the queue syncs automatically. [click] The server checks the signature, that the challenge was never used before, the time window and the clock drift — and only then matches the face.\n[click] We tested it with a real camera: captured at 01:42:45 with the server down, synced at 01:43:34 — and recorded at 01:42:45. Doubtful captures go to the principal for review.\n► Transition: The second big piece of work is the timetable.");
  }

  // =================================================================== 14 Timetable
  {
    const s = frame(14, "Implementation", "A weekly timetable in seconds, not days");
    txt(s, "HARD CONSTRAINTS — NEVER BROKEN", { x: 0.6, y: 1.65, w: 6, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a1_hh" });
    const hard = ["One teacher, one class at a time — even across schools", "One lesson per class in a period", "No lesson on a teacher's unavailable day", "Lessons already taught never move"];
    hard.forEach((t, i) => {
      const x = 0.6 + (i % 2) * 3.05, y = 2.0 + Math.floor(i / 2) * 0.68;
      box(s, x, y, 2.9, 0.58, { fill: C.card2, name: `a1_h${i}` });
      txt(s, t, { x: x + 0.15, y, w: 2.65, h: 0.58, fontSize: 12, valign: "middle", objectName: `a1_ht${i}` });
    });
    box(s, 6.9, 1.65, 5.8, 1.65, { name: "a5_res" });
    txt(s, "SCHOOL 1 · RESULT", { x: 7.15, y: 1.78, w: 5, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a5_rh" });
    stat(s, 7.15, 2.05, 1.75, "179/179", "lessons placed", { size: 26, name: "a5_s1" });
    stat(s, 9.0, 2.05, 1.5, "61 → 27", "teacher gaps", { size: 26, color: C.cream, name: "a5_s2" });
    stat(s, 10.5, 2.05, 2.15, "2,461 → 746", "total cost", { size: 26, color: C.cream, name: "a5_s3" });
    txt(s, "SOFT GOALS — AMONG VALID TIMETABLES, PICK THE ONE WITH THE LOWEST COST", { x: 0.6, y: 3.55, w: 12, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a2_sh" });
    txt(s, "C  =  4·H  +  0.6·L  +  8·G  +  30·R", { x: 0.6, y: 3.9, w: 12.1, h: 0.6, fontFace: "Cambria Math", fontSize: 26, color: C.cream, align: "center", objectName: "a2_f" });
    const terms = [["4 · H", "Heavy subjects late", "Sum of the period numbers of maths, Arabic and other heavy lessons. Period 1 counts 1, period 6 counts 6 — so heavy subjects are pushed to the morning."],
      ["0.6 · L", "Light subjects early", "How far light lessons (sport, art, music) sit from the end of the day — so they drift to the last periods."],
      ["8 · G", "Teacher gaps", "Empty periods between a teacher's first and last lesson of the day — idle time the teacher must wait at school."],
      ["30 · R", "Repeated subject", "The same subject twice in one day for one class. The highest weight: it should almost never happen."]];
    terms.forEach(([w, h, t], i) => {
      const x = 0.6 + i * 3.1;
      box(s, x, 4.65, 2.95, 2.1, { name: `a${3 + (i > 1 ? 1 : 0)}_t${i}` });
      txt(s, w, { x: x + 0.2, y: 4.75, w: 2.6, h: 0.5, fontFace: LIGHT, fontSize: 26, color: C.gold, objectName: `a${3 + (i > 1 ? 1 : 0)}_tw${i}` });
      txt(s, h, { x: x + 0.2, y: 5.25, w: 2.6, h: 0.35, fontFace: HEAD, fontSize: 14.5, objectName: `a${3 + (i > 1 ? 1 : 0)}_th${i}` });
      txt(s, t, { x: x + 0.2, y: 5.6, w: 2.6, h: 1.1, fontSize: 11.5, color: C.muted, objectName: `a${3 + (i > 1 ? 1 : 0)}_tt${i}` });
    });
    txt(s, "Search: hardest lesson first → cheapest free period → swap a blocking lesson → 2,500 local-search moves (fixed seed). A draft until the principal approves.",
      { x: 0.6, y: 6.85, w: 12.1, h: 0.5, fontSize: 12, italic: true, color: C.cream, objectName: "a6_srch" });
    s.addNotes("[B — 2 min]\n(B) Building a weekly timetable by hand takes days. [click] First, four hard rules that are never broken: a teacher can't be in two classes at once — even in two schools — one lesson per class per period, no lesson on a teacher's unavailable day, and lessons already taught never move.\n[click] Many timetables satisfy these rules, so we pick the one with the lowest cost. The cost has four terms. [click] H: we add up the period numbers of heavy lessons like maths and Arabic — period one counts one, period six counts six — so heavy subjects move to the morning, when students concentrate best. L: light subjects like sport or art are pushed towards the end of the day. [click] G: the gaps in a teacher's day — idle periods the teacher waits at school. And R: the same subject twice in one day, with the highest weight, thirty, so it almost never happens. The weights express priorities: a repetition costs as much as seven or eight heavy-subject period steps.\n[click] On school one it placed all 179 lessons, reduced teacher gaps from 61 to 27, and the total cost from 2,461 to 746.\n[click] The search takes the hardest lesson first, finds the cheapest free period, can swap out a blocking lesson, then improves with local search — with a fixed seed, so the same input always gives the same timetable. And it stays a draft until the principal approves.\n► Transition: Next — which request should the directorate handle first?");
  }

  // =================================================================== 15 Priority
  {
    const s = frame(15, "Implementation", "Which request first? An explained priority");
    const f = [["Severity", 0.30, "1–5, set by the school"], ["Grade importance", 0.25, "grade 12 (baccalaureate) highest"], ["Affected students", 0.20, "share of the school"],
      ["Waiting time", 0.20, "up to twice the overdue limit"], ["School fragility", 0.15, "possible absence + open requests"], ["Repetition", 0.15, "same type in 180 days"]];
    f.forEach(([h, w, t], i) => {
      const y = 1.75 + i * 0.72;
      txt(s, h, { x: 0.6, y, w: 2.6, h: 0.55, fontFace: HEAD, fontSize: 15, valign: "middle", objectName: `a${i + 1}_n` });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 3.3, y: y + 0.1, w: 4.0, h: 0.35, rectRadius: 0.08, fill: { color: C.card2 }, line: { color: C.line }, objectName: `a${i + 1}_tr` });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 3.3, y: y + 0.1, w: 4.0 * w / 0.3, h: 0.35, rectRadius: 0.08, fill: { color: i === 1 ? C.gold : C.green }, line: { type: "none" }, objectName: `a${i + 1}_b` });
      txt(s, w.toFixed(2), { x: 7.4, y, w: 0.7, h: 0.55, fontSize: 14, color: C.gold, valign: "middle", objectName: `a${i + 1}_w` });
      txt(s, t, { x: 8.15, y, w: 4.5, h: 0.55, fontSize: 13, color: C.muted, valign: "middle", objectName: `a${i + 1}_t` });
    });
    box(s, 0.6, 6.15, 12.1, 0.85, { fill: C.card2, line: C.gold, name: "a7_q" });
    txt(s, [{ text: "Supervisor feedback: ", options: { bold: true, color: C.gold } }, { text: "100 baccalaureate students should come before 300 tenth-graders — so grade importance became the sixth factor. Recomputed on display, always with a written reason; the directorate decides.", options: {} }],
      { x: 0.85, y: 6.22, w: 11.7, h: 0.72, fontSize: 13.5, valign: "middle", objectName: "a7_qt" });
    s.addNotes("[B — 1 min]\n(B) A directorate receives dozens of requests. Which first? We compute a score from six weighted factors, each normalised between zero and one. [click] Severity. [click] Grade importance. [click] The share of affected students. [click] Waiting time. [click] The school's fragility. [click] And repetition of the same problem.\n[click] The grade factor came from our supervisor: a request about 100 baccalaureate students should come before one about 300 tenth-grade students. The score is recomputed every time it is shown, with a sentence explaining it — and the person still decides.\n► Transition: The same principle — numbers with reasons — drives our analytics.");
  }

  // =================================================================== 16 Analytics
  {
    const s = frame(16, "Implementation", "Analytics: statistics with evidence, not a black box");
    txt(s, "SQL fetches 7 weeks of raw events  →  every employee-day is classified  →  four statistical detectors", { x: 0.6, y: 1.7, w: 12.1, h: 0.4, fontSize: 15, color: C.muted, objectName: "a1_p" });
    const d = [["calendar", "Consecutive absence", "≥ 3 duty days in a row; leave and outages never count"],
      ["chart", "School absence spike", "Z-score > 2 for two weeks vs the four weeks before"],
      ["clock", "Lateness on one weekday", "≥ 3 times and ≥ 75% on that day vs ≤ 25% on others"],
      ["inbox", "Repeated incomplete days", "check-in without check-out ≥ 3 times in 4 weeks"]];
    d.forEach(([k, h, t], i) => {
      const x = 0.6 + (i % 2) * 4.3, y = 2.3 + Math.floor(i / 2) * 2.1;
      box(s, x, y, 4.1, 1.9, { name: `a${i + 2}_c` });
      iconCircle(s, x + 0.25, y + 0.25, 0.7, I[k], { name: `a${i + 2}_i` });
      txt(s, h, { x: x + 1.1, y: y + 0.28, w: 2.85, h: 0.6, fontFace: HEAD, fontSize: 15, color: C.gold, objectName: `a${i + 2}_h` });
      txt(s, t, { x: x + 0.25, y: y + 1.05, w: 3.7, h: 0.8, fontSize: 13, objectName: `a${i + 2}_t` });
    });
    box(s, 9.3, 2.3, 3.4, 4.0, { fill: C.card2, line: C.gold, name: "a6_ev" });
    txt(s, "EVALUATION", { x: 9.55, y: 2.45, w: 3, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a6_eh" });
    stat(s, 9.55, 2.8, 2.9, "80%", "precision", { name: "a6_s1" });
    stat(s, 9.55, 4.25, 2.9, "75%", "recall · 32 labelled cases", { name: "a6_s2" });
    txt(s, "Every alert shows its numbers and dates. Computed on display; no automatic action.", { x: 0.6, y: 6.55, w: 12.1, h: 0.4, fontSize: 14, italic: true, color: C.cream, objectName: "a7_n" });
    s.addNotes("[B — 1.5 min]\n(B) We call this analytics, not AI. [click] Detection is not a simple select: SQL fetches seven weeks of raw events, every employee-day is classified, and four statistical detectors run on top. [click] Three or more consecutive absent days. [click] A school whose weekly absence has a Z-score above two for two weeks. [click] Lateness concentrated on one weekday. [click] Repeated incomplete days. [click] On 32 labelled cases we reached 80 percent precision and 75 percent recall. [click] Every alert shows the numbers and dates behind it, and the system never acts on its own.\n► Transition: How do we know all this works?");
  }

  // =================================================================== The system in action (Arabic UI screenshots)
  {
    const s = frame(0, "Implementation", "The system in action");
    const SH = path.join(ROOT, "docs", "report", "screenshots"), EN = path.join(__dirname, "en_shots");
    const g = [[path.join(SH, "02_dashboard.png"), "Directorate dashboard"], [path.join(SH, "06_request_priority.png"), "Requests ranked with reasons"],
      [path.join(SH, "21_timetable_assistant_crop.png"), "Timetable assistant draft"], [path.join(SH, "07_alerts.png"), "Attendance alerts with evidence"],
      [path.join(EN, "ar_calibration.png"), "Otsu calibration panel"], [path.join(EN, "ar_attempts.png"), "Principal reviews face attempts"]];
    g.forEach(([img, cap], i) => {
      const x = 0.6 + (i % 3) * 4.1, y = 1.65 + Math.floor(i / 3) * 2.75;
      figureCard(s, img, x, y, 3.9, 2.25, `a${Math.floor(i / 3) + 1}_g${i}`);
      txt(s, cap, { x, y: y + 2.3, w: 3.9, h: 0.35, fontSize: 13, color: C.gold, bold: true, align: "center", objectName: `a${Math.floor(i / 3) + 1}_gc${i}` });
    });
    s.addNotes("[B — 1 min]\n(B) Here is the real interface, in Arabic as the users see it. [click] The directorate dashboard; requests ranked by priority with the explanation; the timetable assistant's draft. [click] Attendance alerts with their evidence; the Otsu calibration panel with the two distributions; and the principal reviewing face attempts the device could not accept. The demo at the end shows them moving.\n► Transition: How do we know all this works?");
  }

  // =================================================================== 17 Testing
  {
    const s = frame(17, "Testing", "How we know it works");
    const st = [["94", "unit tests, all passing"], ["212", "API integration checks"], ["110", "of them on permissions"], ["24", "database rule checks"]];
    st.forEach(([n, l], i) => {
      const x = 0.6 + i * 3.1;
      box(s, x, 1.7, 2.9, 1.65, { name: `a1_b${i}` });
      txt(s, n, { x, y: 1.75, w: 2.9, h: 0.95, fontFace: LIGHT, fontSize: 50, color: C.gold, align: "center", objectName: `a1_n${i}` });
      txt(s, l, { x, y: 2.75, w: 2.9, h: 0.45, fontSize: 14, color: C.muted, align: "center", objectName: `a1_l${i}` });
    });
    s.addChart(pres.charts.BAR, [{ name: "Unit tests", labels: ["Face crypto", "Timetable", "Performance", "Promotion", "Liveness", "Otsu threshold", "Anomalies", "Priority", "Day classifier"], values: [4, 7, 7, 10, 10, 12, 13, 13, 18] }], {
      x: 0.6, y: 3.6, w: 6.6, h: 3.4, barDir: "bar", chartColors: [C.gold], showValue: true, dataLabelPosition: "outEnd", dataLabelColor: C.cream, dataLabelFontSize: 11,
      catAxisLabelColor: C.cream, valAxisLabelColor: C.muted, catAxisLabelFontSize: 11, valAxisLabelFontSize: 10, valGridLine: { style: "none" }, catGridLine: { style: "none" },
      showLegend: false, showTitle: true, title: "Unit tests per component", titleColor: C.gold, titleFontSize: 13, barGapWidthPct: 55,
      catAxisLabelFontFace: BODY, valAxisLabelFontFace: BODY, titleFontFace: HEAD, objectName: "a2_ch",
    });
    txt(s, bullets([["Pure functions: ", "every algorithm testable alone; 90.5% line coverage"],
      ["Permissions: ", "a principal cannot open another school; the Ministry never receives names"],
      ["Real camera: ", "enrolment, check-in and offline sync tested end to end"],
      ["Honest limits: ", "generated data; no field pilot or volunteer face study yet"]], 14), { x: 7.5, y: 3.75, w: 5.2, h: 3.2, objectName: "a3_b" });
    s.addNotes("[A — 1 min]\n(A) [click] 94 unit tests, all passing; 212 integration checks through the API, 110 of them on permissions; and 24 checks directly on database rules. [click] Because the algorithms are pure functions, each one is tested alone. [click] The permission checks prove, for example, that a principal cannot open another school, and that the Ministry never receives names. We also tested the face flow with a real camera, including offline sync. And we are honest about the limits: the data is generated, and there is no field pilot yet.\n► Transition: So — back to that morning.");
  }

  // =================================================================== 18 Back to 8:15
  {
    const s = frame(18, "The story", "8:15 AM — again");
    const cols = [["school", "The school", "Staff check in by face in seconds — even without internet. The principal sees who is late, with the reason."],
      ["building", "The directorate", "Sees today's attendance, requests ranked with reasons, and alerts with evidence — no retyping."],
      ["landmark", "The Ministry", "Compares directorates on live aggregated numbers — never individual names."]];
    cols.forEach(([k, h, t], i) => {
      const x = 0.6 + i * 4.1;
      box(s, x, 1.75, 3.85, 3.55, { line: C.gold, name: `a${i + 1}_c` });
      iconCircle(s, x + 0.3, 2.05, 0.95, I[k], { fill: C.greenDk, name: `a${i + 1}_i` });
      txt(s, h, { x: x + 0.3, y: 3.15, w: 3.3, h: 0.5, fontFace: HEAD, fontSize: 21, color: C.gold, objectName: `a${i + 1}_h` });
      txt(s, t, { x: x + 0.3, y: 3.7, w: 3.3, h: 1.5, fontSize: 15, objectName: `a${i + 1}_t` });
    });
    txt(s, "Same children. Same morning. One shared truth.", { x: 0.6, y: 5.7, w: 12, h: 0.6, fontFace: LIGHT, fontSize: 26, color: C.gold, objectName: "a4_l" });
    s.addNotes("[B — 1 min]\n(B) Let us go back to 8:15. [click] In the school, staff check in by face in seconds, even when the internet is down, and the principal sees who is late and why. [click] The directorate sees today's numbers, requests ranked with reasons, and alerts with evidence — nobody retypes anything. [click] And the Ministry compares directorates on live aggregated numbers, without ever seeing a name. [click] Same children, same morning — but now one shared truth.\n► Transition: What we achieved, and what comes next.");
  }

  // =================================================================== 19 Conclusion
  {
    const s = frame(19, "Conclusion", "What we achieved — and what comes next");
    box(s, 0.6, 1.7, 5.95, 5.25, { name: "a1_l" });
    txt(s, "ACHIEVED", { x: 0.9, y: 1.9, w: 5, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a1_lh" });
    txt(s, bullets(["One hierarchical platform, six roles, isolated scopes, audit log",
      "Face attendance online and offline — tested with a real camera",
      "Timetable assistant, explained priority, promotion workflow",
      "Analytics with evidence; Otsu threshold calibration",
      "Arabic and English interface; deployed on the cloud",
      "6 of 17 objectives fully met, 9 partly — evidence: 94 + 212 + 24 checks"], 14.5), { x: 0.9, y: 2.3, w: 5.45, h: 4.5, objectName: "a1_lt" });
    box(s, 6.75, 1.7, 5.95, 5.25, { fill: C.card2, line: C.gold, name: "a2_r" });
    txt(s, "NEXT", { x: 7.05, y: 1.9, w: 5, h: 0.3, fontSize: 12, bold: true, color: C.gold, charSpacing: 2, objectName: "a2_rh" });
    const nx = [["robot", "AI agent", "learns recurring anomalies (always late on Mondays?) and suggests the likely cause"],
      ["face", "Field calibration", "run Otsu on real enrolments and reviewed attempts"],
      ["school", "School pilot", "with a usability study"],
      ["cloud", "Production", "containers, backup and restore tests"]];
    nx.forEach(([k, h, t], i) => {
      const y = 2.35 + i * 1.12;
      iconCircle(s, 7.05, y, 0.65, I[k], { name: `a${i + 3}_i` });
      txt(s, [{ text: h, options: { bold: true, color: C.gold, breakLine: true } }, { text: t, options: { fontSize: 13 } }], { x: 7.9, y: y - 0.05, w: 4.65, h: 1.0, fontSize: 15, objectName: `a${i + 3}_t` });
    });
    s.addNotes("[A + B — 1 min]\n(A) [click] We built one hierarchical platform with six roles and isolated scopes; face attendance online and offline, tested with a real camera; the timetable assistant, explained priorities and the promotion workflow; analytics with evidence and Otsu calibration; in Arabic and English, deployed on the cloud.\n(B) [click] Next: [click] an intelligent agent that learns recurring anomalies — like a teacher who is always late on Mondays — and suggests the likely cause. [click] Calibrating the face threshold on real school data. [click] A pilot in real schools with a usability study. [click] And production deployment with tested backups.\n► Transition: Now let us show you the system itself.");
  }

  // =================================================================== 20 Demo (empty video frame)
  {
    const s = frame(20, "Demo", "See it working");
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y: 1.65, w: 8.6, h: 4.84, rectRadius: 0.08, fill: { color: C.bg2 }, line: { color: C.gold, width: 1.5, dashType: "dash" }, objectName: "VIDEO_PLACEHOLDER" });
    s.addImage({ data: I.play, x: 4.4, y: 3.5, w: 1.0, h: 1.0 });
    txt(s, "Demo video — insert here", { x: 0.6, y: 4.65, w: 8.6, h: 0.4, fontSize: 15, color: C.muted, align: "center" });
    txt(s, "Ministry → Directorate → Principal → Teacher", { x: 0.6, y: 6.6, w: 8.6, h: 0.35, fontSize: 13, color: C.muted, align: "center" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 9.7, y: 1.65, w: 3.0, h: 3.0, rectRadius: 0.1, fill: { color: C.white }, line: { color: C.gold, width: 1 } });
    s.addImage({ path: path.join(ASSETS, "qr.png"), x: 9.85, y: 1.8, w: 2.7, h: 2.7 });
    txt(s, [{ text: "Scan to try it", options: { bold: true, color: C.gold, breakLine: true } }, { text: "school-management-system.moe-sy.workers.dev", options: { fontSize: 11, breakLine: true } }, { text: "demo accounts · generated data", options: { fontSize: 11, color: C.muted } }],
      { x: 9.5, y: 4.85, w: 3.4, h: 1.2, fontSize: 16, align: "center" });
    s.addNotes("[B — 3–4 min, video plays inside the slide]\nNarrate while it plays — the order follows the hierarchy: Ministry (aggregates only), directorate (alerts with evidence, requests by priority), principal (face kiosk, timetable assistant, promotion), teacher (own data only).\nThe committee can scan the QR code to try the system on their phones.\n► Transition: Thank you — we are happy to take your questions.");
  }

  // =================================================================== 21 Thank you
  {
    const s = pres.addSlide();
    s.background = { data: BG };
    s.addShape(pres.shapes.OVAL, { x: 4.92, y: 0.7, w: 3.5, h: 3.5, fill: { color: C.gold, transparency: 94 }, line: { color: C.gold, transparency: 70, width: 1 } });
    s.addImage({ data: I.eagle, x: 5.62, y: 1.2, w: 2.1, h: 1.62 });
    txt(s, "Thank you", { x: 0, y: 4.1, w: W, h: 0.95, fontFace: HEAD, fontSize: 48, align: "center" });
    txt(s, "We welcome your questions", { x: 0, y: 5.05, w: W, h: 0.5, fontSize: 20, color: C.gold, align: "center" });
    txt(s, "Central School Management and Monitoring System  ·  Graduation Project  ·  January 2027", { x: 0, y: 6.7, w: W, h: 0.35, fontSize: 11, color: C.muted, align: "center" });
    s.addShape(pres.shapes.OVAL, { x: 12.4, y: 6.7, w: 0.58, h: 0.58, fill: { color: C.gold }, line: { color: C.gold } });
    txt(s, String(++SLIDE_NO), { x: 12.4, y: 6.7, w: 0.58, h: 0.58, fontFace: HEAD, fontSize: 15, bold: true, color: C.bg2, align: "center", valign: "middle" });
    s.addNotes("[A + B]\nThank the committee. Backup slides with the full ERD and the use cases per role follow.");
  }

  // =================================================================== Appendix
  const app = [["Use cases — Ministry", "fig_use_case_ministry.png"], ["Use cases — Directorate", "fig_use_case_directorate.png"], ["Use cases — School users", "fig_use_case_school_users.png"],
    ["Promotion workflow", "fig_promotion_workflow.png"], ["Request states", "fig_request_states.png"], ["Face sequence diagram", "fig_face_sequence.png"], ["Offline sync sequence", "fig_offline_sync.png"],
    ["ERD 1 — Organisation", "erd_1_organisation.png"], ["ERD 2 — Staff", "erd_2_staff.png"], ["ERD 3 — Classes and students", "erd_3_classes_students.png"],
    ["ERD 4 — Teaching and timetables", "erd_4_teaching_timetables.png"], ["ERD 5 — Attendance", "erd_5_attendance.png"], ["ERD 6 — Leave, lessons, reports", "erd_6_leave_lessons_reports.png"],
    ["ERD 7 — Requests", "erd_7_requests.png"], ["ERD 8 — Messages and notifications", "erd_8_messages_notifications.png"], ["ERD 9 — Results and audit", "erd_9_results_audit.png"]];
  app.forEach(([t, f], i) => {
    const s = pres.addSlide();
    s.background = { data: BG };
    txt(s, `APPENDIX ${String.fromCharCode(65 + i)}  ·  BACKUP`, { x: 0.6, y: 0.38, w: 8, h: 0.3, fontSize: 11, color: C.gold, bold: true, charSpacing: 1 });
    txt(s, t, { x: 0.6, y: 0.68, w: 11, h: 0.75, fontFace: HEAD, fontSize: 28, valign: "middle" });
    figureCard(s, path.join(FIG, f), 0.6, 1.6, 12.1, 5.5);
  });

  await pres.writeFile({ fileName: OUT });
  console.log("saved", OUT);
}
main().catch((e) => { console.error(e); process.exit(1); });
