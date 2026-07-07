// 簡報生成：LLM 產生結構化大綱 → Reveal.js HTML（可直接開啟播放）+ PPTX（可下載編輯）。
// 版型系統移植自 FDE 專案（~/Documents/AI/FDE/app/services/slides.py），
// 依內容性質選版型（bullets/cards/timeline/kpi/compare/flow），讓簡報有視覺層次。

export type SlideLayout = "bullets" | "cards" | "timeline" | "kpi" | "compare" | "flow" | "chart";

export interface Slide {
  title: string;
  layout: SlideLayout;
  bullets: string[];
  items: Record<string, string>[];
  meta: Record<string, string>;
  notes: string;
}

export interface Deck {
  title: string;
  subtitle: string;
  slides: Slide[];
  coverImage?: string;
}

// imageSlides：要求 LLM 標記插圖的投影片張數上限；withCover：是否要求封面主視覺描述
export function deckPrompt(imageSlides: number, withCover: boolean): string {
  const coverField = withCover
    ? `\n  "cover_image_prompt": "封面主視覺的英文視覺描述，呼應簡報主題（不含文字/文字元素）",`
    : "";
  const imageRule =
    imageSlides > 0
      ? `- 從中挑 ${imageSlides === 1 ? "1" : `1-${imageSlides}`} 張最適合搭配插圖的投影片（概念性強、非數據類，如 bullets/flow/cards），在其 meta 加入 "image_prompt"（英文視覺描述，不含文字/文字元素），其餘投影片不要加此欄位`
      : `- 不要在任何投影片的 meta 加入 "image_prompt"`;
  return `你是專業的簡報設計師，請根據來源內容規劃一份簡報大綱。
用繁體中文產出 JSON（只輸出 JSON）：
{
  "title": "簡報主標題",
  "subtitle": "副標（一句話說明主旨）",${coverField}
  "slides": [
    {"title": "投影片標題", "layout": "版型", "bullets": [...], "items": [...], "meta": {...}, "notes": "講者口語提示"}
  ]
}

每張投影片依內容性質選最合適的 layout，並填對應欄位（其餘欄位留空）：
- "bullets"  一般要點。填 bullets:["重點1","重點2"]（每張 3-5 點）
- "cards"    並列的概念/特性/子主題（3 項）。填 items:[{"title":"小標","desc":"一句說明"}]
- "timeline" 時間序列/階段/流程步驟（依序）。填 items:[{"date":"時間點","text":"內容"}]
- "kpi"      量化數據/關鍵指標（2-4 項）。填 items:[{"num":"數字","label":"說明"}]
- "compare"  前後對比/優缺點/A vs B。填 items:[{"left":"左欄項","right":"右欄項"}]，meta:{"left_label":"左標題","right_label":"右標題"}
- "flow"     架構/流程/因果鏈（2-4 節點，依序）。填 items:[{"title":"節點名","sub":"說明"}]
- "chart"    來源中有可比較的數列/趨勢數據（3-8 項）。填 items:[{"label":"類別/時間點","value":數字}]，meta:{"chart_type":"bar|line|pie"}（趨勢用 line，佔比用 pie，其餘用 bar）。**只用來源中真實出現的數字，絕不可自行捏造數據**

版型選擇指引：並列概念→cards；時間或階段→timeline；單一/少量關鍵指標→kpi；多項可比較的數列數據→chart；對比或優缺點→compare；流程或架構→flow；其餘→bullets。

要求：
- 8-12 張投影片，結構清楚（總覽 → 重點主題依序展開 → 結語回顧）
- 至少用到 3 種不同 layout，讓簡報有視覺層次
${imageRule}
- notes 寫給簡報者的口語提示
- 全文使用繁體中文，直接輸出 JSON，不要加程式碼框`;
}

export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function rBullets(sl: Slide): string {
  const lis = sl.bullets.map((b) => `<li>${esc(b)}</li>`).join("");
  return `<ul class="blist">${lis}</ul>`;
}

