// ============ PR Quest ============
const STORE_KEY = "pr-quest";
const LV_XP = [0, 60, 150, 270, 420, 600, 820, 1080, 1400, 1800];   // 各レベルに必要な累計PRパワー
const SKILL_STEP = 20;      // スキルLvが1上がるのに必要なポイント
const FIRST_AP = 2;         // 案件の初回クリアでもらえるアポ
const REPLAY_AP = 1;
const EVENT_XP = 12;

// ============ storage ============
function freshState() {
  const skills = {};
  Object.keys(SKILLS).forEach(k => { skills[k] = 0; });
  const rep = {};
  START_REPORTERS.forEach(id => { rep[id] = { aff: 5, ev: 0 }; });
  return { name: "", xp: 0, reach: 0, ap: 1, skills, rep, cases: {}, clips: [], notes: {}, ended: false };
}
function loadState() {
  const base = freshState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) {
      Object.assign(base, saved);
      base.skills = Object.assign(freshState().skills, saved.skills || {});
    }
  } catch (e) { /* 壊れたデータは無視して新規 */ }
  return base;
}
function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
}
let state = loadState();

// ============ helpers ============
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = s => esc(String(s).replaceAll("{name}", state.name || "あなた"));
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fmtPeople(n) {
  n = Math.round(n);
  if (n >= 100000000) return `${(n / 100000000).toFixed(2)}億人`;
  if (n >= 10000) return `${(n / 10000).toFixed(n >= 1000000 ? 0 : 1)}万人`;
  return `${n.toLocaleString()}人`;
}

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

// 画面中央の演出（レベルアップ・名刺ゲットなど）。順番に表示する
const fxQueue = [];
let fxBusy = false;
function fx(html, ms = 2000) {
  fxQueue.push({ html, ms });
  if (!fxBusy) nextFx();
}
function nextFx() {
  const item = fxQueue.shift();
  const box = $("fx");
  if (!item) { fxBusy = false; box.classList.remove("show"); return; }
  fxBusy = true;
  box.innerHTML = `<div class="fx-card">${item.html}</div>`;
  box.classList.add("show");
  const done = () => { box.onclick = null; clearTimeout(timer); box.classList.remove("show"); setTimeout(nextFx, 250); };
  const timer = setTimeout(done, item.ms);
  box.onclick = done;
}

// ============ level / skills / bonds ============
function levelInfo(xp = state.xp) {
  let lv = 1;
  for (let i = 0; i < LV_XP.length; i++) if (xp >= LV_XP[i]) lv = i + 1;
  const cur = LV_XP[lv - 1];
  const next = LV_XP[lv] ?? null;
  return { lv, title: TITLES[lv - 1], cur, next, pct: next ? (xp - cur) / (next - cur) : 1 };
}
function addXp(n) {
  n = Math.round(n);
  if (n <= 0) return;
  const before = levelInfo().lv;
  state.xp += n;
  const after = levelInfo();
  if (after.lv > before) {
    fx(`<p class="fx-big">LEVEL UP!</p><p class="fx-sub">Lv.${after.lv}</p><p>称号「${esc(after.title)}」を手に入れた！</p>`, 2600);
  }
}
const skillLv = k => 1 + Math.floor((state.skills[k] || 0) / SKILL_STEP);
function addSkill(k, n) {
  if (!k || n <= 0) return;
  const before = skillLv(k);
  state.skills[k] = (state.skills[k] || 0) + Math.round(n);
  if (skillLv(k) > before) toast(`${SKILLS[k].icon} ${SKILLS[k].label}が Lv.${skillLv(k)} に上がった！`);
}
const isMet = id => !!state.rep[id];
const metIds = () => REPORTER_ORDER.filter(isMet);
function bondOf(aff) {
  let b = BONDS[0];
  BONDS.forEach(x => { if (aff >= x.min) b = x; });
  return b;
}
// 好感度を変える。関係ランクが上がったら本音を解放
function changeAff(id, d) {
  const rs = state.rep[id];
  if (!rs || !d) return;
  const before = bondOf(rs.aff);
  rs.aff = clamp(rs.aff + d, 0, 100);
  const after = bondOf(rs.aff);
  if (after.min > before.min) {
    const r = REPORTERS[id];
    const idx = BONDS.indexOf(after) - 1;
    fx(`<p class="fx-icon">${r.icon}</p><p class="fx-big small">関係ランクUP！</p><p>${esc(r.name)}さんと「<b>${esc(after.label)}</b>」の関係に</p>${r.secrets[idx] ? `<p class="fx-quote">🔓 本音：「${esc(r.secrets[idx])}」</p>` : ""}`, 3600);
  }
}
function caseUnlocked(i) {
  return i === 0 || !!state.cases[CASES[i - 1].id]?.done;
}

// ============ navigation ============
let currentView = "";
function go(name) {
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  $("appHeader").hidden = name === "title";
  window.scrollTo(0, 0);
  currentView = name;
  renderHeader();
  if (name === "home") renderHome();
  if (name === "board") renderBoard();
  if (name === "relations") renderRelations();
  if (name === "scrap") renderScrap();
  if (name === "notes") renderNotes();
  if (name === "settings") renderSettings();
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-go]");
  if (el) go(el.dataset.go);
});

function renderHeader() {
  $("hdAp").textContent = state.ap;
  $("hdLv").textContent = levelInfo().lv;
}

// ============ title ============
$("startBtn").addEventListener("click", () => {
  state.name = $("nameInput").value.trim() || "あなた";
  saveState();
  startCase(CASES[0].id);
});
$("nameInput").addEventListener("keydown", e => { if (e.key === "Enter") $("startBtn").click(); });

// ============ home ============
function renderHome() {
  const li = levelInfo();
  $("stName").textContent = state.name || "あなた";
  $("stLv").textContent = li.lv;
  $("stTitle").textContent = li.title;
  $("stXp").textContent = state.xp.toLocaleString();
  $("stNext").textContent = li.next ? (li.next - state.xp).toLocaleString() : "MAX";
  $("stXpFill").style.width = `${Math.round(li.pct * 100)}%`;
  $("stReach").textContent = fmtPeople(state.reach);
  $("stClips").textContent = `${state.clips.length}本`;
  $("stBonds").textContent = `${metIds().length}人`;

  $("radar").innerHTML = radarSvg();
  $("skillList").innerHTML = Object.entries(SKILLS).map(([k, s]) => {
    const p = state.skills[k] || 0;
    return `<li><span class="sk-name">${s.icon} ${esc(s.label)}</span><span class="sk-lv">Lv.${skillLv(k)}</span>
      <span class="sk-bar"><span style="width:${(p % SKILL_STEP) / SKILL_STEP * 100}%"></span></span></li>`;
  }).join("");

  // 次の案件
  const idx = CASES.findIndex(c => !state.cases[c.id]?.done);
  const btn = $("nextCaseBtn");
  if (idx >= 0) {
    const c = CASES[idx];
    $("nextCaseIcon").textContent = c.icon;
    $("nextCaseLabel").textContent = `第${c.ch}章　NEW`;
    $("nextCaseTitle").textContent = c.title;
    $("nextCaseClient").textContent = c.client;
    btn.onclick = () => startCase(c.id);
    btn.classList.add("pulse");
  } else {
    $("nextCaseIcon").textContent = "🏆";
    $("nextCaseLabel").textContent = "全案件クリア！";
    $("nextCaseTitle").textContent = "エピローグを見る";
    $("nextCaseClient").textContent = "リプレイで最高評価Sを目指そう";
    btn.onclick = () => showEnding();
    btn.classList.remove("pulse");
  }

  const evReady = metIds().filter(eventReady).length;
  $("relMeta").textContent = evReady && state.ap > 0 ? `💬 交流イベントが ${evReady}件 あります` : "記者と交流して信頼を深める";
  $("notesMeta").textContent = `学んだこと ${Object.keys(state.notes).length}件`;
}

