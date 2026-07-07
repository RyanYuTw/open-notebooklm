// 簡報生成：LLM 產生結構化大綱 → Reveal.js HTML（可直接開啟播放）+ PPTX（可下載編輯）。
// 版型系統移植自 FDE 專案（~/Documents/AI/FDE/app/services/slides.py），
// 依內容性質選版型（bullets/cards/timeline/kpi/compare/flow），讓簡報有視覺層次。
// 視覺風格另分兩種主題（見 SlideStyle）：tech（原本的深色科技感）與 mckinsey（顧問報告風格）。

export type SlideLayout = "bullets" | "cards" | "timeline" | "kpi" | "compare" | "flow" | "chart";
export type SlideStyle = "tech" | "mckinsey";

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
export function deckPrompt(imageSlides: number, withCover: boolean, style: SlideStyle = "tech"): string {
  const coverField = withCover
    ? `\n  "cover_image_prompt": "封面主視覺的英文視覺描述，呼應簡報主題（不含文字/文字元素）",`
    : "";
  const imageRule =
    imageSlides > 0
      ? `- 從中挑 ${imageSlides === 1 ? "1" : `1-${imageSlides}`} 張最適合搭配插圖的投影片（概念性強、非數據類，如 bullets/flow/cards），在其 meta 加入 "image_prompt"（英文視覺描述，不含文字/文字元素），其餘投影片不要加此欄位`
      : `- 不要在任何投影片的 meta 加入 "image_prompt"`;
  const mckinseyRule =
    style === "mckinsey"
      ? `\n- 每張投影片的 "title" 必須是「洞見型標題」（action title）：用完整句子直接寫出結論或重點主張（例如「A 產品營收成長 24%，主因是海外市場擴張」），不要寫主題型標籤（例如「營收概況」）\n- bullets/items 之間須符合 MECE（互斥且窮盡），不重疊、涵蓋完整重點\n- "chart" 版型若來源有提及數據出處，在 meta 加入 "source"（一句話資料來源說明），沒有就留空`
      : "";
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
${imageRule}${mckinseyRule}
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

const THEME_BG: Record<SlideStyle, string> = { tech: "#0a0e16", mckinsey: "#ffffff" };

export function renderHtml(deck: Deck, style: SlideStyle = "tech"): string {
  const bg = THEME_BG[style];
  const coverImgAttr = deck.coverImage
    ? ` data-background-image="${esc(deck.coverImage)}" data-background-opacity="0.4"`
    : "";
  const sections: string[] = [
    `<section data-background-color="${bg}"${coverImgAttr} class="bg-hero"><div class="title-slide"><div class="tag">${esc(deck.subtitle) || "簡報"}</div><h1>${esc(deck.title)}</h1></div></section>`,
  ];
  deck.slides.forEach((sl, i0) => {
    const i = i0 + 1;
    const renderer = RENDERERS[sl.layout];
    let body = renderer ? renderer(sl, i) : "";
    if (!body || (sl.layout !== "bullets" && sl.items.length === 0)) body = rBullets(sl);
    if (sl.meta.image) {
      body = `<div class="slide-row"><div class="slide-col-text">${body}</div><div class="slide-col-img"><img src="${esc(sl.meta.image)}" alt=""></div></div>`;
    }
    if (sl.meta.source) {
      body += `<p class="source-note">資料來源：${esc(sl.meta.source)}</p>`;
    }
    const kickerText = style === "mckinsey" ? `EXHIBIT ${String(i).padStart(2, "0")}` : String(i).padStart(2, "0");
    const notes = sl.notes ? `<aside class="notes">${esc(sl.notes)}</aside>` : "";
    sections.push(
      `<section data-background-color="${bg}" class="bg-glow std"><span class="kicker">${kickerText}</span><h2>${esc(sl.title)}</h2><span class="title-rule"></span>${body}${notes}</section>`
    );
  });
  sections.push(
    `<section data-background-color="${bg}" class="bg-hero"><div class="end-slide"><h1>謝謝聆聽</h1><p class="tagline">${esc(deck.subtitle)}</p></div></section>`
  );
  return shellHead(esc(deck.title), style === "mckinsey" ? MCKINSEY_CSS : TECH_CSS) + sections.join("\n") + shellTail(style);
}

function shellHead(title: string, css: string): string {
  return `<!DOCTYPE html>
<html lang="zh-TW"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${title}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/reset.css" integrity="sha384-AJKv9Ui5SfA0VsFksFI9GuA1ztX9Ca3CLP6HGfX4YY/tYSVodC+PUszaQZFIlkuy" crossorigin="anonymous"/>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/reveal.js@5.1.0/dist/reveal.css" integrity="sha384-YgvgKeZJykuztG+iQPoZHNZENTFZvOcOJ/uRzmJTje6GHYN9zAw+y5rx/L8MQKA/" crossorigin="anonymous"/>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700;900&display=swap" rel="stylesheet"/>
<style>${css}</style></head><body>
<div class="reveal"><div class="slides">`;
}

// reveal.js 內建的 theme/*.css（如 night.css）色彩全被下方自訂 CSS 蓋掉，兩種風格都不需要額外引入，
// 也省去為 mckinsey 另找一個 CDN 檔案配對正確 SRI hash 的麻煩
function shellTail(style: SlideStyle): string {
  return `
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
var CHART_THEME='${style}';
var CHART_PALETTE=['#4fc3f7','#e8643a','#81c784','#ffb74d','#ba68c8','#f06292'];
document.querySelectorAll('.chart-canvas').forEach(function(c){
  var d=JSON.parse(c.dataset.chart);
  var colors,lineColor,fillColor,legendColor,axisColor,gridColor,frameColor;
  if(CHART_THEME==='mckinsey'){
    var maxIdx=0; d.values.forEach(function(v,i){ if(v>d.values[maxIdx]) maxIdx=i; });
    colors=d.labels.map(function(_,i){return i===maxIdx?'#0F6FB5':'#B7C0C9';});
    lineColor='#0F6FB5'; fillColor='rgba(15,111,181,.12)';
    legendColor='#1C2B39'; axisColor='#5B6670'; gridColor='rgba(11,31,51,.08)'; frameColor='#ffffff';
  }else{
    colors=d.labels.map(function(_,i){return CHART_PALETTE[i%CHART_PALETTE.length];});
    lineColor='#4fc3f7'; fillColor='rgba(79,195,247,.2)';
    legendColor='#dce5f0'; axisColor='#9fb0c3'; gridColor='rgba(255,255,255,.06)'; frameColor='#0a0e16';
  }
  new Chart(c.getContext('2d'),{
    type:d.type,
    data:{labels:d.labels,datasets:[{data:d.values,backgroundColor:d.type==='line'?fillColor:colors,borderColor:d.type==='line'?lineColor:frameColor,borderWidth:d.type==='line'?2:1,tension:.3,fill:d.type==='line'}]},
    options:{responsive:false,plugins:{legend:{display:d.type==='pie',labels:{color:legendColor}}},scales:d.type==='pie'?{}:{x:{ticks:{color:axisColor},grid:{color:gridColor}},y:{ticks:{color:axisColor},grid:{color:gridColor}}}}
  });
});
</script></body></html>`;
}

const TECH_CSS = `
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
.title-rule{display:none;}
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
.source-note{margin-top:1.2em;font-size:.3em;color:var(--muted);}
/* Chrome headless 列印成 PDF 時（見 src/lib/slides-pdf.ts）：
   reveal 主題的 print CSS 會把標題改黑色（假設白底），但背景仍印深色，須蓋回原色 */
@media print{
  .reveal h1{color:#fff !important;}
  .reveal h2{color:var(--accent2) !important;}
  .reveal .fragment{opacity:1 !important;}
}
`;

// McKinsey 風格：白底、深藍主文字、單一強調藍色，扁平無光暈/漸層，標題為洞見型 action title
const MCKINSEY_CSS = `
:root{--accent:#0F6FB5;--accent2:#0B4F82;--success:#2E7D32;--warn:#B7791F;--ink:#1C2B39;--muted:#5B6670;--line:#D8DDE3;--gray:#9AA4AC;}
.reveal{font-family:'Noto Sans TC','Segoe UI',sans-serif;color:var(--ink);}
.reveal h1,.reveal h2{font-family:'Noto Sans TC','Segoe UI',sans-serif;font-weight:900;letter-spacing:-.01em;}
.reveal h1{font-size:1.9em;color:#0B1F33;}
.reveal h2{font-size:1.12em;color:#0B1F33;margin-bottom:.15em;line-height:1.35;}
.reveal .progress{color:var(--accent);height:3px;}
.reveal .slide-number{background:transparent;color:var(--muted);font-size:.5em;}
.reveal .fragment{opacity:.15;}.reveal .fragment.visible{opacity:1;}
.reveal-viewport{background:#ffffff;}
.bg-glow{background:#ffffff;}
.bg-hero{background:#ffffff;}
.reveal section.std{text-align:left;}
.kicker{display:inline-block;font-size:.36em;letter-spacing:.2em;text-transform:uppercase;color:var(--muted);margin-bottom:.6em;}
.title-rule{display:block;width:64px;height:3px;background:var(--accent);margin:.3em 0 .9em;}
.title-slide{text-align:left;padding-left:6%;}
.title-slide .tag{display:inline-block;color:var(--accent);font-size:.4em;letter-spacing:.12em;text-transform:uppercase;margin-bottom:1em;font-weight:700;}
.title-slide h1{color:#0B1F33;}
.blist{list-style:none;padding:0;margin:.4em 0 0;}
.blist li{position:relative;padding:12px 0 12px 24px;font-size:.54em;line-height:1.55;border-bottom:1px solid var(--line);color:#2A3B4A;}
.blist li::before{content:'';position:absolute;left:2px;top:20px;width:8px;height:8px;background:var(--accent);}
.adv-grid{display:grid;gap:16px;margin-top:.6em;}
.adv-grid.cols-2{grid-template-columns:repeat(2,1fr);}.adv-grid.cols-3{grid-template-columns:repeat(3,1fr);}
.adv-grid.cols-4{grid-template-columns:repeat(4,1fr);}.adv-grid.cols-1{grid-template-columns:1fr;}
.adv-card{background:#fff;border:1px solid var(--line);border-left:4px solid var(--accent);border-radius:4px;padding:18px 16px;text-align:left;}
.adv-card .adv-title{font-size:.5em;font-weight:700;color:#0B1F33;margin-bottom:8px;}
.adv-card .adv-desc{font-size:.4em;color:var(--muted);line-height:1.6;}
.flow{display:flex;align-items:stretch;margin-top:.8em;}
.flow-node{flex:1;background:#fff;border:1px solid var(--line);border-radius:4px;padding:20px 14px;text-align:center;}
.flow-node.mid{border-color:var(--accent);border-width:2px;}
.flow-node .fn-title{font-size:.5em;font-weight:700;color:#0B1F33;}
.flow-node .fn-sub{font-size:.36em;color:var(--muted);margin-top:6px;}
.flow-arrow{display:flex;align-items:center;color:var(--gray);font-size:1.3em;padding:0 8px;}
.timeline{position:relative;padding-left:34px;margin-top:.8em;}
.timeline::before{content:'';position:absolute;left:10px;top:6px;bottom:6px;width:2px;background:var(--line);}
.timeline-item{position:relative;margin-bottom:20px;}
.timeline-item::before{content:'';position:absolute;left:-26px;top:4px;width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid #fff;box-shadow:0 0 0 1px var(--line);}
.timeline-item .ti-date{color:var(--accent);font-weight:700;font-size:.48em;}
.timeline-item .ti-text{color:#2A3B4A;font-size:.44em;margin-top:2px;}
.stat-row{display:flex;gap:16px;justify-content:flex-start;margin-top:1em;}
.stat-card{background:#fff;border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:4px;padding:24px 20px;text-align:left;flex:1;}
.stat-card .num{font-size:1.5em;font-weight:900;color:var(--accent);line-height:1;}
.stat-card .label{font-size:.38em;color:var(--muted);margin-top:10px;line-height:1.5;}
.viz-wrap{position:relative;height:280px;border-radius:4px;overflow:hidden;margin-top:.6em;border:1px solid var(--line);}
.viz-pane{position:absolute;inset:0;padding:24px 30px;display:flex;flex-direction:column;justify-content:center;}
.viz-before{background:#F5F2EE;}
.viz-after{background:#EEF4F9;clip-path:inset(0 100% 0 0);}
.viz-pane ul{list-style:none;padding:0;margin:0;font-size:.42em;line-height:2;color:#2A3B4A;}
.viz-divider{position:absolute;top:0;left:0;width:2px;height:100%;background:var(--accent);pointer-events:none;}
.viz-tag{position:absolute;top:10px;font-size:.32em;letter-spacing:.1em;padding:3px 10px;border-radius:2px;text-transform:uppercase;}
.viz-tag.l{left:12px;background:#F5F2EE;color:var(--warn);border:1px solid var(--line);}
.viz-tag.r{right:12px;background:#EEF4F9;color:var(--accent);border:1px solid var(--line);}
.viz-slider{width:80%;margin:16px auto 0;display:block;accent-color:var(--accent);}
.viz-hint{text-align:center;font-size:.32em;color:var(--muted);margin-top:6px;}
.end-slide{text-align:left;padding-left:6%;}.end-slide h1{color:#0B1F33;}
.end-slide .tagline{font-size:.5em;color:var(--muted);margin-top:.4em;}
.chart-wrap{margin-top:.6em;display:flex;justify-content:flex-start;}
.chart-wrap canvas{max-width:100%;}
.slide-row{display:flex;gap:28px;align-items:center;margin-top:.4em;}
.slide-col-text{flex:1.2;min-width:0;}
.slide-col-img{flex:1;min-width:0;}
.slide-col-img img{width:100%;border-radius:4px;box-shadow:0 4px 14px rgba(11,31,51,.14);display:block;}
.source-note{margin-top:1.2em;font-size:.3em;color:var(--gray);}
@media print{
  .reveal .fragment{opacity:1 !important;}
}
`;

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

interface PptxTheme {
  bg: string;
  title: string;
  body: string;
  accent: string;
  muted: string;
  chartColors: string[];
}

const PPTX_THEMES: Record<SlideStyle, PptxTheme> = {
  tech: {
    bg: "0A0E16",
    title: "4FC3F7",
    body: "ECF2F9",
    accent: "4FC3F7",
    muted: "9FB0C3",
    chartColors: ["4FC3F7", "E8643A", "81C784", "FFB74D", "BA68C8", "F06292"],
  },
  mckinsey: {
    bg: "FFFFFF",
    title: "0B1F33",
    body: "2A3B4A",
    accent: "0F6FB5",
    muted: "9AA4AC",
    chartColors: ["0F6FB5", "9AA4AC", "C7CED4", "5B6670", "0B4F82", "D8DDE3"],
  },
};

export async function renderPptx(deck: Deck, style: SlideStyle = "tech"): Promise<Buffer> {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const theme = PPTX_THEMES[style];

  const pptx = new PptxGenJS();

  const cover = pptx.addSlide();
  cover.background = { color: theme.bg };
  if (deck.coverImage) {
    cover.addImage({ data: deck.coverImage, x: 0, y: 0, w: 10, h: 5.63, transparency: 55 });
  }
  cover.addText(deck.title, { x: 0.5, y: 2.0, w: 9, h: 1.2, fontSize: 36, bold: true, color: theme.title, align: "center" });
  cover.addText(deck.subtitle, { x: 0.5, y: 3.2, w: 9, h: 0.6, fontSize: 18, color: theme.body, align: "center" });

  for (const sl of deck.slides) {
    const s = pptx.addSlide();
    s.background = { color: theme.bg };
    s.addText(sl.title, { x: 0.4, y: 0.3, w: 9.2, h: 0.7, fontSize: 26, bold: true, color: theme.title });

    if (sl.meta.image) {
      s.addImage({ data: sl.meta.image, x: 6.1, y: 1.3, w: 3.4, h: 3.4 });
    }

    if (sl.layout === "chart" && sl.items.length > 0) {
      const chartType =
        sl.meta.chart_type === "line" ? pptx.ChartType.line : sl.meta.chart_type === "pie" ? pptx.ChartType.pie : pptx.ChartType.bar;
      // McKinsey 慣例：只用強調色標出最大值，其餘一律灰階，凸顯關鍵數字（line 圖仍用單一強調色）
      let chartColors = theme.chartColors;
      if (style === "mckinsey" && chartType !== pptx.ChartType.line) {
        const values = sl.items.map((it) => Number(it.value) || 0);
        const maxIdx = values.indexOf(Math.max(...values));
        chartColors = sl.items.map((_, i) => (i === maxIdx ? theme.accent : "C7CED4"));
      }
      s.addChart(
        chartType,
        [{ name: sl.title, labels: sl.items.map((it) => it.label ?? ""), values: sl.items.map((it) => Number(it.value) || 0) }],
        {
          x: 0.5,
          y: 1.3,
          w: 9,
          h: 4.5,
          chartColors,
          showLegend: sl.meta.chart_type === "pie" && style !== "mckinsey",
          showTitle: false,
          catAxisLabelColor: theme.muted,
          valAxisLabelColor: theme.muted,
          dataLabelColor: theme.body,
        }
      );
    } else {
      const lines = slideToLines(sl);
      if (lines.length > 0) {
        s.addText(
          lines.map((line) => ({ text: line, options: { bullet: true, breakLine: true } })),
          { x: 0.5, y: 1.2, w: sl.meta.image ? 5.3 : 9, h: 4.8, fontSize: 16, color: theme.body, valign: "top" }
        );
      }
    }
    if (sl.meta.source) {
      s.addText(`資料來源：${sl.meta.source}`, { x: 0.5, y: 5.2, w: 9, h: 0.3, fontSize: 9, color: theme.muted });
    }
    if (sl.notes) s.addNotes(sl.notes);
  }

  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}