function rCards(sl: Slide): string {
  const cards = sl.items.map(
    (it) =>
      `<div class="adv-card fragment"><div class="adv-title">${esc(it.title)}</div><div class="adv-desc">${esc(it.desc)}</div></div>`
  );
  return `<div class="adv-grid cols-${Math.min(cards.length || 1, 4)}">${cards.join("")}</div>`;
}

function rTimeline(sl: Slide): string {
  const items = sl.items.map(
    (it) => `<div class="timeline-item fragment"><div class="ti-date">${esc(it.date)}</div><div class="ti-text">${esc(it.text)}</div></div>`
  );
  return `<div class="timeline">${items.join("")}</div>`;
}

function rKpi(sl: Slide): string {
  const cards = sl.items.map(
    (it) => `<div class="stat-card fragment"><div class="num">${esc(it.num)}</div><div class="label">${esc(it.label)}</div></div>`
  );
  return `<div class="stat-row">${cards.join("")}</div>`;
}

function rFlow(sl: Slide): string {
  const nodes: string[] = [];
  sl.items.forEach((it, i) => {
    if (i) nodes.push('<div class="flow-arrow">→</div>');
    const mid = i > 0 && i < sl.items.length - 1 ? " mid" : "";
    nodes.push(
      `<div class="flow-node${mid} fragment"><div class="fn-title">${esc(it.title)}</div><div class="fn-sub">${esc(it.sub)}</div></div>`
    );
  });
  return `<div class="flow">${nodes.join("")}</div>`;
}

function rCompare(sl: Slide, idx: number): string {
  const ll = esc(sl.meta.left_label || "現況");
  const rl = esc(sl.meta.right_label || "方案");
  const left = sl.items.map((it) => `<li>${esc(it.left)}</li>`).join("");
  const right = sl.items.map((it) => `<li>${esc(it.right)}</li>`).join("");
  return (
    `<div class="viz-wrap"><div class="viz-pane viz-before"><span class="viz-tag l">${ll}</span><ul>${left}</ul></div>` +
    `<div class="viz-pane viz-after" id="viz-after-${idx}"><span class="viz-tag r">${rl}</span><ul>${right}</ul></div>` +
    `<div class="viz-divider" id="viz-divider-${idx}"></div></div>` +
    `<input class="viz-slider" data-idx="${idx}" type="range" min="0" max="100" value="0">` +
    `<div class="viz-hint">← 拖曳滑桿，揭露${rl} →</div>`
  );
}

function rChart(sl: Slide): string {
  const type = ["bar", "line", "pie"].includes(sl.meta.chart_type) ? sl.meta.chart_type : "bar";
  const labels = sl.items.map((it) => String(it.label ?? ""));
  const values = sl.items.map((it) => Number(it.value) || 0);
  const data = JSON.stringify({ type, labels, values });
  return `<div class="chart-wrap"><canvas class="chart-canvas" width="760" height="360" data-chart="${esc(data)}"></canvas></div>`;
}

const RENDERERS: Record<string, (sl: Slide, i: number) => string> = {
  bullets: (sl) => rBullets(sl),
  cards: (sl) => rCards(sl),
  timeline: (sl) => rTimeline(sl),
  kpi: (sl) => rKpi(sl),
  flow: (sl) => rFlow(sl),
  compare: (sl, i) => rCompare(sl, i),
  chart: (sl) => rChart(sl),
};