function radarSvg() {
  const keys = Object.keys(SKILLS);
  const cx = 130, cy = 118, R = 82;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / keys.length;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const ring = f => keys.map((_, i) => pt(i, R * f).map(v => v.toFixed(1)).join(",")).join(" ");
  const vals = keys.map((k, i) => pt(i, R * clamp(0.1 + (state.skills[k] || 0) / 140, 0.1, 1)).map(v => v.toFixed(1)).join(",")).join(" ");
  const labels = keys.map((k, i) => {
    const [x, y] = pt(i, R + 22);
    return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${SKILLS[k].icon}${esc(SKILLS[k].label.replace("力", ""))}</text>`;
  }).join("");
  return `<svg viewBox="0 0 260 240" role="img" aria-label="スキルのレーダーチャート">
    ${[1, .66, .33].map(f => `<polygon points="${ring(f)}" class="rd-ring"/>`).join("")}
    ${keys.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="rd-axis"/>`; }).join("")}
    <polygon points="${vals}" class="rd-val"/>
    ${labels}
  </svg>`;
}

// ============ board ============
function renderBoard() {
  $("caseList").innerHTML = CASES.map((c, i) => {
    const open = caseUnlocked(i);
    const rec = state.cases[c.id];
    return `<button type="button" class="case-card ${open ? "" : "locked"} ${rec?.done ? "done" : ""}" data-case="${c.id}" ${open ? "" : "disabled"}>
      <span class="case-ch">第${c.ch}章</span>
      <span class="case-icon">${open ? c.icon : "🔒"}</span>
      <span class="case-body">
        <strong>${open ? esc(c.title) : "？？？"}</strong>
        <span class="case-client">${open ? esc(c.client) : "前の案件をクリアすると解放"}</span>
        ${open ? `<span class="case-sum">${esc(c.summary)}</span>` : ""}
      </span>
      ${rec?.done ? `<span class="grade g-${rec.best}">${rec.best}</span>` : open ? `<span class="badge-new">NEW</span>` : ""}
    </button>`;
  }).join("") + (state.ended ? `<button type="button" class="btn ghost full" id="epBtn">🎬 エピローグをもう一度見る</button>` : "");
  $("caseList").onclick = e => {
    const b = e.target.closest("[data-case]");
    if (b && !b.disabled) startCase(b.dataset.case);
    if (e.target.closest("#epBtn")) showEnding();
  };
}

// ============ dialog（RPG風メッセージウィンドウ） ============
let typeTimer = null;
function runDialog(container, lines, onDone) {
  let i = 0, typing = false, full = "";
  container.innerHTML = `
    <div class="dialog win" tabindex="0" role="button" aria-label="タップで次へ">
      <div class="dlg-who" id="dlgWho"></div>
      <p class="dlg-text" id="dlgText"></p>
      <span class="dlg-next">▼</span>
    </div>
    <div class="dlg-tools"><button type="button" class="link-btn" id="dlgSkip">スキップ ▶▶</button></div>`;
  const box = container.querySelector(".dialog");
  const textEl = container.querySelector("#dlgText");
  const whoEl = container.querySelector("#dlgWho");
  const show = () => {
    const [who, text] = lines[i];
    const ch = CHARS[who] || (REPORTERS[who] && { name: REPORTERS[who].name, icon: REPORTERS[who].icon }) || CHARS.sys;
    whoEl.innerHTML = ch.name ? `<span class="dlg-icon">${ch.icon}</span>${fmt(ch.name)}` : "";
    whoEl.hidden = !ch.name;
    box.classList.toggle("narration", !ch.name);
    full = String(text).replaceAll("{name}", state.name || "あなた");
    let n = 0;
    typing = true;
    textEl.textContent = "";
    clearInterval(typeTimer);
    typeTimer = setInterval(() => {
      n += 2;
      textEl.textContent = full.slice(0, n);
      if (n >= full.length) { clearInterval(typeTimer); typing = false; }
    }, 28);
  };
  const advance = () => {
    if (typing) { clearInterval(typeTimer); textEl.textContent = full; typing = false; return; }
    i++;
    if (i >= lines.length) { clearInterval(typeTimer); onDone(); return; }
    show();
  };
  box.addEventListener("click", advance);
  box.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); advance(); } });
  container.querySelector("#dlgSkip").addEventListener("click", () => { clearInterval(typeTimer); onDone(); });
  show();
  box.focus({ preventScroll: true });
}

function speakerHtml(who) {
  if (!who) return "";
  const ch = CHARS[who] || (REPORTERS[who] && { name: REPORTERS[who].name, icon: REPORTERS[who].icon });
  return ch ? `<div class="dlg-who"><span class="dlg-icon">${ch.icon}</span>${fmt(ch.name)}</div>` : "";
}

// ============ case play ============
let play = null;

function startCase(id) {
  const c = CASES.find(x => x.id === id);
  if (!c) return;
  play = { c, i: 0, results: [], skill: {}, aff: {}, bonusXp: 0, pitched: [] };
  (c.unlock || []).forEach(rid => {
    if (!isMet(rid)) { state.rep[rid] = { aff: 5, ev: 0 }; play.newlyMet = (play.newlyMet || []).concat(rid); }
  });
  saveState();
  $("playTitle").textContent = `第${c.ch}章　${c.title}`;
  go("play");
  renderStep();
}

$("quitCase").addEventListener("click", () => {
  askConfirm("案件を中断しますか？<br><span class=\"muted small\">この案件の進行はリセットされます。</span>", "中断する", () => { clearInterval(typeTimer); play = null; go("home"); });
});

function renderStep() {
  const { c, i } = play;
  const step = c.steps[i];
  const total = c.steps.length;
  $("playProgress").style.width = `${Math.round(i / total * 100)}%`;
  $("playStep").textContent = `${i + 1} / ${total}`;
  window.scrollTo(0, 0);
  const area = $("playArea");
  if (!step) return finishCase();
  // 名刺交換の演出は、会話の中で紹介されるタイミングで出す
  if (step.type === "talk") {
    runDialog(area, step.lines, () => {
      step.lines.forEach(([, t]) => {
        if (t.includes("名刺交換した")) (play.newlyMet || []).forEach(rid => meetFx(rid));
      });
      nextStep();
    });
    return;
  }
  if (step.type === "choice") return renderChoice(area, step);
  if (step.type === "multi") return renderMulti(area, step);
  if (step.type === "order") return renderOrder(area, step);
  if (step.type === "write") return renderWrite(area, step);
  if (step.type === "pitch") return renderPitch(area, step);
  nextStep();
}
// 名刺交換の演出（startCase で既に知り合いにしてあるので、演出だけ出す）
function meetFx(rid) {
  if (play.shownMeet?.includes(rid)) return;
  play.shownMeet = (play.shownMeet || []).concat(rid);
  const r = REPORTERS[rid];
  fx(`<p class="fx-icon">${r.icon}</p><p class="fx-big small">名刺ゲット！</p><p><b>${esc(r.name)}</b><br><span class="muted">${esc(r.outlet)} ${esc(r.role)}</span></p><p class="fx-quote">「${esc(r.hello)}」</p>`, 3200);
}
function nextStep() {
  play.i++;
  renderStep();
}

