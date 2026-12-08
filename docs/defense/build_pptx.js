const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require("jszip");
const { slides } = require("./content");

// image natural sizes (px) for aspect fitting
const SIZES = {
  "fig_use_case_directorate.png": [2428, 1400], "fig_architecture.png": [2882, 2064],
  "fig_face_sequence.png": [3646, 1948], "fig_offline_sync.png": [3398, 2364],
  "fig_request_states.png": [1926, 1774], "fig_request_priority.png": [1822, 2066],
  "04_attendance.png": [2200, 2000], "10_messages.png": [2200, 2000], "13_exam_papers.png": [2200, 1120],
  "19_central_filters.png": [2200, 2000], "08_school_ranking.png": [2200, 2000], "07_alerts.png": [2200, 2000],
};

const GREEN = "0B3B2E", GREEN2 = "145A45", GOLD = "B9A26A", INK = "1B2B26", MUTED = "5B6B65", TINT = "EEF3F0", WHITE = "FFFFFF";
const FONT = "Arial";
const W = 13.33;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.rtlMode = true;
pres.title = "النظام المركزي لإدارة ومتابعة المدارس";
pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

function fit(file, x, y, w, h) {
  const [iw, ih] = SIZES[path.basename(file)];
  const r = Math.min(w / iw, h / ih);
  const nw = iw * r, nh = ih * r;
  return { x: x + (w - nw) / 2, y: y + (h - nh) / 2, w: nw, h: nh };
}
const abs = (f) => path.resolve(__dirname, f);
const spk = { A: "المتحدث: الطالب أ", B: "المتحدثة: الطالبة ب", AB: "الطالب أ والطالبة ب" };

function chrome(slide, s) {
  slide.background = { color: WHITE };
  slide.addText(s.title, { x: 2.2, y: 0.35, w: 10.6, h: 0.9, fontFace: FONT, fontSize: 36, bold: true, color: GREEN, align: "right", valign: "middle", rtlMode: true, margin: 0, isTextBox: true, objectName: "Title" });
  slide.addImage({ path: abs("emblem.png"), x: 0.5, y: 0.35, w: 0.9, h: 0.9, objectName: "Emblem" });
  slide.addText(`${s.id}`, { x: 0.5, y: 6.95, w: 0.6, h: 0.3, fontFace: FONT, fontSize: 11, color: MUTED, align: "left", margin: 0, isTextBox: true });
  slide.addText(spk[s.speaker], { x: 8.3, y: 6.95, w: 4.5, h: 0.3, fontFace: FONT, fontSize: 11, color: MUTED, align: "right", rtlMode: true, margin: 0, isTextBox: true });
}

function bullets(slide, items, x, y, w, h, size = 20) {
  const runs = items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: 12 } }));
  slide.addText(runs, { x, y, w, h, fontFace: FONT, fontSize: size, color: INK, align: "right", valign: "top", rtlMode: true, margin: 0, isTextBox: true, objectName: "Bullets" });
}

function framedImage(slide, file, x, y, w, h) {
  slide.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.1, fill: { color: TINT }, line: { color: "D5DFDA", width: 1 } });
  const p = fit(file, x + 0.15, y + 0.15, w - 0.3, h - 0.3);
  slide.addImage({ path: abs(file), ...p });
}