export function renderHtml(deck: Deck): string {
  const coverImgAttr = deck.coverImage
    ? ` data-background-image="${esc(deck.coverImage)}" data-background-opacity="0.4"`
    : "";
  const sections: string[] = [
    `<section data-background-color="#0a0e16"${coverImgAttr} class="bg-hero"><div class="title-slide"><div class="tag">${esc(deck.subtitle) || "簡報"}</div><h1>${esc(deck.title)}</h1></div></section>`,
  ];
  deck.slides.forEach((sl, i0) => {
    const i = i0 + 1;
    const renderer = RENDERERS[sl.layout];
    let body = renderer ? renderer(sl, i) : "";
    if (!body || (sl.layout !== "bullets" && sl.items.length === 0)) body = rBullets(sl);
    if (sl.meta.image) {
      body = `<div class="slide-row"><div class="slide-col-text">${body}</div><div class="slide-col-img"><img src="${esc(sl.meta.image)}" alt=""></div></div>`;
    }
    const notes = sl.notes ? `<aside class="notes">${esc(sl.notes)}</aside>` : "";
    sections.push(
      `<section data-background-color="#0a0e16" class="bg-glow std"><span class="kicker">${String(i).padStart(2, "0")}</span><h2>${esc(sl.title)}</h2>${body}${notes}</section>`
    );
  });
  sections.push(
    `<section data-background-color="#0a0e16" class="bg-hero"><div class="end-slide"><h1>謝謝聆聽</h1><p class="tagline">${esc(deck.subtitle)}</p></div></section>`
  );
  return HTML_SHELL.replace("{{TITLE}}", esc(deck.title)).replace("{{SLIDES}}", sections.join("\n"));
}