function questionHtml(step, extra = "") {
  return `<div class="win q-win">${speakerHtml(step.who)}<p class="q-text">${fmt(step.q)}</p>${extra}</div>`;
}
function lessonHtml(step) {
  if (!step.lesson) return "";
  return `<div class="lesson"><p class="lesson-tag">📒 PR手帖に追加</p><h3>${esc(step.lesson.t)}</h3><p>${esc(step.lesson.b)}</p></div>`;
}
function recordStep(step, s, max) {
  play.results.push({ s, max, skill: step.skill });
  if (step.skill) play.skill[step.skill] = (play.skill[step.skill] || 0) + s * 4;
  if (step.lesson) state.notes[`${play.c.id}:${play.i}`] = 1;
  saveState();
}
function verdict(s, max) {
  const r = s / max;
  if (r >= 0.99) return { cls: "great", label: "PERFECT!", icon: "◎" };
  if (r >= 0.5) return { cls: "ok", label: "GOOD", icon: "○" };
  return { cls: "ng", label: "MISS…", icon: "×" };
}
function nextBtnHtml() {
  return `<button type="button" class="btn btn-gold big full" id="stepNext">次へ ▶</button>`;
}
function bindNext(area) {
  const b = area.querySelector("#stepNext");
  b.addEventListener("click", nextStep);
  b.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// --- choice
function renderChoice(area, step) {
  const opts = shuffle(step.options.map((o, k) => ({ ...o, k })));
  area.innerHTML = questionHtml(step) + `<div class="opts">${opts.map(o => `<button type="button" class="opt" data-k="${o.k}">${esc(o.t)}</button>`).join("")}</div><div id="fb"></div>`;
  area.querySelector(".opts").onclick = e => {
    const b = e.target.closest(".opt");
    if (!b || area.querySelector(".opts").classList.contains("answered")) return;
    const o = step.options[+b.dataset.k];
    const best = Math.max(...step.options.map(x => x.s));
    area.querySelector(".opts").classList.add("answered");
    area.querySelectorAll(".opt").forEach(x => {
      const ox = step.options[+x.dataset.k];
      if (ox.s === best) x.classList.add("best");
      x.disabled = true;
    });
    b.classList.add("picked");
    if (o.aff) Object.entries(o.aff).forEach(([rid, d]) => { play.aff[rid] = (play.aff[rid] || 0) + d; });
    recordStep(step, o.s, 3);
    const v = verdict(o.s, 3);
    const bestOpt = step.options.find(x => x.s === best);
    $("fb").innerHTML = `
      <div class="fb ${v.cls}"><p class="fb-head">${v.icon} ${v.label}</p><p>${esc(o.fb)}</p>
      ${o.s < best ? `<p class="fb-best">👉 ベストな答え：${esc(bestOpt.t)}</p>` : ""}
      ${o.aff ? Object.entries(o.aff).map(([rid, d]) => `<p class="fb-aff">${REPORTERS[rid].icon} ${esc(REPORTERS[rid].name)}さん ${d > 0 ? "💗 +" : "💔 "}${d}</p>`).join("") : ""}</div>
      ${lessonHtml(step)}${nextBtnHtml()}`;
    bindNext(area);
  };
}

// --- multi
function renderMulti(area, step) {
  const opts = shuffle(step.options.map((o, k) => ({ ...o, k })));
  const picked = new Set();
  area.innerHTML = questionHtml(step, `<p class="q-sub">選択中 <b id="pickN">0</b> / ${step.pick}</p>`) +
    `<div class="opts multi">${opts.map(o => `<button type="button" class="opt" data-k="${o.k}"><span class="check"></span>${esc(o.t)}</button>`).join("")}</div>
    <button type="button" class="btn btn-gold big full" id="multiGo" disabled>決定</button><div id="fb"></div>`;
  const wrap = area.querySelector(".opts");
  wrap.onclick = e => {
    const b = e.target.closest(".opt");
    if (!b || wrap.classList.contains("answered")) return;
    const k = +b.dataset.k;
    if (picked.has(k)) picked.delete(k);
    else if (picked.size < step.pick) picked.add(k);
    else { toast(`${step.pick}つまで選べます`); return; }
    b.classList.toggle("on", picked.has(k));
    $("pickN").textContent = picked.size;
    $("multiGo").disabled = picked.size !== step.pick;
  };
  $("multiGo").addEventListener("click", () => {
    wrap.classList.add("answered");
    $("multiGo").hidden = true;
    let hit = 0;
    area.querySelectorAll(".opt").forEach(x => {
      const o = step.options[+x.dataset.k];
      const on = picked.has(+x.dataset.k);
      if (on && o.ok) hit++;
      x.classList.add(o.ok ? "best" : on ? "wrong" : "dim");
      x.disabled = true;
      x.insertAdjacentHTML("beforeend", `<span class="opt-fb">${o.ok ? "✓ " : on ? "✗ " : ""}${esc(o.fb)}</span>`);
    });
    const s = Math.round(hit / step.pick * 3 * 10) / 10;
    recordStep(step, s, 3);
    const v = verdict(s, 3);
    $("fb").innerHTML = `<div class="fb ${v.cls}"><p class="fb-head">${v.icon} ${v.label}　${hit} / ${step.pick} 正解</p><p>緑色が正解の選択肢です。それぞれの解説も読んでみよう。</p></div>${lessonHtml(step)}${nextBtnHtml()}`;
    bindNext(area);
  });
}

// --- order
function renderOrder(area, step) {
  const pool = shuffle(step.items.map((t, k) => ({ t, k })));
  const ans = [];
  area.innerHTML = questionHtml(step) + `
    <ol class="order-ans" id="orderAns"></ol>
    <div class="order-pool" id="orderPool"></div>
    <button type="button" class="btn btn-gold big full" id="orderGo" disabled>決定</button><div id="fb"></div>`;
  const draw = () => {
    $("orderAns").innerHTML = ans.map((k, n) => `<li><button type="button" class="ord-item placed" data-k="${k}"><span class="ord-n">${n + 1}</span>${esc(step.items[k])}<span class="ord-x">×</span></button></li>`).join("") ||
      `<li class="ord-empty">↓ 下の項目を、上から順にタップ</li>`;
    $("orderPool").innerHTML = pool.filter(p => !ans.includes(p.k)).map(p => `<button type="button" class="ord-item" data-k="${p.k}">${esc(p.t)}</button>`).join("");
    $("orderGo").disabled = ans.length !== step.items.length;
  };
  $("orderPool").onclick = e => {
    const b = e.target.closest(".ord-item");
    if (!b) return;
    ans.push(+b.dataset.k);
    draw();
  };
  $("orderAns").onclick = e => {
    const b = e.target.closest(".ord-item");
    if (!b || $("orderAns").classList.contains("answered")) return;
    ans.splice(ans.indexOf(+b.dataset.k), 1);
    draw();
  };
  $("orderGo").addEventListener("click", () => {
    $("orderAns").classList.add("answered");
    $("orderGo").hidden = true;
    let hit = 0;
    $("orderAns").querySelectorAll(".ord-item").forEach((b, n) => {
      const ok = +b.dataset.k === n;
      if (ok) hit++;
      b.classList.add(ok ? "best" : "wrong");
      b.disabled = true;
    });
    const s = Math.round(hit / step.items.length * 3 * 10) / 10;
    recordStep(step, s, 3);
    const v = verdict(s, 3);
    $("fb").innerHTML = `<div class="fb ${v.cls}"><p class="fb-head">${v.icon} ${v.label}　${hit} / ${step.items.length} 正しい位置</p>
      <p>正しい順番：</p><ol class="right-order">${step.items.map(t => `<li>${esc(t)}</li>`).join("")}</ol></div>${lessonHtml(step)}${nextBtnHtml()}`;
    bindNext(area);
  });
  draw();
}

// --- write（任意：自分で書いてみる）
function renderWrite(area, step) {
  const reviewers = metIds();
  const def = reviewers.includes(step.reviewer) ? step.reviewer : reviewers[0];
  area.innerHTML = `
    <div class="win q-win">${speakerHtml("manabe")}
      <p class="q-text">せっかくだから、自分でもタイトルとリード文を書いてみよう！（任意・スキップOK）</p>
      <div class="facts"><p class="facts-head">📝 事実メモ</p><ul>${step.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul></div>
    </div>
    <div class="win write-win">
      <label class="field"><span>タイトル</span><textarea id="wTitle" rows="2" placeholder="誰が・何を・どうした＋ニュースポイント"></textarea><small class="count" id="wTitleN">0字</small></label>
      <label class="field"><span>リード文</span><textarea id="wLead" rows="5" placeholder="〇〇株式会社（本社：…）は、…を〇月〇日に…します。"></textarea><small class="count" id="wLeadN">0字</small></label>
      <div class="write-btns">
        <button type="button" class="btn" id="wCheck">✅ セルフチェック</button>
        <span class="ai-box">
          <select id="wRev" aria-label="添削してもらう記者">${reviewers.map(id => `<option value="${id}" ${id === def ? "selected" : ""}>${REPORTERS[id].icon} ${esc(REPORTERS[id].name)}</option>`).join("")}</select>
          <button type="button" class="btn btn-ai" id="wAi">🤖 記者AIに読んでもらう</button>
        </span>
      </div>
      <div id="wOut"></div>
    </div>
    <button type="button" class="btn btn-gold big full" id="stepNext">次へ ▶</button>`;
  const t = $("wTitle"), l = $("wLead");
  const counts = () => { $("wTitleN").textContent = `${t.value.trim().length}字`; $("wLeadN").textContent = `${l.value.trim().length}字`; };
  t.addEventListener("input", counts);
  l.addEventListener("input", counts);
  let checked = false, reviewed = false;
  $("wCheck").addEventListener("click", () => {
    const title = t.value.trim(), lead = l.value.trim();
    if (!title || !lead) { toast("タイトルとリード文を書いてからチェックしよう"); return; }
    const res = selfCheck(title, lead, step.keywords);
    const pass = res.filter(r => r[0]).length;
    $("wOut").innerHTML = `<div class="check-list"><p class="fb-head">セルフチェック ${pass} / ${res.length}</p>
      <ul>${res.map(([ok, msg]) => `<li class="${ok ? "ok" : "ng"}">${ok ? "✓" : "△"} ${esc(msg)}</li>`).join("")}</ul>
      <p class="muted small">※ 機械的なチェックです。最後は“記者が読みたくなるか”で判断しよう。</p></div>`;
    if (!checked) { checked = true; play.skill.write = (play.skill.write || 0) + pass * 2; play.bonusXp += pass * 3; }
  });
  $("wAi").addEventListener("click", async () => {
    const title = t.value.trim(), lead = l.value.trim();
    if (!title || !lead) { toast("タイトルとリード文を書いてからにしよう"); return; }
    if (!getKey()) { toast("設定画面でAPIキーを保存すると使えます"); return; }
    const rid = $("wRev").value;
    const btn = $("wAi");
    btn.disabled = true;
    $("wOut").innerHTML = `<p class="muted small">${REPORTERS[rid].icon} ${esc(REPORTERS[rid].name)}さんが読んでいます…</p>`;
    try {
      const p = await reviewRelease(rid, step.facts, title, lead);
      const score = parseInt(p.SCORE, 10);
      $("wOut").innerHTML = `<div class="ai-review">
        <div class="ai-head">${speakerHtml(rid)}${Number.isFinite(score) ? `<span class="ai-score">${score}<small>点</small></span>` : ""}</div>
        ${p.GOOD ? `<p class="fb-good">👍 ${esc(p.GOOD)}</p>` : ""}
        ${p.ADVICE ? `<p class="fb-point">💡 ${esc(p.ADVICE)}</p>` : ""}
        ${p.REWRITE ? `<div class="rewrite"><p class="muted small">記者ならこう見出しをつける</p><p>${esc(p.REWRITE)}</p></div>` : ""}</div>`;
      if (!reviewed) { reviewed = true; play.skill.write = (play.skill.write || 0) + 6; play.bonusXp += 15; play.aff[rid] = (play.aff[rid] || 0) + 2; }
    } catch (e) {
      $("wOut").innerHTML = `<p class="err">${esc(e.message)}</p>`;
    } finally {
      btn.disabled = false;
    }
  });
  $("stepNext").addEventListener("click", nextStep);
}

function selfCheck(title, lead, keywords) {
  const all = title + lead;
  return [
    [title.length >= 20 && title.length <= 60, `タイトルの長さ（${title.length}字）：20〜60字が目安`],
    [/[0-9０-９一二三四五六七八九十百千万]/.test(title), "タイトルに数字が入っている（具体性）"],
    [keywords.some(k => title.includes(k)), "タイトルに会社名・商品名などの固有名詞が入っている"],
    [!/(最高|絶対|神|衝撃|史上|爆誕|必見|ヤバ|やば|No\.?1|ナンバーワン)/i.test(all), "誇張・主観的な表現を使っていない"],
    [lead.length >= 80 && lead.length <= 300, `リード文の長さ（${lead.length}字）：80〜300字が目安`],
    [/\d+\s*月|[０-９]+\s*月|\d+\s*日|[０-９]+\s*日|月間|期|週/.test(lead), "リード文に“いつ”が入っている"],
    [keywords.some(k => lead.includes(k)), "リード文に“誰が・何を”の固有名詞が入っている"],
    [/(します|しました|開始|発売|発表|実施|開設|公開)/.test(lead), "リード文で“何をするか”を言い切っている"]
  ];
}

// --- pitch（記者に届ける）
function renderPitch(area, step) {
  const ids = metIds();
  const sel = new Set();
  area.innerHTML = `
    <div class="win q-win">${speakerHtml("manabe")}<p class="q-text">どの記者さんに届ける？（最大${step.max}人）</p>
      <p class="q-sub">記者ごとの“読者”と“関心”をよく見て選ぼう。合わないネタを送ると、信頼が下がることも…。</p></div>
    <div class="pitch-list">${ids.map(id => {
      const r = REPORTERS[id], rs = state.rep[id];
      return `<button type="button" class="pitch-card" data-id="${id}" style="--c:${r.color}">
        <span class="p-icon">${r.icon}</span>
        <span class="p-body">
          <strong>${esc(r.name)}</strong>
          <span class="p-outlet">${esc(r.outlet)}｜${esc(r.type)}</span>
          <span class="p-int">${r.interests.map(x => `<em>${esc(x)}</em>`).join("")}</span>
          <span class="p-bond">🤝 ${esc(bondOf(rs.aff).label)} <span class="mini-bar"><span style="width:${rs.aff}%"></span></span></span>
        </span>
        <span class="p-check"></span>
      </button>`;
    }).join("")}</div>
    <button type="button" class="btn btn-gold big full" id="pitchGo" disabled>📨 届ける</button>`;
  area.querySelector(".pitch-list").onclick = e => {
    const b = e.target.closest(".pitch-card");
    if (!b) return;
    const id = b.dataset.id;
    if (sel.has(id)) sel.delete(id);
    else if (sel.size < step.max) sel.add(id);
    else { toast(`届けられるのは${step.max}人までです`); return; }
    b.classList.toggle("on", sel.has(id));
    $("pitchGo").disabled = sel.size === 0;
    $("pitchGo").textContent = sel.size ? `📨 ${sel.size}人に届ける` : "📨 届ける";
  };
  $("pitchGo").addEventListener("click", () => {
    play.pitched = [...sel];
    nextStep();
  });
}

// ============ 結果 ============
function gradeOf(q) {
  return q >= 0.9 ? "S" : q >= 0.75 ? "A" : q >= 0.55 ? "B" : "C";
}
function finishCase() {
  const { c } = play;
  const sum = play.results.reduce((a, r) => a + r.s, 0);
  const max = play.results.reduce((a, r) => a + r.max, 0) || 1;
  const q = sum / max;
  const grade = gradeOf(q);
  const rec = state.cases[c.id];
  const first = !rec?.done;
  const promo = play.results.filter(r => r.skill === "promo");
  const promoQ = promo.length ? promo.reduce((a, r) => a + r.s / r.max, 0) / promo.length : 0.5;

  // 記者の反応
  const outcomes = [];
  let reach = 0;
  if (c.crisis) {
    // 平時に築いた信頼（信頼度50以上）があれば、多少のミスがあっても公平に報じてもらえる
    Object.keys(c.crisisClips.good).forEach(rid => {
      if (!isMet(rid)) return;
      const aff = state.rep[rid].aff + (play.aff[rid] || 0);
      const trusted = aff >= 50;
      const good = q >= 0.7 || (trusted && q >= 0.5);
      outcomes.push({ rid, covered: true, head: (good ? c.crisisClips.good : c.crisisClips.bad)[rid], crisis: true, good, trusted });
    });
  } else {
    play.pitched.forEach(rid => {
      const f = c.fit[rid] || 0;
      const aff = state.rep[rid].aff + (play.aff[rid] || 0);
      const p = f === 0 ? 0 : clamp([0, 0.15, 0.45, 0.7][f] + (q - 0.5) * 0.6 + aff / 100 * 0.3, 0.05, 0.97);
      const covered = Math.random() < p;
      let d = covered ? (f >= 3 ? 10 : 8) : f >= 2 ? 4 : f === 1 ? 0 : -8;
      play.aff[rid] = (play.aff[rid] || 0) + d;
      if (covered) reach += REPORTERS[rid].reach * (0.5 + 0.5 * q) * (1 + 0.6 * promoQ);
      outcomes.push({ rid, f, covered, head: c.clips[rid], d });
    });
  }

  // 反映
  const scale = first ? 1 : 0.5;
  const covered = outcomes.filter(o => o.covered && !o.crisis).length;
  const xp = Math.round((150 * q + covered * 30 + play.bonusXp) * scale);
  const skillGain = {};
  Object.entries(play.skill).forEach(([k, v]) => { skillGain[k] = Math.round(v * scale); });
  const affGain = { ...play.aff };
  const ap = first ? FIRST_AP : REPLAY_AP;

  Object.entries(skillGain).forEach(([k, v]) => addSkill(k, v));
  Object.entries(affGain).forEach(([rid, d]) => changeAff(rid, d));
  state.reach += reach;
  state.ap += ap;
  outcomes.filter(o => o.covered).forEach(o => {
    state.clips = state.clips.filter(x => !(x.case === c.id && x.rid === o.rid));
    state.clips.push({ case: c.id, rid: o.rid, head: o.head, good: o.crisis ? o.good : true });
  });
  const best = rec?.best && "SABC".indexOf(rec.best) < "SABC".indexOf(grade) ? rec.best : grade;
  state.cases[c.id] = { done: true, best, plays: (rec?.plays || 0) + 1 };
  addXp(xp);
  saveState();

  renderResult({ c, q, grade, outcomes, reach, xp, skillGain, affGain, ap, first });
  play = null;
}

function renderResult({ c, q, grade, outcomes, reach, xp, skillGain, affGain, ap, first }) {
  go("result");
  const crisis = c.crisis;
  const covered = outcomes.filter(o => o.covered && !o.crisis).length;
  const gradeMsg = {
    S: "完璧な仕事！記者からもクライアントからも大きな信頼を得た。",
    A: "いい仕事！PRの基本がしっかり身についてきた。",
    B: "まずまず。PR手帖で復習すると、もっと伸びるはず。",
    C: "今回は苦戦…。解説を読み直して、リプレイしてみよう。"
  }[grade];

  const outHtml = outcomes.map((o, n) => {
    const r = REPORTERS[o.rid];
    if (o.crisis) {
      return `<div class="out-card ${o.good ? "hit" : "miss"}" style="--d:${n * 0.5 + 0.6}s;--c:${r.color}">
        <div class="out-head"><span class="p-icon">${r.icon}</span><span><strong>${esc(r.name)}</strong><span class="muted small">${esc(r.outlet)}</span></span>
        <span class="out-badge">${o.good ? "公平な報道" : "厳しい報道"}</span></div>
        ${o.trusted ? `<p class="out-why">🤝 日頃の信頼関係があったので、事情を丁寧に聞いてくれた。</p>` : ""}
        ${clipHtml(o.rid, o.head, !o.good)}</div>`;
    }
    const st = o.covered ? "hit" : o.f >= 1 ? "miss" : "off";
    const badge = o.covered ? "📰 掲載！" : o.f >= 1 ? "今回は見送り" : "読者とズレ…";
    const say = o.covered ? r.say.hit : o.f >= 1 ? r.say.miss : r.say.off;
    const why = c.why[o.rid] || "この媒体の読者・関心とは、少し距離があった。";
    return `<div class="out-card ${st}" style="--d:${n * 0.5 + 0.6}s;--c:${r.color}">
      <div class="out-head"><span class="p-icon">${r.icon}</span><span><strong>${esc(r.name)}</strong><span class="muted small">${esc(r.outlet)}</span></span>
      <span class="out-badge">${badge}</span></div>
      <p class="out-say">「${esc(say)}」</p>
      <p class="out-why">💡 ${esc(why)}</p>
      ${o.covered ? clipHtml(o.rid, o.head) : ""}
      <p class="out-aff">${o.d > 0 ? `💗 信頼 +${o.d}` : o.d < 0 ? `💔 信頼 ${o.d}` : "信頼 ±0"}</p>
    </div>`;
  }).join("");

  const skillHtml = Object.entries(skillGain).filter(([, v]) => v > 0).map(([k, v]) => `<li>${SKILLS[k].icon} ${esc(SKILLS[k].label)} <b>+${v}</b></li>`).join("");
  const affHtml = Object.entries(affGain).filter(([, d]) => d).map(([rid, d]) => `<li>${REPORTERS[rid].icon} ${esc(REPORTERS[rid].name)} <b class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : ""}${d}</b></li>`).join("");
  const showEndingBtn = c.final && first;
  const delay = outcomes.length * 0.5 + 0.8;

  $("resultArea").innerHTML = `
    <div class="result-top">
      <p class="eyebrow">第${c.ch}章　${esc(c.title)}</p>
      <h1 class="result-title">${crisis ? "危機対応 完了" : "案件 完了！"}</h1>
      <div class="grade-big g-${grade}"><span>${crisis ? "信頼回復度" : "評価"}</span>${grade}</div>
      <p class="result-msg">${gradeMsg}</p>
      <p class="muted small">正解率 ${Math.round(q * 100)}%${first ? "" : "（リプレイ：獲得量は半分）"}</p>
    </div>
    <h2 class="sec-title">${crisis ? "📰 報道のされ方" : `📨 記者の反応（掲載 ${covered} / ${outcomes.length}）`}</h2>
    <div class="out-list">${outHtml || `<p class="muted">（今回は記者への配信はありませんでした）</p>`}</div>
    ${crisis ? `<div class="win crisis-note" style="--d:${delay}s">${q >= 0.7
      ? "☕ 真鍋先輩「誠実でスピーディーな対応だった。記者さんも公平に報じてくれたね。ピンチは、信頼を示すチャンスでもあるんだ。」"
      : "☕ 真鍋先輩「対応が後手に回ってしまったね…。危機のときこそ、スピードと誠実さ。PR手帖で復習しておこう。」"}</div>` : ""}
    <div class="win reward" style="--d:${delay}s">
      <h2 class="win-title">獲得したもの</h2>
      <div class="reward-grid">
        ${crisis ? "" : `<div><p>🌏 世の中に届いた</p><b>${fmtPeople(reach)}</b></div>`}
        <div><p>⚡ PRパワー</p><b>+${xp}</b></div>
        <div><p>🎟️ アポ</p><b>+${ap}</b></div>
      </div>
      ${skillHtml ? `<ul class="gain-list">${skillHtml}</ul>` : ""}
      ${affHtml ? `<p class="small muted">記者との信頼</p><ul class="gain-list">${affHtml}</ul>` : ""}
    </div>
    <div class="result-btns" style="--d:${delay + 0.3}s">
      ${showEndingBtn ? `<button type="button" class="btn btn-gold big full" id="toEnding">🎬 エピローグへ</button>` : `<button type="button" class="btn btn-gold big full" data-go="home">🏠 オフィスにもどる</button>`}
      ${showEndingBtn ? "" : `<button type="button" class="btn full" data-go="relations">🤝 記者と交流する（🎟️${state.ap}）</button>`}
    </div>`;
  if (showEndingBtn) $("toEnding").addEventListener("click", showEnding);
}

function clipHtml(rid, head, bad) {
  const r = REPORTERS[rid];
  return `<div class="clip ${bad ? "bad" : ""}"><p class="clip-outlet">${esc(r.outlet)}</p><p class="clip-head">${esc(head)}</p></div>`;
}

// ============ ending ============
function showEnding() {
  go("ending");
  const area = $("endingArea");
  runDialog(area, EPILOGUE, () => {
    state.ended = true;
    saveState();
    const strong = metIds().filter(id => state.rep[id].aff >= 50).length;
    const title = state.reach >= 25000000 ? "世の中を動かすPRプランナー" : state.reach >= 10000000 ? "頼れるPRプランナー" : "一歩ずつ届けるPRプランナー";
    const sub = strong >= 3 ? "そして、記者に愛されるPRパーソン" : strong >= 1 ? "記者との信頼を育て中" : "記者との関係づくりは、これから";
    const grades = CASES.map(c => state.cases[c.id]?.best || "-").join(" ");
    area.innerHTML = `
      <div class="ending">
        <p class="eyebrow">ENDING</p>
        <p class="end-lead">${fmt("{name}")}さんに贈られた肩書きは…</p>
        <div class="win end-card">
          <p class="end-title">${esc(title)}</p>
          <p class="end-sub">${esc(sub)}</p>
        </div>
        <div class="win end-stats">
          <p>🌏 世の中に届いた人数　<b>${fmtPeople(state.reach)}</b></p>
          <p>📰 掲載記事　<b>${state.clips.length}本</b></p>
          <p>🤝 信頼関係にある記者　<b>${strong}人</b></p>
          <p>📋 各章の評価　<b>${grades}</b></p>
          <p>⚡ Lv.${levelInfo().lv}「${esc(levelInfo().title)}」</p>
        </div>
        <p class="end-msg">PR Questはここでおしまい…ではありません。<br>リプレイで全章Sランクを目指したり、記者さんとの交流で“相棒”を増やしたりできます。<br>そしてゲームの外でも、あなたのPRの冒険は続きます。</p>
        <button type="button" class="btn btn-gold big full" data-go="home">🏠 オフィスにもどる</button>
      </div>`;
  });
}

// ============ relations ============
function eventReady(id) {
  const rs = state.rep[id], evs = REPORTERS[id].events;
  return rs && rs.ev < evs.length && rs.aff >= evs[rs.ev].min;
}
function renderRelations() {
  $("relMap").innerHTML = relMapSvg();
  $("relMap").onclick = e => {
    const n = e.target.closest("[data-rid]");
    if (n) openSheet(n.dataset.rid);
  };
  $("reporterList").innerHTML = REPORTER_ORDER.map(id => {
    const r = REPORTERS[id], rs = state.rep[id];
    if (!rs) return `<div class="rep-card unknown"><span class="p-icon">？</span><span class="p-body"><strong>まだ出会っていない記者</strong><span class="muted small">案件を進めると出会える</span></span></div>`;
    return `<button type="button" class="rep-card" data-rid="${id}" style="--c:${r.color}">
      <span class="p-icon">${r.icon}</span>
      <span class="p-body"><strong>${esc(r.name)}</strong><span class="p-outlet">${esc(r.outlet)}｜${esc(r.type)}</span>
        <span class="p-bond">🤝 ${esc(bondOf(rs.aff).label)} <span class="mini-bar"><span style="width:${rs.aff}%"></span></span> <small>${rs.aff}</small></span></span>
      ${eventReady(id) ? `<span class="ev-dot">💬</span>` : ""}
    </button>`;
  }).join("");
  $("reporterList").onclick = e => {
    const b = e.target.closest("[data-rid]");
    if (b) openSheet(b.dataset.rid);
  };
}
function relMapSvg() {
  const W = 340, H = 300, cx = W / 2, cy = H / 2;
  const n = REPORTER_ORDER.length;
  const nodes = REPORTER_ORDER.map((id, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / n;
    return { id, x: cx + 125 * Math.cos(a), y: cy + 112 * Math.sin(a) };
  });
  const lines = nodes.map(nd => {
    const rs = state.rep[nd.id];
    if (!rs) return `<line x1="${cx}" y1="${cy}" x2="${nd.x.toFixed(1)}" y2="${nd.y.toFixed(1)}" class="rm-line unknown"/>`;
    return `<line x1="${cx}" y1="${cy}" x2="${nd.x.toFixed(1)}" y2="${nd.y.toFixed(1)}" class="rm-line" style="stroke:${REPORTERS[nd.id].color};stroke-width:${(1.5 + rs.aff / 12).toFixed(1)};opacity:${(0.35 + rs.aff / 160).toFixed(2)}"/>`;
  }).join("");
  const circles = nodes.map(nd => {
    const r = REPORTERS[nd.id], rs = state.rep[nd.id];
    if (!rs) return `<g class="rm-node unknown"><circle cx="${nd.x.toFixed(1)}" cy="${nd.y.toFixed(1)}" r="22"/><text x="${nd.x.toFixed(1)}" y="${(nd.y + 6).toFixed(1)}" text-anchor="middle" class="rm-q">？</text></g>`;
    return `<g class="rm-node" data-rid="${nd.id}" tabindex="0" role="button" aria-label="${esc(r.name)}">
      <circle cx="${nd.x.toFixed(1)}" cy="${nd.y.toFixed(1)}" r="24" style="stroke:${r.color}"/>
      <text x="${nd.x.toFixed(1)}" y="${(nd.y + 8).toFixed(1)}" text-anchor="middle" class="rm-emoji">${r.icon}</text>
      <text x="${nd.x.toFixed(1)}" y="${(nd.y + 40).toFixed(1)}" text-anchor="middle" class="rm-name">${esc(r.name.split(" ")[0])}・${esc(bondOf(rs.aff).label)}</text>
      ${eventReady(nd.id) ? `<circle cx="${(nd.x + 18).toFixed(1)}" cy="${(nd.y - 18).toFixed(1)}" r="7" class="rm-ev"/>` : ""}
    </g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="rel-map" role="img" aria-label="記者との関係マップ">
    ${lines}${circles}
    <g class="rm-me"><circle cx="${cx}" cy="${cy}" r="28"/><text x="${cx}" y="${cy + 8}" text-anchor="middle" class="rm-emoji">🙋</text>
    <text x="${cx}" y="${cy + 44}" text-anchor="middle" class="rm-name">${esc(state.name || "あなた")}</text></g>
  </svg>`;
}

function openSheet(id) {
  const r = REPORTERS[id], rs = state.rep[id];
  if (!rs) return;
  const b = bondOf(rs.aff);
  const evs = r.events;
  const ready = eventReady(id);
  const more = rs.ev < evs.length;
  const secrets = r.secrets.map((s, k) => {
    const need = BONDS[k + 1].min;
    return rs.aff >= need ? `<li>🔓 「${esc(s)}」</li>` : `<li class="locked">🔒 信頼度 ${need} で解放（関係「${esc(BONDS[k + 1].label)}」）</li>`;
  }).join("");
  $("sheetBody").innerHTML = `
    <div class="prof-head" style="--c:${r.color}">
      <span class="prof-icon">${r.icon}</span>
      <div><h2>${esc(r.name)}</h2><p>${esc(r.outlet)}<br><span class="muted small">${esc(r.role)}｜${esc(r.type)}｜読者・視聴者 約${fmtPeople(r.reach)}</span></p></div>
    </div>
    <div class="prof-bond"><span>🤝 ${esc(b.label)}</span><span class="bar"><span style="width:${rs.aff}%"></span></span><b>${rs.aff}</b></div>
    <dl class="prof-dl">
      <dt>関心</dt><dd>${r.interests.map(x => `<em class="tag">${esc(x)}</em>`).join("")}</dd>
      <dt>喜ぶこと</dt><dd>${esc(r.likes)}</dd>
      <dt>苦手なこと</dt><dd>${esc(r.dislikes)}</dd>
    </dl>
    <h3 class="prof-sub">記者の本音</h3>
    <ul class="secrets">${secrets}</ul>
    <div class="prof-actions">
      ${ready ? `<button type="button" class="btn btn-gold full" id="evStart" ${state.ap > 0 ? "" : "disabled"}>💬 交流イベント（🎟️1）</button>`
        : more ? `<p class="muted small">次の交流イベントは、信頼度 ${evs[rs.ev].min} から</p>` : ""}
      <button type="button" class="btn full" id="chatStart" ${state.ap > 0 ? "" : "disabled"}>☕ 近況を交換する（🎟️1・信頼+4）</button>
      ${state.ap > 0 ? `<p class="muted small center">残りアポ 🎟️${state.ap}</p>` : `<p class="muted small center">🎟️アポがありません。案件をクリアするともらえます。</p>`}
    </div>`;
  const sheet = $("sheet");
  sheet.classList.add("open");
  sheet.setAttribute("aria-hidden", "false");
  $("evStart")?.addEventListener("click", () => { closeSheet(); startEvent(id); });
  $("chatStart")?.addEventListener("click", () => {
    if (state.ap <= 0) return;
    state.ap--;
    changeAff(id, 4);
    addSkill("relation", 2);
    addXp(4);
    saveState();
    const unlocked = r.secrets.filter((_, k) => rs.aff >= BONDS[k + 1].min);
    const tip = unlocked.length ? unlocked[Math.floor(Math.random() * unlocked.length)] : r.hello;
    toast(`${r.icon} ${r.name.split(" ")[0]}さんと近況を交換した（信頼+4）`);
    openSheet(id);
    $("sheetBody").insertAdjacentHTML("afterbegin", `<p class="chat-bubble">${r.icon}「${esc(tip)}」</p>`);
    renderHeader();
    if (currentView === "relations") renderRelations();
  });
}
// 確認ダイアログ（ブラウザの confirm は埋め込み表示で使えないことがあるため自前で出す）
function askConfirm(html, yesLabel, onYes) {
  $("sheetBody").innerHTML = `<p class="confirm-text">${html}</p>
    <button type="button" class="btn btn-gold full" id="cfYes">${esc(yesLabel)}</button>
    <button type="button" class="btn full" data-close>キャンセル</button>`;
  $("sheet").classList.add("open");
  $("sheet").setAttribute("aria-hidden", "false");
  $("cfYes").addEventListener("click", () => { closeSheet(); onYes(); });
}
function closeSheet() {
  $("sheet").classList.remove("open");
  $("sheet").setAttribute("aria-hidden", "true");
}
$("sheet").addEventListener("click", e => { if (e.target.closest("[data-close]")) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

function startEvent(id) {
  const r = REPORTERS[id], rs = state.rep[id];
  const ev = r.events[rs.ev];
  if (!ev || state.ap <= 0) return;
  state.ap--;
  saveState();
  go("event");
  const area = $("eventArea");
  runDialog(area, [["sys", ev.scene], [ev.who, ev.q]], () => {
    const opts = shuffle(ev.options.map((o, k) => ({ ...o, k })));
    area.innerHTML = `<div class="win q-win">${speakerHtml(ev.who)}<p class="q-text">${fmt(ev.q)}</p></div>
      <div class="opts">${opts.map(o => `<button type="button" class="opt" data-k="${o.k}">${esc(o.t)}</button>`).join("")}</div><div id="evFb"></div>`;
    area.querySelector(".opts").onclick = e => {
      const b = e.target.closest(".opt");
      const wrap = area.querySelector(".opts");
      if (!b || wrap.classList.contains("answered")) return;
      wrap.classList.add("answered");
      const o = ev.options[+b.dataset.k];
      const best = Math.max(...ev.options.map(x => x.d));
      area.querySelectorAll(".opt").forEach(x => { if (ev.options[+x.dataset.k].d === best) x.classList.add("best"); x.disabled = true; });
      b.classList.add("picked");
      rs.ev++;
      changeAff(id, o.d);
      if (o.d > 0) { addSkill("relation", o.d); addXp(EVENT_XP); }
      saveState();
      const v = o.d === best ? verdict(3, 3) : o.d > 0 ? verdict(2, 3) : verdict(0, 3);
      $("evFb").innerHTML = `<div class="fb ${v.cls}"><p class="fb-head">${v.icon} ${o.d > 0 ? `💗 信頼 +${o.d}` : o.d < 0 ? `💔 信頼 ${o.d}` : "信頼 ±0"}</p><p>${esc(o.fb)}</p></div>
        <button type="button" class="btn btn-gold big full" data-go="relations">🤝 リレーションにもどる</button>`;
      renderHeader();
    };
  });
}

// ============ scrap ============
function renderScrap() {
  if (!state.clips.length) {
    $("clipList").innerHTML = `<div class="empty win"><p>まだ記事はありません。</p><p class="muted small">案件をクリアして、記者に掲載してもらおう！</p></div>`;
    return;
  }
  $("clipList").innerHTML = CASES.map(c => {
    const cl = state.clips.filter(x => x.case === c.id);
    if (!cl.length) return "";
    return `<h2 class="sec-title">${c.icon} 第${c.ch}章　${esc(c.title)}</h2>
      <div class="clip-grid">${cl.map(x => {
        const r = REPORTERS[x.rid];
        return `<article class="clip big ${x.good === false ? "bad" : ""}"><p class="clip-outlet">${esc(r.outlet)}</p><p class="clip-head">${esc(x.head)}</p><p class="clip-by">${r.icon} ${esc(r.name)}</p></article>`;
      }).join("")}</div>`;
  }).join("");
}

// ============ notes ============
function renderNotes() {
  const html = CASES.map(c => {
    const items = c.steps.map((s, i) => ({ s, i })).filter(({ s, i }) => s.lesson && state.notes[`${c.id}:${i}`]);
    if (!items.length) return "";
    return `<details class="win note-group" open><summary>${c.icon} 第${c.ch}章　${esc(c.title)}<span class="muted small">（${items.length}）</span></summary>
      ${items.map(({ s }) => `<div class="note"><h3>${esc(s.lesson.t)}</h3><p>${esc(s.lesson.b)}</p></div>`).join("")}</details>`;
  }).join("");
  $("notesList").innerHTML = html || `<div class="empty win"><p>まだ何も書かれていません。</p><p class="muted small">案件を進めると、学んだことが記録されます。</p></div>`;
}

// ============ settings ============
function renderSettings() {
  $("setName").value = state.name;
  const key = getKey();
  $("keyStatus").textContent = key ? `✅ 保存済み（…${key.slice(-4)}）` : "キーは console.anthropic.com で発行できます。";
  $("keyDelete").hidden = !localStorage.getItem(KEY_STORE);
  $("apiKey").value = "";
}
$("setNameSave").addEventListener("click", () => {
  state.name = $("setName").value.trim() || "あなた";
  saveState();
  toast("名前を変更しました");
});
$("keySave").addEventListener("click", () => {
  const v = $("apiKey").value.trim();
  if (!/^sk-ant-/.test(v)) { toast("sk-ant- で始まるキーを入れてください"); return; }
  try { localStorage.setItem(KEY_STORE, v); } catch (e) { toast("保存できませんでした"); return; }
  toast("🔑 保存しました");
  renderSettings();
});
$("keyDelete").addEventListener("click", () => {
  try { localStorage.removeItem(KEY_STORE); } catch (e) { /* storage unavailable */ }
  toast("キーを削除しました");
  renderSettings();
});
$("resetBtn").addEventListener("click", () => {
  askConfirm("すべての進行状況・記者との関係・記事が消えます。<br>本当にリセットしますか？", "リセットする", () => {
    state = freshState();
    saveState();
    $("nameInput").value = "";
    go("title");
  });
});

// ============ Claude API（任意） ============
// 静的サイトなのでサーバーは持たず、利用者自身のAPIキーでブラウザから直接呼ぶ
const KEY_STORE = "pr-quest-key";
const MODEL = "claude-opus-5-5";
const SDK_URL = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk/+esm";

function getKey() {
  try { return localStorage.getItem(KEY_STORE) || localStorage.getItem("talk-lab-key") || ""; } catch (e) { return ""; }
}
let sdkPromise = null;
async function claude({ system, messages, maxTokens = 2000 }) {
  sdkPromise ||= import(SDK_URL).then(m => m.default);
  let Anthropic;
  try {
    Anthropic = await sdkPromise;
  } catch (e) {
    sdkPromise = null;
    throw new Error("AIの読み込みに失敗しました。通信環境を確認してください。");
  }
  const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
  let res;
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system,
      messages
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくないようです。設定画面で確認してください。");
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error("このAPIキーでは利用できません（権限エラー）。");
    if (e instanceof Anthropic.RateLimitError) throw new Error("混み合っています。少し待ってからもう一度どうぞ。");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("通信できませんでした。ネット接続を確認してください。");
    if (e instanceof Anthropic.APIError) throw new Error(`AIでエラーが起きました（${e.status ?? "?"}）。`);
    throw e;
  }
  if (res.stop_reason === "refusal") throw new Error("この内容にはAIが答えられませんでした。別の書き方で試してください。");
  return res.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
}

function parseTagged(text, labels) {
  const out = {};
  const parts = text.split(new RegExp(`^\\s*(${labels.join("|")}):`, "m"));
  for (let i = 1; i < parts.length; i += 2) out[parts[i]] = parts[i + 1].trim();
  if (!Object.keys(out).length) out[labels[1]] = text.trim();
  return out;
}

async function reviewRelease(rid, facts, title, lead) {
  const r = REPORTERS[rid];
  const system = `あなたは日本の${r.type}「${r.outlet}」の${r.role}、${r.name}です（架空の人物）。
関心：${r.interests.join("、")}
喜ぶこと：${r.likes}
苦手なこと：${r.dislikes}
新人のPRパーソンが、下の事実メモをもとにプレスリリースのタイトルとリード文を書きました。
あなたの媒体で記事にしたくなるか、という記者の目線で講評してください。口調は親しみやすく、でも率直に。事実メモにない情報を勝手に足さないこと。
次の形式だけで、日本語で答えてください：
SCORE: <0〜100の整数>
GOOD: <良い点を1文>
ADVICE: <あなたの媒体の視点で、いちばん大事な改善点を1〜2文>
REWRITE: <あなたならこう書く、というタイトル案（60字以内）>`;
  const text = await claude({
    system,
    messages: [{ role: "user", content: `【事実メモ】\n${facts.map(f => `・${f}`).join("\n")}\n\n【タイトル】\n${title}\n\n【リード文】\n${lead}` }]
  });
  return parseTagged(text, ["SCORE", "GOOD", "ADVICE", "REWRITE"]);
}

// ============ boot ============
go(state.name ? "home" : "title");