for (const s of slides) {
  const slide = pres.addSlide();
  const notes = `[${spk[s.speaker]} — ${s.min} د]\n` + s.script.join("\n\n");

  if (s.type === "title" || s.type === "end") {
    slide.background = { color: GREEN };
    slide.addImage({ path: abs("emblem.png"), x: 5.67, y: 0.8, w: 2.0, h: 2.0, objectName: "Emblem" });
    slide.addText(s.title, { x: 1.2, y: 3.1, w: 10.9, h: 1.4, fontFace: FONT, fontSize: s.type === "title" ? 44 : 48, bold: true, color: WHITE, align: "center", valign: "middle", rtlMode: true, margin: 0, isTextBox: true });
    slide.addText(s.sub, { x: 1.2, y: 4.5, w: 10.9, h: 0.7, fontFace: FONT, fontSize: 22, color: GOLD, align: "center", rtlMode: true, margin: 0, isTextBox: true });
    if (s.type === "title") {
      slide.addText("إعداد: [الاسم الأول]  ·  [الاسم الثاني]", { x: 1.2, y: 5.7, w: 10.9, h: 0.5, fontFace: FONT, fontSize: 18, color: WHITE, align: "center", rtlMode: true, margin: 0, isTextBox: true });
      slide.addText("بإشراف: [اسم المشرف]  ·  مشروع التخرج 2026", { x: 1.2, y: 6.25, w: 10.9, h: 0.5, fontFace: FONT, fontSize: 16, color: "CFE0D8", align: "center", rtlMode: true, margin: 0, isTextBox: true });
    }
  } else if (s.type === "list") {
    chrome(slide, s);
    s.bullets.forEach((t, i) => {
      const y = 1.7 + i * 0.82;
      slide.addShape(pres.ShapeType.ellipse, { x: 11.9, y, w: 0.6, h: 0.6, fill: { color: GREEN }, line: { color: GREEN, width: 0 } });
      slide.addText(String(i + 1), { x: 11.9, y, w: 0.6, h: 0.6, fontFace: FONT, fontSize: 20, bold: true, color: WHITE, align: "center", valign: "middle", margin: 0, isTextBox: true });
      slide.addText(t, { x: 1.5, y, w: 10.2, h: 0.6, fontFace: FONT, fontSize: 24, color: INK, align: "right", valign: "middle", rtlMode: true, margin: 0, isTextBox: true });
    });
  } else if (s.type === "cards") {
    chrome(slide, s);
    const cw = 5.9, ch = 2.3, gap = 0.35;
    s.cards.forEach(([h, t], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const xx = col === 0 ? W - 0.6 - cw : W - 0.6 - cw - gap - cw;
      const y = 1.7 + row * (ch + gap);
      slide.addShape(pres.ShapeType.roundRect, { x: xx, y, w: cw, h: ch, rectRadius: 0.1, fill: { color: TINT }, line: { color: "D5DFDA", width: 1 } });
      slide.addText(h, { x: xx + 0.3, y: y + 0.25, w: cw - 0.6, h: 0.6, fontFace: FONT, fontSize: 24, bold: true, color: GREEN2, align: "right", rtlMode: true, margin: 0, isTextBox: true });
      slide.addText(t, { x: xx + 0.3, y: y + 0.9, w: cw - 0.6, h: ch - 1.1, fontFace: FONT, fontSize: 18, color: INK, align: "right", valign: "top", rtlMode: true, margin: 0, isTextBox: true });
    });
  } else if (s.type === "stats") {
    chrome(slide, s);
    const cw = 2.85, gap = 0.3;
    s.stats.forEach(([n, l], i) => {
      const x = W - 0.6 - cw - i * (cw + gap);
      slide.addShape(pres.ShapeType.roundRect, { x, y: 1.6, w: cw, h: 1.9, rectRadius: 0.1, fill: { color: GREEN }, line: { color: GREEN, width: 0 } });
      slide.addText(n, { x, y: 1.7, w: cw, h: 1.0, fontFace: FONT, fontSize: 54, bold: true, color: GOLD, align: "center", valign: "middle", margin: 0, isTextBox: true });
      slide.addText(l, { x: x + 0.15, y: 2.7, w: cw - 0.3, h: 0.7, fontFace: FONT, fontSize: 15, color: WHITE, align: "center", valign: "top", rtlMode: true, margin: 0, isTextBox: true });
    });
    bullets(slide, s.bullets, 0.9, 3.95, W - 1.5, 2.8, 20);
  } else if (s.type === "fig" || s.type === "shot") {
    chrome(slide, s);
    bullets(slide, s.bullets, 6.9, 1.7, 5.9, 5.0, 20);
    framedImage(slide, s.image, 0.6, 1.6, 6.0, 5.2);
  } else if (s.type === "shots2") {
    chrome(slide, s);
    bullets(slide, s.bullets, 7.9, 1.7, 4.9, 5.0, 18);
    framedImage(slide, s.image, 4.0, 1.6, 3.7, 5.2);
    framedImage(slide, s.image2, 0.4, 1.6, 3.5, 5.2);
  } else if (s.type === "demo") {
    chrome(slide, s);
    s.steps.forEach(([who, role, acc, what], i) => {
      const y = 1.6 + i * 1.25;
      slide.addShape(pres.ShapeType.roundRect, { x: 0.6, y, w: 12.1, h: 1.05, rectRadius: 0.1, fill: { color: TINT }, line: { color: "D5DFDA", width: 1 } });
      slide.addShape(pres.ShapeType.ellipse, { x: 11.7, y: y + 0.2, w: 0.65, h: 0.65, fill: { color: GREEN }, line: { color: GREEN, width: 0 } });
      slide.addText(who, { x: 11.7, y: y + 0.2, w: 0.65, h: 0.65, fontFace: FONT, fontSize: 22, bold: true, color: WHITE, align: "center", valign: "middle", margin: 0, isTextBox: true });
      slide.addText(role, { x: 8.3, y: y + 0.15, w: 3.2, h: 0.4, fontFace: FONT, fontSize: 20, bold: true, color: GREEN2, align: "right", rtlMode: true, margin: 0, isTextBox: true });
      slide.addText(acc, { x: 8.3, y: y + 0.58, w: 3.2, h: 0.35, fontFace: FONT, fontSize: 14, color: MUTED, align: "right", margin: 0, isTextBox: true });
      slide.addText(what, { x: 0.9, y: y + 0.15, w: 7.2, h: 0.75, fontFace: FONT, fontSize: 18, color: INK, align: "right", valign: "middle", rtlMode: true, margin: 0, isTextBox: true });
    });
  }
  slide.addNotes(notes);
}

const OUT = path.join(__dirname, "Defense_Presentation.pptx");
pres.writeFile({ fileName: OUT }).then(async () => {
  // pptxgenjs drops rtl="1" on bullet paragraphs; add it to every right-aligned paragraph.
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT));
  for (const name of Object.keys(zip.files)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) continue;
    let xml = await zip.file(name).async("string");
    xml = xml.replace(/<a:pPr (?![^>]*rtl=)([^>]*algn="r"[^>]*)>/g, '<a:pPr rtl="1" $1>');
    zip.file(name, xml);
  }
  fs.writeFileSync(OUT, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("wrote", OUT);
});