const HTML_SHELL = `<!DOCTYPE html>
<html lang="zh-TW"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>{{TITLE}}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/reset.css" integrity="sha384-AJKv9Ui5SfA0VsFksFI9GuA1ztX9Ca3CLP6HGfX4YY/tYSVodC+PUszaQZFIlkuy" crossorigin="anonymous"/>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/reveal.css" integrity="sha384-YgvgKeZJykuztG+iQPoZHNZENTFZvOcOJ/uRzmJTje6GHYN9zAw+y5rx/L8MQKA/" crossorigin="anonymous"/>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/theme/night.css" integrity="sha384-Q9XI5NaX0hqK5y+JskI9jDNh8uHfYHD4uT8MI5rLL2TIoViEL2JvQMzyYQDRgPCP" crossorigin="anonymous"/>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700;900&display=swap" rel="stylesheet"/>
<style>
:root{--accent:#e8643a;--accent2:#4fc3f7;--success:#81c784;--warn:#ffb74d;--ink:#e8eef7;--muted:#9fb0c3;}
.reveal{font-family:'Noto Sans TC','Segoe UI',sans-serif;color:var(--ink);}
.reveal h1,.reveal h2{font-family:'Noto Sans TC','Segoe UI',sans-serif;font-weight:900;letter-spacing:-.02em;}
.reveal h1{font-size:2.0em;}
.reveal h2{font-size:1.35em;color:var(--accent2);margin-bottom:.5em;}
.reveal .progress{color:var(--accent2);height:4px;}
.reveal .slide-number{background:transparent;color:var(--muted);font-size:.5em;}
.reveal .fragment{opacity:.15;}.reveal .fragment.visible{opacity:1;}
.reveal-viewport{background:#0a0e16;}
.bg-glow{background:radial-gradient(circle at 18% 22%,rgba(79,195,247,.16),transparent 42%),radial-gradient(circle at 82% 78%,rgba(232,100,58,.12),transparent 46%),linear-gradient(140deg,#101826 0%,#0a0e16 60%);}
.bg-hero{background:radial-gradient(circle at 50% 40%,rgba(79,195,247,.22),transparent 55%),radial-gradient(circle at 80% 90%,rgba(232,100,58,.16),transparent 50%),linear-gradient(160deg,#16233a 0%,#0a0e16 70%);}
.reveal section.std{text-align:left;}
.kicker{display:inline-block;font-size:.4em;letter-spacing:.18em;color:var(--accent2);border:1px solid rgba(79,195,247,.4);border-radius:20px;padding:3px 12px;margin-bottom:.5em;}
.title-slide{text-align:center;}
.title-slide .tag{display:inline-block;background:var(--accent);color:#fff;padding:5px 16px;border-radius:20px;font-size:.42em;letter-spacing:.08em;margin-bottom:1em;font-weight:700;}
.title-slide h1{background:linear-gradient(90deg,#fff,#9fd8ff);-webkit-background-clip:text;-webkit-text-fill-color:transparent;}
.blist{list-style:none;padding:0;margin:.4em 0 0;}
.blist li{position:relative;padding:12px 0 12px 34px;font-size:.56em;line-height:1.5;border-bottom:1px solid rgba(255,255,255,.06);color:#dce5f0;}
.blist li::before{content:'';position:absolute;left:6px;top:18px;width:10px;height:10px;border-radius:3px;background:var(--accent2);box-shadow:0 0 10px rgba(79,195,247,.8);transform:rotate(45deg);}
.adv-grid{display:grid;gap:16px;margin-top:.6em;}
.adv-grid.cols-2{grid-template-columns:repeat(2,1fr);}.adv-grid.cols-3{grid-template-columns:repeat(3,1fr);}
.adv-grid.cols-4{grid-template-columns:repeat(4,1fr);}.adv-grid.cols-1{grid-template-columns:1fr;}
.adv-card{background:rgba(255,255,255,.05);border-top:4px solid var(--accent2);border-radius:10px;padding:20px 16px;text-align:center;}
.adv-card .adv-title{font-size:.52em;font-weight:700;color:var(--accent2);margin-bottom:8px;}
.adv-card .adv-desc{font-size:.4em;color:#b8c4d2;line-height:1.6;}
.flow{display:flex;align-items:stretch;margin-top:.8em;}
.flow-node{flex:1;background:rgba(255,255,255,.05);border:1px solid rgba(79,195,247,.25);border-radius:12px;padding:22px 14px;text-align:center;}
.flow-node.mid{border-color:var(--accent);background:rgba(232,100,58,.1);}
.flow-node .fn-title{font-size:.5em;font-weight:700;color:#fff;}
.flow-node .fn-sub{font-size:.36em;color:#9fb0c3;margin-top:6px;}
.flow-arrow{display:flex;align-items:center;color:var(--accent2);font-size:1.4em;padding:0 8px;}
.timeline{position:relative;padding-left:38px;margin-top:.8em;}
.timeline::before{content:'';position:absolute;left:14px;top:6px;bottom:6px;width:2px;background:linear-gradient(to bottom,var(--accent2),rgba(79,195,247,.1));}
.timeline-item{position:relative;margin-bottom:20px;}
.timeline-item::before{content:'';position:absolute;left:-28px;top:4px;width:12px;height:12px;border-radius:50%;background:var(--accent);border:2px solid #0a0e16;box-shadow:0 0 10px rgba(232,100,58,.8);}
.timeline-item .ti-date{color:var(--accent);font-weight:700;font-size:.5em;}
.timeline-item .ti-text{color:#cdd8e4;font-size:.46em;margin-top:2px;}
.stat-row{display:flex;gap:18px;justify-content:center;margin-top:1em;}
.stat-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:26px 22px;text-align:center;flex:1;}
.stat-card .num{font-size:1.6em;font-weight:900;color:var(--accent2);line-height:1;}
.stat-card .label{font-size:.38em;color:#b8c4d2;margin-top:10px;line-height:1.5;}
.viz-wrap{position:relative;height:300px;border-radius:14px;overflow:hidden;margin-top:.6em;border:1px solid rgba(255,255,255,.1);}
.viz-pane{position:absolute;inset:0;padding:24px 30px;display:flex;flex-direction:column;justify-content:center;}
.viz-before{background:linear-gradient(135deg,#2a1a1a,#1a1116);}
.viz-after{background:linear-gradient(135deg,#10202e,#0c1722);clip-path:inset(0 100% 0 0);}
.viz-pane ul{list-style:none;padding:0;margin:0;font-size:.42em;line-height:2;color:#d4dde8;}
.viz-divider{position:absolute;top:0;left:0;width:3px;height:100%;background:linear-gradient(to bottom,transparent,var(--accent2),transparent);box-shadow:0 0 14px var(--accent2);pointer-events:none;}
.viz-tag{position:absolute;top:10px;font-size:.34em;letter-spacing:.1em;padding:3px 10px;border-radius:12px;}
.viz-tag.l{left:12px;background:rgba(255,183,77,.2);color:var(--warn);}
.viz-tag.r{right:12px;background:rgba(129,199,132,.2);color:var(--success);}
.viz-slider{width:80%;margin:16px auto 0;display:block;accent-color:var(--accent2);}
.viz-hint{text-align:center;font-size:.34em;color:var(--muted);margin-top:6px;}
.end-slide{text-align:center;}.end-slide h1{color:var(--accent2);}
.end-slide .tagline{font-size:.5em;color:var(--muted);margin-top:.4em;}
.chart-wrap{margin-top:.6em;display:flex;justify-content:center;}
.chart-wrap canvas{max-width:100%;}
.slide-row{display:flex;gap:28px;align-items:center;margin-top:.4em;}
.slide-col-text{flex:1.2;min-width:0;}
.slide-col-img{flex:1;min-width:0;}
.slide-col-img img{width:100%;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.4);display:block;}
/* Chrome headless 列印成 PDF 時（見 src/lib/slides-pdf.ts）：
   reveal 主題的 print CSS 會把標題改黑色（假設白底），但背景仍印深色，須蓋回原色 */
@media print{
  .reveal h1{color:#fff !important;}
  .reveal h2{color:var(--accent2) !important;}
  .reveal .fragment{opacity:1 !important;}
}
</style></head><body>
<div class="reveal"><div class="slides">
{{SLIDES}}
</div></div>
<script src="https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/reveal.js" integrity="sha384-M/JtqCVlLcK9lwVnBnMXP0V577CBULkjodKsR/PITOe4MSKNbbwqCemEyluOw0+5" crossorigin="anonymous"></script>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js" integrity="sha384-NrKB+u6Ts6AtkIhwPixiKTzgSKNblyhlk0Sohlgar9UHUBzai/sgnNNWWd291xqt" crossorigin="anonymous"></script>
<script>
Reveal.initialize({hash:true,transition:'slide',backgroundTransition:'fade',center:true,progress:true,controls:true,slideNumber:'c/t',plugins:[]});
document.querySelectorAll('.viz-slider').forEach(function(s){
  s.addEventListener('input',function(){
    var i=this.dataset.idx,v=+this.value;
    document.getElementById('viz-after-'+i).style.clipPath='inset(0 '+(100-v)+'% 0 0)';
    document.getElementById('viz-divider-'+i).style.left=v+'%';
  });
});
var CHART_PALETTE=['#4fc3f7','#e8643a','#81c784','#ffb74d','#ba68c8','#f06292'];
document.querySelectorAll('.chart-canvas').forEach(function(c){
  var d=JSON.parse(c.dataset.chart);
  var colors=d.labels.map(function(_,i){return CHART_PALETTE[i%CHART_PALETTE.length];});
  new Chart(c.getContext('2d'),{
    type:d.type,
    data:{labels:d.labels,datasets:[{data:d.values,backgroundColor:d.type==='line'?'rgba(79,195,247,.2)':colors,borderColor:d.type==='line'?'#4fc3f7':'#0a0e16',borderWidth:d.type==='line'?2:1,tension:.3,fill:d.type==='line'}]},
    options:{responsive:false,plugins:{legend:{display:d.type==='pie',labels:{color:'#dce5f0'}}},scales:d.type==='pie'?{}:{x:{ticks:{color:'#9fb0c3'},grid:{color:'rgba(255,255,255,.06)'}},y:{ticks:{color:'#9fb0c3'},grid:{color:'rgba(255,255,255,.06)'}}}}
  });
});
</script></body></html>`;

