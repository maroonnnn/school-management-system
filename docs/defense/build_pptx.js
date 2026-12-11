const path = require("path");
const fs = require("fs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sharp = require("sharp");
const pptxgen = require("pptxgenjs");
const JSZip = require("jszip");
const fa = require("react-icons/fa6");
const { slides } = require("./content");

const GREEN = "0B3B2E", GREEN2 = "145A45", GREEN3 = "1F7A5C", GOLD = "B9A26A", GOLD2 = "D9C48A", INK = "17241F", MUTED = "5B6B65", TINT = "EEF4F1", LINE = "D3DFD9", WHITE = "FFFFFF";
const RED = "B3412F", AMBER = "C98A1B", ORANGE = "D2691E", PURPLE = "6B4F9E", BLUE = "2F6FA3";
const FONT = "Arial";
const W = 13.33, H = 7.5;
const abs = (f) => path.resolve(__dirname, f);

// ---------- helpers ----------
const iconCache = {};
async function icon(name, color = WHITE) {
  const key = name + color;
  if (iconCache[key]) return iconCache[key];
  const Comp = fa[name];
  if (!Comp) throw new Error("missing icon " + name);
  const svg = renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: 256 }));
  const buf = await sharp(Buffer.from(svg)).resize(256, 256, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return (iconCache[key] = "image/png;base64," + buf.toString("base64"));
}
async function bgImage(kind) {
  const dark = kind === "dark";
  const svg = dark
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B3B2E"/><stop offset="1" stop-color="#145A45"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><circle cx="1750" cy="140" r="330" fill="#B9A26A" fill-opacity="0.10"/><circle cx="1850" cy="260" r="180" fill="#FFFFFF" fill-opacity="0.05"/><circle cx="130" cy="960" r="360" fill="#FFFFFF" fill-opacity="0.05"/><circle cx="330" cy="1080" r="200" fill="#B9A26A" fill-opacity="0.10"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#F4F8F6"/><circle cx="1880" cy="-40" r="300" fill="#0B3B2E" fill-opacity="0.05"/><circle cx="60" cy="1100" r="320" fill="#B9A26A" fill-opacity="0.10"/></svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
const spk = { A: "المتحدث: الطالب أ", B: "المتحدثة: الطالبة ب", AB: "الطالب أ والطالبة ب" };
const sh = () => ({ type: "outer", color: "000000", opacity: 0.14, blur: 8, offset: 2, angle: 90 });

async function main() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.rtlMode = true;
  pres.title = "النظام المركزي لإدارة ومتابعة المدارس";
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const bgDark = await bgImage("dark"), bgLight = await bgImage("light");
  const SHAPE = pres.ShapeType;

  const T = (slide, text, x, y, w, h, o = {}) =>
    slide.addText(text, { x, y, w, h, fontFace: FONT, fontSize: o.size ?? 16, bold: !!o.bold, color: o.color ?? INK, align: o.align ?? "right", valign: o.valign ?? "top", rtlMode: true, margin: 0, isTextBox: true, ...(o.extra || {}) });
  const card = (slide, x, y, w, h, o = {}) =>
    slide.addShape(SHAPE.roundRect, { x, y, w, h, rectRadius: o.r ?? 0.12, fill: { color: o.fill ?? WHITE }, line: { color: o.line ?? LINE, width: o.lw ?? 1 }, shadow: o.shadow === false ? undefined : sh() });
  const circ = async (slide, cx, cy, d, bg, name, color = WHITE) => {
    slide.addShape(SHAPE.ellipse, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: { color: bg }, line: { color: bg, width: 0 } });
    const s = d * 0.5;
    slide.addImage({ data: await icon(name, color), x: cx - s / 2, y: cy - s / 2, w: s, h: s });
  };
  const chip = (slide, text, x, y, w, fill, color = WHITE, h = 0.42) => {
    slide.addShape(SHAPE.roundRect, { x, y, w, h, rectRadius: h / 2, fill: { color: fill }, line: { color: fill, width: 0 } });
    T(slide, text, x, y, w, h, { size: 14, bold: true, color, align: "center", valign: "middle" });
  };
  const arrowL = async (slide, cx, cy, color = GOLD, s = 0.34) => slide.addImage({ data: await icon("FaAngleLeft", color), x: cx - s / 2, y: cy - s / 2, w: s, h: s });
  // x of item i (0 = rightmost) in an RTL row of n items
  const rx = (i, n, w, gap, margin = 0.6) => W - margin - w - i * (w + gap);
  const frame = async (slide, s, tag) => {
    slide.background = { data: bgLight };
    T(slide, s.title, 2.4, 0.5, 10.3, 0.85, { size: 36, bold: true, color: GREEN, valign: "middle" });
    if (tag) T(slide, tag, 2.4, 0.22, 10.3, 0.3, { size: 14, bold: true, color: GOLD });
    slide.addShape(SHAPE.ellipse, { x: 0.55, y: 0.35, w: 1.0, h: 1.0, fill: { color: GREEN }, line: { color: GOLD, width: 2 } });
    slide.addImage({ path: abs("emblem.png"), x: 0.62, y: 0.42, w: 0.86, h: 0.86, rounding: true });
    T(slide, String(s.id), 0.6, 7.0, 0.6, 0.3, { size: 12, color: MUTED, align: "left" });
    T(slide, spk[s.speaker], 8.3, 7.0, 4.4, 0.3, { size: 12, color: MUTED });
  };
  const shot = (slide, file, x, y, w, h, natW, natH) => {
    const r = Math.min(w / natW, h / natH), nw = natW * r, nh = natH * r;
    const px = x + (w - nw) / 2, py = y + (h - nh) / 2;
    slide.addShape(SHAPE.roundRect, { x: px - 0.08, y: py - 0.08, w: nw + 0.16, h: nh + 0.16, rectRadius: 0.1, fill: { color: WHITE }, line: { color: LINE, width: 1 }, shadow: sh() });
    slide.addImage({ path: abs(file), x: px, y: py, w: nw, h: nh });
  };

  for (const s of slides) {
    const slide = pres.addSlide();
    const id = s.id;

    if (id === 1 || id === 22) {
      slide.background = { data: bgDark };
      slide.addShape(SHAPE.ellipse, { x: 5.42, y: 0.55, w: 2.5, h: 2.5, fill: { color: GREEN }, line: { color: GOLD, width: 3 } });
      slide.addImage({ path: abs("emblem.png"), x: 5.57, y: 0.7, w: 2.2, h: 2.2, rounding: true });
      T(slide, s.title, 1.0, 3.3, 11.33, 1.3, { size: id === 1 ? 46 : 50, bold: true, color: WHITE, align: "center", valign: "middle" });
      T(slide, s.sub, 1.0, 4.6, 11.33, 0.6, { size: 22, color: GOLD2, align: "center" });
      if (id === 1) {
        slide.addShape(SHAPE.roundRect, { x: 2.0, y: 5.4, w: 9.3, h: 1.65, rectRadius: 0.15, fill: { color: WHITE, transparency: 88 }, line: { color: GOLD2, width: 1 } });
        T(slide, "إعداد: عبد الرحمن بوبس و لِيلاس دسوقي", 2.0, 5.5, 9.3, 0.5, { size: 20, bold: true, color: WHITE, align: "center" });
        T(slide, "بإشراف: الدكتور مصطفى دقاق والمهندس فارس دادوش", 2.0, 6.0, 9.3, 0.45, { size: 16, color: "CFE0D8", align: "center" });
        T(slide, "مشروع التخرج 2026", 2.0, 6.45, 9.3, 0.4, { size: 14, color: GOLD2, align: "center" });
      }
    }

    else if (id === 2) {
      await frame(slide, s, "المحاور");
      const items = [
        ["FaTriangleExclamation", "المشكلة والأهداف", "لماذا المشروع ومن يستخدمه"],
        ["FaServer", "البنية والأمان", "التقنيات وقاعدة البيانات والحماية"],
        ["FaCamera", "الحضور بالوجه", "التعرّف والعمل دون اتصال"],
        ["FaListCheck", "النصاب والطلبات", "الجداول والطلبات والمراسلات والتقارير"],
        ["FaBrain", "الذكاء الاصطناعي", "مؤشر الأداء وكشف الشذوذ"],
        ["FaCircleCheck", "الاختبار والعرض الحي", "الجودة، ثم النظام نفسه، ثم الخلاصة"],
      ];
      for (let i = 0; i < 6; i++) {
        const col = i % 3, row = Math.floor(i / 3);
        const w = 3.85, h = 2.3, x = rx(col, 3, w, 0.3), y = 1.75 + row * (h + 0.3);
        card(slide, x, y, w, h);
        await circ(slide, x + w - 0.7, y + 0.7, 0.8, i % 2 ? GREEN2 : GREEN, items[i][0]);
        T(slide, String(i + 1), x + 0.25, y + 0.2, 0.9, 0.9, { size: 44, bold: true, color: GOLD2, align: "left" });
        T(slide, items[i][1], x + 0.3, y + 1.3, w - 0.6, 0.4, { size: 20, bold: true, color: GREEN });
        T(slide, items[i][2], x + 0.3, y + 1.72, w - 0.6, 0.5, { size: 14, color: MUTED });
      }
    }

    else if (id === 3) {
      await frame(slide, s, "المشكلة");
      const items = [
        ["FaFolderOpen", "تشتّت البيانات", "الحضور والنصاب والطلبات في أوراق وملفات منفصلة، فلا صورة موحّدة."],
        ["FaHourglassHalf", "تأخّر المعلومة", "تصل المديرية والوزارة متأخرة، فيأتي القرار بعد فوات الأوان."],
        ["FaUserSecret", "صعوبة التحقق", "الدوام اليدوي يسمح بالخطأ والتلاعب ولا يترك أثراً قابلاً للمراجعة."],
        ["FaChartLine", "قرارات بلا مؤشرات", "لا مقياس موحّد يقارن المدارس أو ينبّه إلى الأنماط غير الطبيعية."],
      ];
      for (let i = 0; i < 4; i++) {
        const col = i % 2, row = Math.floor(i / 2);
        const w = 5.95, h = 2.3, x = rx(col, 2, w, 0.3), y = 1.75 + row * (h + 0.3);
        card(slide, x, y, w, h);
        await circ(slide, x + w - 0.85, y + h / 2, 1.1, GOLD, items[i][0], GREEN);
        T(slide, items[i][1], x + 0.3, y + 0.45, w - 1.95, 0.5, { size: 22, bold: true, color: GREEN });
        T(slide, items[i][2], x + 0.3, y + 1.0, w - 1.95, 1.1, { size: 16, color: INK });
      }
    }

    else if (id === 4) {
      await frame(slide, s, "الأهداف والمستخدمون");
      const tiers = [
        ["FaLandmark", "الوزارة", "مؤشرات مجمّعة للمديريات، بلا أسماء أفراد", 3.9, GREEN],
        ["FaBuildingColumns", "المديرية", "مدير التربية ومعاونه ورؤساء الدوائر", 5.2, GREEN2],
        ["FaSchool", "المدرسة", "المدير، النائب، الموجّه", 6.5, GREEN3],
        ["FaChalkboardUser", "المعلم", "يرى نفسه فقط", 7.8, GOLD],
      ];
      for (let i = 0; i < 4; i++) {
        const [ic, name, sub, w, col] = tiers[i];
        const cx = 4.4, x = cx - w / 2, y = 1.75 + i * 1.28;
        slide.addShape(SHAPE.roundRect, { x, y, w, h: 1.1, rectRadius: 0.15, fill: { color: col }, line: { color: col, width: 0 }, shadow: sh() });
        slide.addImage({ data: await icon(ic, i === 3 ? GREEN : WHITE), x: x + w - 0.95, y: y + 0.3, w: 0.5, h: 0.5 });
        T(slide, name, x + 0.3, y + 0.14, w - 1.35, 0.4, { size: 20, bold: true, color: i === 3 ? GREEN : WHITE });
        T(slide, sub, x + 0.3, y + 0.58, w - 1.35, 0.4, { size: 14, color: i === 3 ? GREEN : "DCEBE4" });
      }
      const facts = [
        ["FaUsers", "ستة أدوار", "بصلاحيات مفصولة"],
        ["FaShieldHalved", "عزل بالنطاق", "كل مستخدم يرى ما يخصّه فقط"],
        ["FaEyeSlash", "خصوصية الأفراد", "الوزارة ترى الأرقام لا الأسماء"],
      ];
      for (let i = 0; i < 3; i++) {
        const y = 1.75 + i * 1.7;
        card(slide, 8.95, y, 3.78, 1.45);
        await circ(slide, 12.0, y + 0.72, 0.8, GREEN, facts[i][0]);
        T(slide, facts[i][1], 9.1, y + 0.3, 2.4, 0.4, { size: 18, bold: true, color: GREEN });
        T(slide, facts[i][2], 9.1, y + 0.75, 2.4, 0.6, { size: 14, color: MUTED });
      }
    }

    else if (id === 5) {
      await frame(slide, s, "حالات الاستخدام");
      const roles = [
        ["FaLandmark", "الوزارة", GREEN, WHITE, ["مؤشرات المديريات المجمّعة", "إنشاء حسابات المديريات بمسمّى", "البتّ بطلبات المديريات", "تعاميم وتتبع الاستلام", "نسب النجاح والرسوب مجمّعة"]],
        ["FaBuildingColumns", "المديرية", GREEN2, WHITE, ["إنشاء حسابات المدارس", "مراجعة الطلبات وتحويلها لدائرة", "اعتماد نتائج الترفيع", "مؤشرات وتنبيهات وترتيب المدارس", "إحالة التعاميم للمدارس"]],
        ["FaSchool", "المدرسة", GREEN3, WHITE, ["الكادر والطلاب والجداول", "الحضور بالوجه والتصحيحات", "مراجعة النتائج وتنفيذ الترفيع", "الطلبات والمراسلات", "النائب بتفويض، والموجّه يصحّح"]],
        ["FaChalkboardUser", "المعلم", GOLD, GREEN, ["جدوله ونصابه وحضوره", "إدخال المحصّلات ورفعها", "إرسال نماذج الأسئلة للمدير"]],
      ];
      for (let i = 0; i < 4; i++) {
        const [ic, name, col, fg, items] = roles[i];
        const w = 2.9, x = rx(i, 4, w, 0.17), y = 1.75;
        card(slide, x, y, w, 4.35);
        slide.addShape(SHAPE.roundRect, { x, y, w, h: 1.05, rectRadius: 0.12, fill: { color: col }, line: { color: col, width: 0 } });
        slide.addImage({ data: await icon(ic, fg), x: x + w - 0.85, y: y + 0.27, w: 0.5, h: 0.5 });
        T(slide, name, x + 0.2, y + 0.25, w - 1.25, 0.55, { size: 22, bold: true, color: fg, valign: "middle" });
        for (let j = 0; j < items.length; j++) {
          const yy = y + 1.25 + j * 0.61;
          slide.addShape(SHAPE.ellipse, { x: x + w - 0.3, y: yy + 0.13, w: 0.12, h: 0.12, fill: { color: GOLD }, line: { color: GOLD, width: 0 } });
          T(slide, items[j], x + 0.15, yy, w - 0.6, 0.55, { size: 13.5, color: INK, valign: "middle" });
        }
      }
      card(slide, 0.6, 6.3, 12.13, 0.7, { fill: TINT });
      T(slide, "كل دور يرى نطاقه فقط، والوزارة بلا أسماء أفراد، وكل اطلاع مهم مسجّل بسجل التدقيق.", 0.8, 6.33, 11.7, 0.64, { size: 15, color: INK, valign: "middle" });
    }

    else if (id === 6) {
      await frame(slide, s, "البنية التقنية");
      const box = async (x, y, w, h, ic, title, sub, fill, tcol = WHITE) => {
        slide.addShape(SHAPE.roundRect, { x, y, w, h, rectRadius: 0.15, fill: { color: fill }, line: { color: fill, width: 0 }, shadow: sh() });
        slide.addImage({ data: await icon(ic, tcol), x: x + w / 2 - 0.32, y: y + 0.22, w: 0.64, h: 0.64 });
        T(slide, title, x, y + 1.0, w, 0.4, { size: 20, bold: true, color: tcol, align: "center" });
        T(slide, sub, x + 0.1, y + 1.45, w - 0.2, 0.4, { size: 14, color: tcol === WHITE ? "DCEBE4" : MUTED, align: "center" });
      };
      await box(9.0, 2.0, 3.7, 2.0, "FaDisplay", "الواجهة", "React 19 · TypeScript · PWA", GREEN);
      await box(4.8, 2.0, 3.7, 2.0, "FaServer", "الخادم", "Node.js · Express 5 · JWT", GREEN2);
      await box(0.6, 2.0, 3.7, 2.0, "FaDatabase", "قاعدة البيانات", "PostgreSQL", GREEN3);
      await box(4.8, 4.6, 3.7, 2.0, "FaCamera", "خدمة الوجه", "Python · OpenCV", GOLD, GREEN);
      await arrowL(slide, 8.75, 3.0);
      await arrowL(slide, 4.55, 3.0);
      slide.addImage({ data: await icon("FaAngleDown", GOLD), x: 6.5, y: 4.07, w: 0.4, h: 0.4 });
      card(slide, 9.0, 4.6, 3.7, 2.0, { fill: TINT });
      await circ(slide, 12.0, 5.1, 0.6, GOLD, "FaLock", GREEN);
      T(slide, "النشر والأمان", 9.15, 5.0, 2.4, 0.4, { size: 18, bold: true, color: GREEN });
      T(slide, "رابط عام يعمل على الجوال، والكاميرا تتطلب اتصالاً مشفّراً", 9.15, 5.5, 3.4, 0.9, { size: 14, color: MUTED });
      card(slide, 0.6, 4.6, 3.7, 2.0, { fill: TINT });
      T(slide, "تصميم الخدمة", 0.8, 4.75, 3.3, 0.4, { size: 18, bold: true, color: GREEN });
      T(slide, "الخادم الرئيسي يتعامل مع خدمة الوجه كخدمة منفصلة، ويقبل أيضاً المتجه المحسوب بالمتصفح.", 0.8, 5.25, 3.3, 1.3, { size: 14, color: INK });
    }

    else if (id === 7) {
      await frame(slide, s, "قاعدة البيانات والأمان");
      const stats = [["46", "جدولاً"], ["19", "ملف ترحيل موثّق"], ["30", "دقيقة جلسة منزلقة"], ["5", "محاولات ثم قفل"]];
      for (let i = 0; i < 4; i++) {
        const w = 2.85, x = rx(i, 4, w, 0.24);
        slide.addShape(SHAPE.roundRect, { x, y: 1.65, w, h: 1.5, rectRadius: 0.15, fill: { color: GREEN }, line: { color: GREEN, width: 0 }, shadow: sh() });
        T(slide, stats[i][0], x, 1.7, w, 0.85, { size: 46, bold: true, color: GOLD2, align: "center", valign: "middle" });
        T(slide, stats[i][1], x, 2.55, w, 0.45, { size: 16, color: WHITE, align: "center" });
      }
      const f = [
        ["FaGears", "قواعد داخل القاعدة", "التحقق الحرج مفروض بـ triggers، لا بالواجهة فقط."],
        ["FaClipboardList", "سجل تدقيق ثابت", "لا يُعدَّل ولا يُحذف، ويسجّل كل اطلاع حسّاس."],
        ["FaKey", "حماية الدخول", "كلمات مرور مشفّرة، واستعلامات مُعلَّمة تمنع حقن SQL."],
        ["FaUserLock", "خصوصية الوجه", "متجه مشفّر بـ AES-256، ولا صور محفوظة إطلاقاً."],
      ];
      for (let i = 0; i < 4; i++) {
        const col = i % 2, row = Math.floor(i / 2);
        const w = 5.95, h = 1.5, x = rx(col, 2, w, 0.3), y = 3.45 + row * (h + 0.2);
        card(slide, x, y, w, h);
        await circ(slide, x + w - 0.75, y + h / 2, 0.85, i % 2 ? GREEN2 : GREEN, f[i][0]);
        T(slide, f[i][1], x + 0.3, y + 0.25, w - 1.75, 0.4, { size: 18, bold: true, color: GREEN });
        T(slide, f[i][2], x + 0.3, y + 0.72, w - 1.75, 0.7, { size: 14, color: INK });
      }
    }

    else if (id === 8) {
      await frame(slide, s, "الحضور بالوجه");
      const steps = [
        ["FaCamera", "التقاط", "لقطات أمامية من الكاميرا"],
        ["FaArrowsLeftRight", "حيوية", "لف الرأس يميناً ثم يساراً بتحدٍّ عشوائي"],
        ["FaFingerprint", "متجه", "متجه من 128 قيمة بنموذجين جاهزين"],
        ["FaLock", "تشفير", "تشفير المتجه وإتلاف الصور فوراً"],
        ["FaUserCheck", "مطابقة", "مع موظفي المدرسة فقط، ثم تسجيل الحدث"],
      ];
      const w = 2.3, gap = 0.2;
      for (let i = 0; i < 5; i++) {
        const x = rx(i, 5, w, gap);
        card(slide, x, 1.8, w, 3.0);
        slide.addShape(SHAPE.ellipse, { x: x + w / 2 - 0.15 - 0.45, y: 1.55, w: 0.0001, h: 0.0001, fill: { color: WHITE }, line: { color: WHITE, width: 0 } });
        await circ(slide, x + w / 2, 2.55, 1.0, i === 1 ? GOLD : GREEN, steps[i][0], i === 1 ? GREEN : WHITE);
        T(slide, String(i + 1), x + w - 0.45, 1.9, 0.35, 0.35, { size: 16, bold: true, color: GOLD });
        T(slide, steps[i][1], x + 0.1, 3.3, w - 0.2, 0.45, { size: 20, bold: true, color: GREEN, align: "center" });
        T(slide, steps[i][2], x + 0.15, 3.8, w - 0.3, 0.95, { size: 14, color: INK, align: "center" });
        if (i < 4) await arrowL(slide, x - gap / 2, 3.3, GOLD, 0.3);
      }
      const chips = [["دخول/خروج تلقائي بحسب آخر حركة", GREEN2], ["تجاهل التكرار خلال دقيقتين", GREEN], ["عتبة التطابق قابلة للضبط", GREEN3]];
      for (let i = 0; i < 3; i++) chip(slide, chips[i][0], rx(i, 3, 3.9, 0.25), 5.35, 3.9, chips[i][1], WHITE, 0.55);
      card(slide, 0.6, 6.1, 12.13, 0.75, { fill: TINT });
      T(slide, "المدير يسجّل الوجه مرة واحدة، ويعمل جهاز الحضور بعدها تلقائياً. الاختبار الوظيفي نجح على الجوال، ومعايرة الدقة كمّياً من العمل المستقبلي.", 0.85, 6.18, 11.6, 0.6, { size: 14, color: INK, valign: "middle" });
    }

    else if (id === 9) {
      await frame(slide, s, "الحضور دون اتصال");
      const steps = [
        ["FaPlugCircleXmark", "انقطاع الاتصال", "الجوال مثبّت كتطبيق PWA وفيه حزمة تحدّيات موقّعة"],
        ["FaMobileScreen", "التقاط محلي", "لقطات مشفّرة على الجهاز، بلا مطابقة عليه"],
        ["FaRotate", "عودة الاتصال", "مزامنة تلقائية ومعها وقت الالتقاط الفعلي"],
        ["FaShieldHalved", "تحقق الخادم", "التحدّي والتوقيت والمطابقة مع موظفي المدرسة"],
        ["FaUserCheck", "مراجعة المدير", "الحالات المشكوك فيها تظهر للقرار البشري"],
      ];
      const w = 2.3, gap = 0.2;
      for (let i = 0; i < 5; i++) {
        const x = rx(i, 5, w, gap);
        card(slide, x, 1.85, w, 3.5, { fill: i === 4 ? TINT : WHITE });
        await circ(slide, x + w / 2, 2.65, 1.0, [RED, BLUE, GREEN2, GREEN, GOLD][i], steps[i][0], i === 4 ? GREEN : WHITE);
        T(slide, steps[i][1], x + 0.1, 3.4, w - 0.2, 0.45, { size: 19, bold: true, color: GREEN, align: "center" });
        T(slide, steps[i][2], x + 0.15, 3.95, w - 0.3, 1.3, { size: 14, color: INK, align: "center" });
        if (i < 4) await arrowL(slide, x - gap / 2, 3.6, GOLD, 0.3);
      }
      const nums = [["72", "ساعة صلاحية الحزمة"], ["150", "تحدٍّ في كل حزمة"], ["7", "أيام لحذف غير المراجَع"]];
      for (let i = 0; i < 3; i++) {
        const x = rx(i, 3, 3.9, 0.25);
        slide.addShape(SHAPE.roundRect, { x, y: 5.75, w: 3.9, h: 1.1, rectRadius: 0.12, fill: { color: GREEN }, line: { color: GREEN, width: 0 }, shadow: sh() });
        T(slide, nums[i][0], x + 2.4, 5.8, 1.35, 1.0, { size: 40, bold: true, color: GOLD2, align: "center", valign: "middle" });
        T(slide, nums[i][1], x + 0.15, 5.95, 2.3, 0.8, { size: 15, color: WHITE, valign: "middle" });
      }
    }

    else if (id === 10) {
      await frame(slide, s, "الجداول والنصاب");
      shot(slide, "../report/screenshots/04_attendance.png", 0.5, 1.7, 5.6, 5.1, 2200, 2000);
      T(slide, "تصنيف الحضور اليومي", 6.4, 1.65, 6.33, 0.4, { size: 20, bold: true, color: GREEN });
      const st = [["حاضر", GREEN3], ["متأخر", AMBER], ["خروج مبكر", ORANGE], ["تسجيل ناقص", PURPLE], ["غياب محتمل", RED]];
      for (let i = 0; i < 5; i++) chip(slide, st[i][0], rx(i, 5, 1.2, 0.07, 0.6), 2.15, 1.2, st[i][1], WHITE, 0.46);
      T(slide, "النظام لا يقرّر «غائب» آلياً، بل يقترح «غياب محتمل» ويراجعه المدير، ومع كل حالة سبب مكتوب.", 6.4, 2.75, 6.33, 0.8, { size: 15, color: INK });
      T(slide, "النصاب الأسبوعي للمعلم المثبّت", 6.4, 3.7, 6.33, 0.4, { size: 20, bold: true, color: GREEN });
      const q = [["22", "أقل من عشر سنوات"], ["21", "من عشر إلى تسع عشرة"], ["19", "عشرون سنة فأكثر"]];
      for (let i = 0; i < 3; i++) {
        const w = 2.0, x = rx(i, 3, w, 0.17, 0.6);
        slide.addShape(SHAPE.roundRect, { x, y: 4.2, w, h: 1.5, rectRadius: 0.14, fill: { color: GREEN }, line: { color: GREEN, width: 0 }, shadow: sh() });
        T(slide, q[i][0], x, 4.25, w, 0.85, { size: 44, bold: true, color: GOLD2, align: "center", valign: "middle" });
        T(slide, q[i][1], x, 5.1, w, 0.45, { size: 14, color: WHITE, align: "center" });
      }
      card(slide, 6.4, 5.95, 6.33, 0.85, { fill: TINT });
      T(slide, "الوكيل: نصابه ساعات تكليفه، وقد يغطيها في أكثر من مدرسة. والشرائح من الإعدادات لا من الكود.", 6.6, 6.0, 5.95, 0.75, { size: 14, color: INK, valign: "middle" });
    }

    else if (id === 11) {
      await frame(slide, s, "المساعد الآلي");
      shot(slide, "../report/screenshots/21_timetable_assistant_crop.png", 0.5, 1.65, 4.6, 5.2, 1595, 1875);
      T(slide, "ثلاثة أنماط للتوليد", 5.4, 1.65, 7.33, 0.4, { size: 20, bold: true, color: GREEN });
      const md = [["FaSchool", "كل المدرسة", "برنامج جديد، ما عدا الحصص المنفّذة"], ["FaPuzzlePiece", "الناقص فقط", "معلم أو مادة جديدة"], ["FaUserClock", "معلمون محددون", "غياب أو تغيّر أيام الدوام"]];
      for (let i = 0; i < 3; i++) {
        const w = 2.3;
        card(slide, 5.4 + (2 - i) * 2.5, 2.15, w, 1.75);
        await circ(slide, 5.4 + (2 - i) * 2.5 + w / 2, 2.6, 0.62, i === 2 ? GOLD : GREEN, md[i][0], i === 2 ? GREEN : WHITE);
        T(slide, md[i][1], 5.4 + (2 - i) * 2.5 + 0.1, 3.0, w - 0.2, 0.35, { size: 15, bold: true, color: GREEN, align: "center" });
        T(slide, md[i][2], 5.4 + (2 - i) * 2.5 + 0.1, 3.35, w - 0.2, 0.5, { size: 12, color: MUTED, align: "center" });
      }
      T(slide, "القواعد", 5.4, 4.15, 7.33, 0.4, { size: 20, bold: true, color: GREEN });
      chip(slide, "صلبة: لا تعارض، أيام التوفر", 9.6, 4.65, 3.13, GREEN, WHITE, 0.46);
      chip(slide, "ناعمة: الثقيل أولاً، قلّة الفجوات", 6.3, 4.65, 3.2, GOLD, GREEN, 0.46);
      const stt = [["179", "حصة بلا تعارض"], ["61 ← 27", "فجوات المعلمين"], ["مسودة", "حتى يعتمد المدير"]];
      for (let i = 0; i < 3; i++) {
        const w = 2.3, x = 5.4 + (2 - i) * 2.5;
        slide.addShape(SHAPE.roundRect, { x, y: 5.4, w, h: 1.35, rectRadius: 0.12, fill: { color: GREEN }, line: { color: GREEN, width: 0 }, shadow: sh() });
        T(slide, stt[i][0], x, 5.45, w, 0.75, { size: 28, bold: true, color: GOLD2, align: "center", valign: "middle" });
        T(slide, stt[i][1], x, 6.2, w, 0.4, { size: 13, color: WHITE, align: "center" });
      }
    }

    else if (id === 12) {
      await frame(slide, s, "الطلبات الإدارية");
      const st = [
        ["FaPaperPlane", "تقديم", "المدرسة ترفع الطلب"],
        ["FaMagnifyingGlass", "مراجعة", "المديرية تدرسه"],
        ["FaCircleCheck", "قرار", "قبول أو رفض بسبب"],
        ["FaScrewdriverWrench", "تنفيذ", "الدائرة المختصة"],
        ["FaLock", "إغلاق", "بتأكيد المدرسة"],
      ];
      const w = 2.2, gap = 0.28;
      for (let i = 0; i < 5; i++) {
        const x = rx(i, 5, w, gap);
        card(slide, x, 1.75, w, 2.15);
        await circ(slide, x + w / 2, 2.4, 0.85, i === 4 ? GOLD : GREEN, st[i][0], i === 4 ? GREEN : WHITE);
        T(slide, st[i][1], x, 3.0, w, 0.4, { size: 20, bold: true, color: GREEN, align: "center" });
        T(slide, st[i][2], x + 0.1, 3.42, w - 0.2, 0.4, { size: 14, color: MUTED, align: "center" });
        if (i < 4) await arrowL(slide, x - gap / 2, 2.8, GOLD, 0.3);
      }
      // return loop note
      card(slide, rx(1, 5, w, gap) , 4.1, w * 2 + gap, 0.55, { fill: "FFF4E0", line: "EAD3A0", shadow: false });
      T(slide, "إعادة للتوضيح ثم تعود للمراجعة", rx(1, 5, w, gap) + 0.1, 4.1, w * 2 + gap - 0.2, 0.55, { size: 14, bold: true, color: "8A5A0A", align: "center", valign: "middle" });
      // departments
      T(slide, "تحويل الطلب للدائرة المختصة", 0.6, 4.95, 12.13, 0.4, { size: 20, bold: true, color: GREEN });
      const dep = [["FaBuilding", "الأبنية والصيانة", "طلبات الصيانة والتجهيزات"], ["FaChartPie", "التخطيط والإحصاء", "المؤشرات والتقارير المركزية"], ["FaUsersGear", "الشؤون الإدارية", "الكوادر وحسابات المعلمين"]];
      for (let i = 0; i < 3; i++) {
        const w2 = 3.9, x = rx(i, 3, w2, 0.215);
        card(slide, x, 5.45, w2, 1.4, { fill: TINT });
        await circ(slide, x + w2 - 0.7, 6.15, 0.75, i === 0 ? GREEN : i === 1 ? GREEN2 : GREEN3, dep[i][0]);
        T(slide, dep[i][1], x + 0.2, 5.75, w2 - 1.65, 0.4, { size: 18, bold: true, color: GREEN });
        T(slide, dep[i][2], x + 0.2, 6.2, w2 - 1.65, 0.55, { size: 14, color: MUTED });
      }
    }

    else if (id === 13) {
      await frame(slide, s, "خوارزمية الأولوية");
      const f = [
        ["FaTriangleExclamation", "الخطورة", "من 1 إلى 5"],
        ["FaUserGroup", "المتأثرون", "نسبتهم من طلاب المدرسة"],
        ["FaHourglassHalf", "مدة الانتظار", "حتى ضعف عتبة التأخر"],
        ["FaBuildingCircleExclamation", "هشاشة المدرسة", "غياب محتمل وطلبات مفتوحة"],
        ["FaRepeat", "التكرار", "نفس النوع خلال 180 يوماً"],
        ["FaGraduationCap", "أهمية الصف", "البكالوريا أعلى الصفوف"],
      ];
      for (let i = 0; i < 6; i++) {
        const col = i % 2, row = Math.floor(i / 2);
        const w = 3.95, h = 1.52, x = rx(col, 2, w, 0.23, 0.6), y = 1.7 + row * (h + 0.2);
        card(slide, x, y, w, h);
        await circ(slide, x + w - 0.6, y + 0.55, 0.7, i === 5 ? GOLD : GREEN, f[i][0], i === 5 ? GREEN : WHITE);
        T(slide, f[i][1], x + 0.15, y + 0.9, w - 0.3, 0.35, { size: 17, bold: true, color: GREEN });
        T(slide, f[i][2], x + 0.15, y + 1.2, w - 0.3, 0.3, { size: 12, color: MUTED });
      }
      // converge to result card (left)
      slide.addShape(SHAPE.roundRect, { x: 0.6, y: 1.7, w: 3.55, h: 5.0, rectRadius: 0.18, fill: { color: GREEN }, line: { color: GOLD, width: 2 }, shadow: sh() });
      await circ(slide, 2.375, 2.8, 1.1, GOLD, "FaRankingStar", GREEN);
      T(slide, "ترتيب الطلبات", 0.8, 3.65, 3.15, 0.5, { size: 22, bold: true, color: WHITE, align: "center" });
      T(slide, "عوامل مطبَّعة بين 0 و1، بأوزان قابلة للضبط من الإعدادات", 0.85, 4.25, 3.05, 1.0, { size: 15, color: "DCEBE4", align: "center" });
      chip(slide, "تعليل نصي لكل نتيجة", 0.95, 5.55, 2.85, GOLD, GREEN, 0.5);
      chip(slide, "تُحسب عند العرض", 0.95, 6.2, 2.85, GREEN3, WHITE, 0.5);
      await arrowL(slide, 4.35, 4.3, GOLD, 0.4);
    }

    else if (id === 14) {
      await frame(slide, s, "الترفيع");
      shot(slide, "../report/screenshots/24_promotion_school_crop.png", 0.5, 1.65, 4.6, 5.2, 1720, 2050);
      T(slide, "من المحصّلات إلى شعب السنة القادمة", 5.4, 1.65, 7.33, 0.4, { size: 20, bold: true, color: GREEN });
      const st = [["FaCalculator", "حساب آلي", "معدل الفصلين"], ["FaUserPen", "مراجعة المدير", "استثناء بسبب"], ["FaStamp", "اعتماد المديرية", "أو إعادة بملاحظة"], ["FaPeopleArrows", "توزيع متوازن", "شعب السنة القادمة"]];
      for (let i = 0; i < 4; i++) {
        const w = 1.7, x = 5.4 + (3 - i) * 1.88;
        card(slide, x, 2.15, w, 1.75);
        await circ(slide, x + w / 2, 2.6, 0.62, i === 3 ? GOLD : GREEN, st[i][0], i === 3 ? GREEN : WHITE);
        T(slide, st[i][1], x + 0.05, 3.0, w - 0.1, 0.35, { size: 14, bold: true, color: GREEN, align: "center" });
        T(slide, st[i][2], x + 0.05, 3.35, w - 0.1, 0.45, { size: 12, color: MUTED, align: "center" });
        if (i < 3) await arrowL(slide, x - 0.09, 3.0, GOLD, 0.22);
      }
      T(slide, "الشروط قابلة للضبط من الإعدادات", 5.4, 4.15, 7.33, 0.4, { size: 20, bold: true, color: GREEN });
      chip(slide, "علامة النجاح والمعدل الأدنى: 50", 9.3, 4.65, 3.43, GREEN, WHITE, 0.46);
      chip(slide, "حتى مادتين راسبتين", 6.3, 4.65, 2.8, GREEN2, WHITE, 0.46);
      chip(slide, "إعادة مرة بالحلقة ثم نقل", 9.3, 5.2, 3.43, GOLD, GREEN, 0.46);
      chip(slide, "البكالوريا والدورة التكميلية", 6.3, 5.2, 2.8, GOLD, GREEN, 0.46);
      card(slide, 5.4, 5.9, 7.33, 0.9, { fill: TINT });
      T(slide, "القرار للبشر: النظام يقترح، المدير يستثني بسبب، والمديرية تعتمد. والوزارة ترى أرقاماً مجمّعة فقط.", 5.6, 5.95, 6.93, 0.8, { size: 14, color: INK, valign: "middle" });
    }

    else if (id === 15) {
      await frame(slide, s, "المراسلات ونماذج الأسئلة");
      T(slide, "التعاميم والإشعارات", 0.6, 1.7, 12.13, 0.4, { size: 20, bold: true, color: GREEN });
      const n = [["FaLandmark", "الوزارة", "تراسل المديريات"], ["FaBuildingColumns", "المديرية", "تحيل التعميم لمدارسها بنقرة"], ["FaSchool", "المدارس", "تفتح وتؤكّد الاستلام"]];
      const w = 3.5, gap = 0.82;
      for (let i = 0; i < 3; i++) {
        const x = rx(i, 3, w, gap);
        card(slide, x, 2.2, w, 1.55);
        await circ(slide, x + w - 0.75, 2.98, 0.85, [GREEN, GREEN2, GREEN3][i], n[i][0]);
        T(slide, n[i][1], x + 0.2, 2.6, w - 1.7, 0.4, { size: 20, bold: true, color: GREEN });
        T(slide, n[i][2], x + 0.2, 3.07, w - 1.7, 0.55, { size: 14, color: MUTED });
        if (i < 2) await arrowL(slide, x - gap / 2, 2.98, GOLD, 0.4);
      }
      chip(slide, "من فتح ومتى", rx(0, 3, 3.9, 0.215), 3.95, 3.9, GREEN2, WHITE, 0.5);
      chip(slide, "تأكيد الاستلام لكل جهة", rx(1, 3, 3.9, 0.215), 3.95, 3.9, GREEN, WHITE, 0.5);
      chip(slide, "تعميم لا يُعدَّل بعد الإرسال", rx(2, 3, 3.9, 0.215), 3.95, 3.9, GREEN3, WHITE, 0.5);
      T(slide, "نماذج الأسئلة السرّية", 0.6, 4.7, 12.13, 0.4, { size: 20, bold: true, color: GREEN });
      const e = [["FaChalkboardUser", "المعلم يرسل", "نموذج المذاكرة أو الفحص مباشرة"], ["FaFileShield", "ملف مشفّر", "مشفّر على القرص"], ["FaUserTie", "المدير وحده يقرأ", "ويستلمه أو يعيده بسبب"], ["FaClipboardList", "كل تنزيل مسجّل", "في سجل التدقيق"]];
      const w2 = 2.85;
      for (let i = 0; i < 4; i++) {
        const x = rx(i, 4, w2, 0.243);
        card(slide, x, 5.2, w2, 1.65, { fill: i === 1 ? TINT : WHITE });
        await circ(slide, x + w2 - 0.6, 5.75, 0.7, i % 2 ? GOLD : GREEN, e[i][0], i % 2 ? GREEN : WHITE);
        T(slide, e[i][1], x + 0.15, 6.15, w2 - 0.3, 0.35, { size: 16, bold: true, color: GREEN });
        T(slide, e[i][2], x + 0.15, 6.5, w2 - 0.3, 0.3, { size: 12, color: MUTED });
      }
    }

    else if (id === 16) {
      await frame(slide, s, "التقارير والمؤشرات");
      shot(slide, "../report/screenshots/19_central_filters.png", 0.5, 1.7, 5.7, 5.1, 2200, 2000);
      const r = [["FaUserCheck", "تقرير المعلم الشهري", "يعتمده المدير بعد مراجعة التصحيحات"], ["FaSchool", "تقرير المدرسة", "حضور ونصاب وطلبات"], ["FaEnvelopeOpenText", "تقرير الطلبات", "الحالة والمتأخر وأيام الإنجاز"], ["FaGlobe", "التقرير المركزي", "فلاتر الفترة والمديرية والحلقة"]];
      for (let i = 0; i < 4; i++) {
        const y = 1.7 + i * 1.12;
        card(slide, 6.5, y, 6.23, 0.98);
        await circ(slide, 12.2, y + 0.49, 0.65, i % 2 ? GREEN2 : GREEN, r[i][0]);
        T(slide, r[i][1], 6.65, y + 0.14, 4.9, 0.38, { size: 17, bold: true, color: GREEN });
        T(slide, r[i][2], 6.65, y + 0.54, 4.9, 0.35, { size: 13, color: MUTED });
      }
      chip(slide, "Excel", rx(0, 3, 1.95, 0.2, 0.6), 6.25, 1.95, GREEN, WHITE, 0.5);
      chip(slide, "PDF", rx(1, 3, 1.95, 0.2, 0.6), 6.25, 1.95, GREEN2, WHITE, 0.5);
      chip(slide, "رقم واحد للّوحة والتقرير", 6.5, 6.25, 1.95, GOLD, GREEN, 0.5);
    }

    else if (id === 17) {
      await frame(slide, s, "الذكاء الاصطناعي لدعم القرار");
      // left & right big cards
      const w = 5.95;
      const cols = [
        { x: rx(0, 2, w, 0.23), ic: "FaRankingStar", title: "مؤشر الأداء والاحتياج", sub: "درجة لكل مدرسة مع تعليل بالعوامل", chips: [["الحضور", GREEN], ["النصاب", GREEN2], ["سرعة الطلبات", GREEN3], ["المحصّلات", GOLD]], foot: "الاحتياج: نقص كادر، غياب محتمل، طلبات متأخرة، تراجع النتائج" },
        { x: rx(1, 2, w, 0.23), ic: "FaMagnifyingGlassChart", title: "كشف الشذوذ بالحضور", sub: "أنماط غير طبيعية مع الأرقام التي سببتها", chips: [["غياب 3 أيام متتالية", RED], ["ارتفاع غياب المدرسة", ORANGE], ["تأخر بيوم محدد", AMBER], ["تسجيل ناقص متكرر", PURPLE]], foot: "مقياس إحصائي لارتفاع الغياب مقابل الأسابيع السابقة" },
      ];
      for (const c of cols) {
        card(slide, c.x, 1.7, w, 4.15);
        await circ(slide, c.x + w - 0.85, 2.5, 1.0, GREEN, c.ic);
        T(slide, c.title, c.x + 0.3, 2.15, w - 1.95, 0.45, { size: 22, bold: true, color: GREEN });
        T(slide, c.sub, c.x + 0.3, 2.68, w - 1.95, 0.6, { size: 14, color: MUTED });
        for (let i = 0; i < 4; i++) {
          const col = i % 2, row = Math.floor(i / 2);
          chip(slide, c.chips[i][0], c.x + w - 0.3 - 2.7 - col * 2.85, 3.55 + row * 0.7, 2.7, c.chips[i][1], WHITE, 0.52);
        }
        T(slide, c.foot, c.x + 0.3, 5.0, w - 0.6, 0.75, { size: 14, color: INK });
      }
      const ribbon = [["FaWifi", "محلي بلا إنترنت"], ["FaCommentSlash", "بلا نماذج لغوية"], ["FaUserCheck", "القرار للإنسان"]];
      for (let i = 0; i < 3; i++) {
        const x = rx(i, 3, 3.9, 0.215);
        slide.addShape(SHAPE.roundRect, { x, y: 6.1, w: 3.9, h: 0.75, rectRadius: 0.12, fill: { color: GREEN }, line: { color: GREEN, width: 0 }, shadow: sh() });
        slide.addImage({ data: await icon(ribbon[i][0], GOLD2), x: x + 3.9 - 0.65, y: 6.28, w: 0.4, h: 0.4 });
        T(slide, ribbon[i][1], x + 0.2, 6.1, 2.9, 0.75, { size: 17, bold: true, color: WHITE, valign: "middle" });
      }
    }

    else if (id === 18) {
      await frame(slide, s, "الاختبارات والجودة");
      slide.addChart(pres.charts.BAR, [{ name: "العدد", labels: ["حيوية الوجه", "دون اتصال", "صلاحيات API", "خوارزميات"], values: [10, 38, 110, 72] }], {
        x: 0.6, y: 1.75, w: 6.3, h: 5.0, barDir: "bar", chartColors: [GREEN], showValue: true, dataLabelPosition: "outEnd", dataLabelColor: INK, dataLabelFontSize: 14, dataLabelFontFace: FONT,
        catAxisLabelColor: INK, catAxisLabelFontSize: 14, catAxisLabelFontFace: FONT, valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false,
        showTitle: true, title: "عدد الاختبارات", titleColor: GREEN, titleFontSize: 16, titleFontFace: FONT, barGapWidthPct: 45,
      });
      const f = [["FaVialCircleCheck", "اختبارات حقيقية للخوارزميات", "التصنيف، الأولوية، الأداء، الشذوذ، الترفيع"], ["FaShieldHalved", "فحوصات أمنية", "توكن معدّل، حساب معطّل، حقن SQL، قفل الدخول"], ["FaDatabase", "بيانات تجريبية", "مديريتان و8 مدارس و1200 طالب مع حالات شاذة مزروعة"]];
      for (let i = 0; i < 3; i++) {
        const y = 1.75 + i * 1.73;
        card(slide, 7.2, y, 5.53, 1.55);
        await circ(slide, 12.0, y + 0.78, 0.8, GREEN, f[i][0]);
        T(slide, f[i][1], 7.35, y + 0.22, 4.1, 0.4, { size: 18, bold: true, color: GREEN });
        T(slide, f[i][2], 7.35, y + 0.7, 4.1, 0.75, { size: 14, color: INK });
      }
    }

    else if (id === 19) {
      await frame(slide, s, "ما يميّز المشروع");
      const f6 = [
        ["FaLightbulb", "قرار مفسَّر", "كل مؤشر أو تنبيه معه أرقامه وسببه، والإنسان هو من يقرّر"],
        ["FaDatabase", "القواعد داخل القاعدة", "triggers تمنع تعديل الحضور الخام والكشوف المرفوعة والقرارات المعتمدة"],
        ["FaUserShield", "الخصوصية من التصميم", "لا صور وجوه، والوزارة بلا أسماء، والملفات الحساسة مشفّرة"],
        ["FaWifi", "يعمل دون إنترنت", "جهاز حضور PWA يخزّن بياناته مشفّرة ويزامنها عند عودة الاتصال"],
        ["FaCloudArrowUp", "منشور فعلاً", "يعمل على Cloudflare مع قاعدة سحابية، ومن الجوال"],
        ["FaVialCircleCheck", "مُختبر", "82 اختبار وحدة، و110 فحص صلاحيات، وأكثر من 400 حالة تكامل"],
      ];
      for (let i = 0; i < 6; i++) {
        const col = i % 3, row = Math.floor(i / 3);
        const w = 3.9, h = 2.3, x = rx(col, 3, w, 0.215), y = 1.75 + row * (h + 0.25);
        card(slide, x, y, w, h);
        await circ(slide, x + w - 0.65, y + 0.65, 0.85, i % 2 ? GREEN2 : GREEN, f6[i][0]);
        T(slide, f6[i][1], x + 0.2, y + 0.38, w - 1.5, 0.55, { size: 19, bold: true, color: GREEN, valign: "middle" });
        T(slide, f6[i][2], x + 0.25, y + 1.2, w - 0.5, 1.0, { size: 14, color: INK });
      }
    }

    else if (id === 20) {
      await frame(slide, s, "عرض حي");
      const st = [
        ["أ", "مدير المدرسة", "principal1", "تصنيف الحضور وأسبابه، واقتراح تصحيح", "FaPersonChalkboard"],
        ["أ", "جهاز الحضور", "من الجوال", "مسح وجه معلم، أو الإدخال اليدوي إن تعذّرت الكاميرا", "FaCamera"],
        ["ب", "المساعد الآلي", "principal1", "توليد مسودة برنامج ومعاينة شعبة قبل الاعتماد", "FaWandMagicSparkles"],
        ["ب", "المديرية", "directorate.admin", "أولوية الطلبات وتعليلها، وتحويل طلب لدائرة", "FaBuildingColumns"],
        ["ب", "الوزارة", "ministry.admin", "مؤشرات المديريات المجمّعة والمراسلات", "FaLandmark"],
      ];
      const w = 2.3, gap = 0.16;
      for (let i = 0; i < 5; i++) {
        const x = rx(i, 5, w, gap);
        card(slide, x, 1.75, w, 4.1);
        slide.addShape(SHAPE.roundRect, { x: x + 0.2, y: 1.95, w: 0.7, h: 0.7, rectRadius: 0.35, fill: { color: st[i][0] === "أ" ? GREEN : "8A6D1F" }, line: { color: GREEN, width: 0 } });
        T(slide, st[i][0], x + 0.2, 1.95, 0.7, 0.7, { size: 24, bold: true, color: WHITE, align: "center", valign: "middle" });
        await circ(slide, x + w - 0.7, 2.3, 0.85, i % 2 ? GREEN2 : GREEN, st[i][4]);
        T(slide, st[i][1], x + 0.2, 3.1, w - 0.4, 0.45, { size: 18, bold: true, color: GREEN });
        slide.addShape(SHAPE.roundRect, { x: x + 0.2, y: 3.7, w: w - 0.4, h: 0.45, rectRadius: 0.08, fill: { color: TINT }, line: { color: LINE, width: 1 } });
        T(slide, st[i][2], x + 0.2, 3.7, w - 0.4, 0.45, { size: 12, bold: true, color: GREEN2, align: "center", valign: "middle", extra: { rtlMode: false } });
        T(slide, st[i][3], x + 0.2, 4.35, w - 0.4, 1.9, { size: 14, color: INK });
      }
      card(slide, 0.6, 6.05, 12.13, 0.8, { fill: "FFF4E0", line: "EAD3A0", shadow: false });
      T(slide, "كلمة سر كل الحسابات التجريبية", 7.3, 6.05, 5.2, 0.8, { size: 16, bold: true, color: "8A5A0A", valign: "middle" });
      T(slide, "Test@1234", 3.5, 6.05, 3.5, 0.8, { size: 20, bold: true, color: "8A5A0A", align: "center", valign: "middle", extra: { rtlMode: false } });
    }

    else if (id === 21) {
      await frame(slide, s, "الخلاصة");
      const cols = [
        { ic: "FaCircleCheck", col: GREEN, title: "ما أنجزناه", items: ["حضور بالوجه ودون اتصال", "نصاب وجداول وطلبات ومراسلات", "تقارير ولوحة مؤشرات", "خوارزميات دعم القرار", "منشور على الإنترنت"] },
        { ic: "FaHourglassHalf", col: "8A6D1F", title: "ما لم يكتمل", items: ["معايرة دقة الوجه (FAR/FRR)", "اختبار ملفات Docker", "إدارة المواد من الواجهة", "تكليف المعلم الوكيل بمدرسة ثانية"] },
        { ic: "FaRocket", col: GREEN3, title: "مستقبلاً", items: ["تطبيق جوال أصلي", "تكامل مع أنظمة الوزارة", "استعادة كلمة المرور ذاتياً", "سيرفر خاص لخدمة الوجه"] },
      ];
      for (let i = 0; i < 3; i++) {
        const w = 3.9, x = rx(i, 3, w, 0.215), c = cols[i];
        card(slide, x, 1.75, w, 5.1);
        slide.addShape(SHAPE.roundRect, { x, y: 1.75, w, h: 1.2, rectRadius: 0.12, fill: { color: c.col }, line: { color: c.col, width: 0 } });
        await circ(slide, x + w - 0.75, 2.35, 0.8, WHITE, c.ic, c.col);
        T(slide, c.title, x + 0.3, 2.0, w - 1.8, 0.7, { size: 22, bold: true, color: WHITE, valign: "middle" });
        c.items.forEach((t, j) => {
          slide.addShape(SHAPE.ellipse, { x: x + w - 0.45, y: 3.3 + j * 0.69 + 0.1, w: 0.14, h: 0.14, fill: { color: GOLD }, line: { color: GOLD, width: 0 } });
          T(slide, t, x + 0.25, 3.2 + j * 0.69, w - 0.9, 0.5, { size: 16, color: INK, valign: "middle" });
        });
      }
    }

    slide.addNotes(`[${spk[s.speaker]} — ${s.min} د]\n` + s.script.join("\n\n"));
  }

  const OUT = path.join(__dirname, "Defense_Presentation_generated.pptx");
  await pres.writeFile({ fileName: OUT });
  // pptxgenjs drops rtl="1" on some paragraphs; add it to every right-aligned paragraph.
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT));
  for (const name of Object.keys(zip.files)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) continue;
    let xml = await zip.file(name).async("string");
    xml = xml.replace(/<a:pPr (?![^>]*rtl=)([^>]*algn="r"[^>]*)>/g, '<a:pPr rtl="1" $1>');
    zip.file(name, xml);
  }
  fs.writeFileSync(OUT, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("wrote", OUT);
}
main().catch((e) => { console.error(e); process.exit(1); });