// ---------- 結構化資料 → 純文字（PPTX 用 / bullets 降級） ----------

function slideToLines(sl: Slide): string[] {
  if (sl.layout === "cards" && sl.items.length) return sl.items.map((it) => `${it.title ?? ""}：${it.desc ?? ""}`);
  if (sl.layout === "timeline" && sl.items.length) return sl.items.map((it) => `${it.date ?? ""} — ${it.text ?? ""}`);
  if (sl.layout === "kpi" && sl.items.length) return sl.items.map((it) => `${it.num ?? ""}　${it.label ?? ""}`);
  if (sl.layout === "flow" && sl.items.length) {
    return [sl.items.map((it) => it.title ?? "").join(" → "), ...sl.items.map((it) => `・${it.title ?? ""}：${it.sub ?? ""}`)];
  }
  if (sl.layout === "compare" && sl.items.length) {
    const ll = sl.meta.left_label || "現況";
    const rl = sl.meta.right_label || "方案";
    return sl.items.map((it) => `${it.left ?? ""}（${ll}） → ${it.right ?? ""}（${rl}）`);
  }
  if (sl.layout === "chart" && sl.items.length) return sl.items.map((it) => `${it.label ?? ""}：${it.value ?? ""}`);
  return sl.bullets;
}

// 簡報的 Markdown 文字版：上傳至 Google NotebookLM 當來源用（它不收 PPTX/HTML）
export function deckToMarkdown(deck: Deck): string {
  const parts: string[] = [`# ${deck.title}`, deck.subtitle, ""];
  deck.slides.forEach((sl, i) => {
    parts.push(`## ${i + 1}. ${sl.title}`);
    for (const line of slideToLines(sl)) parts.push(`- ${line}`);
    if (sl.notes) parts.push(`> ${sl.notes}`);
    parts.push("");
  });
  return parts.join("\n");
}

// ---------- PPTX ----------

export async function renderPptx(deck: Deck): Promise<Buffer> {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const NAVY = "0A0E16";
  const CYAN = "4FC3F7";
  const WHITE = "ECF2F9";

  const pptx = new PptxGenJS();

  const cover = pptx.addSlide();
  cover.background = { color: NAVY };
  if (deck.coverImage) {
    cover.addImage({ data: deck.coverImage, x: 0, y: 0, w: 10, h: 5.63, transparency: 55 });
  }
  cover.addText(deck.title, { x: 0.5, y: 2.0, w: 9, h: 1.2, fontSize: 36, bold: true, color: CYAN, align: "center" });
  cover.addText(deck.subtitle, { x: 0.5, y: 3.2, w: 9, h: 0.6, fontSize: 18, color: WHITE, align: "center" });

  const CHART_COLORS = ["4FC3F7", "E8643A", "81C784", "FFB74D", "BA68C8", "F06292"];

  for (const sl of deck.slides) {
    const s = pptx.addSlide();
    s.background = { color: NAVY };
    s.addText(sl.title, { x: 0.4, y: 0.3, w: 9.2, h: 0.7, fontSize: 28, bold: true, color: CYAN });

    if (sl.meta.image) {
      s.addImage({ data: sl.meta.image, x: 6.1, y: 1.3, w: 3.4, h: 3.4 });
    }

    if (sl.layout === "chart" && sl.items.length > 0) {
      const chartType =
        sl.meta.chart_type === "line" ? pptx.ChartType.line : sl.meta.chart_type === "pie" ? pptx.ChartType.pie : pptx.ChartType.bar;
      s.addChart(
        chartType,
        [{ name: sl.title, labels: sl.items.map((it) => it.label ?? ""), values: sl.items.map((it) => Number(it.value) || 0) }],
        {
          x: 0.5,
          y: 1.3,
          w: 9,
          h: 4.5,
          chartColors: CHART_COLORS,
          showLegend: sl.meta.chart_type === "pie",
          showTitle: false,
          catAxisLabelColor: "9FB0C3",
          valAxisLabelColor: "9FB0C3",
          dataLabelColor: "ECF2F9",
        }
      );
    } else {
      const lines = slideToLines(sl);
      if (lines.length > 0) {
        s.addText(
          lines.map((line) => ({ text: line, options: { bullet: true, breakLine: true } })),
          { x: 0.5, y: 1.2, w: sl.meta.image ? 5.3 : 9, h: 4.8, fontSize: 16, color: WHITE, valign: "top" }
        );
      }
    }
    if (sl.notes) s.addNotes(sl.notes);
  }

  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}
