/* 最後の午餐ルーレット — 目黒 */
(() => {
  const DEFAULT_SHOPS = ["貴味苑", "I-rottah", "キートドン", "めぐろ大黒屋"];
  const AREA = "目黒";
  const STORE_KEY = "lunch-roulette-meguro";
  const SPIN_MS = 5200;

  // 壁画っぽい配色（ワイン / 金 / 群青 / 象牙）を順番に使う
  const PALETTE = [
    { fill: "#7a1f2b", text: "#f4e8cc" },
    { fill: "#d4a64a", text: "#2a1418" },
    { fill: "#23466e", text: "#f4e8cc" },
    { fill: "#f4e8cc", text: "#2a1418" },
    { fill: "#5a1520", text: "#f0d48a" },
    { fill: "#9c7426", text: "#fff6dd" },
  ];

  const $ = (id) => document.getElementById(id);
  const wheel = $("wheel");
  const spinBtn = $("spinBtn");
  const verdict = $("verdict");
  const verdictName = $("verdictName");
  const mapLink = $("mapLink");
  const againBtn = $("againBtn");
  const list = $("shopList");
  const count = $("count");
  const addForm = $("addForm");
  const addInput = $("addInput");
  const noRepeat = $("noRepeat");
  const resetBtn = $("resetBtn");
  const lastPickEl = $("lastPick");

  // ---------- state ----------
  let state = load();
  let rotation = 0;
  let spinning = false;

  function load() {
    const fallback = { shops: [...DEFAULT_SHOPS], noRepeat: false, last: null };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return fallback;
      const data = JSON.parse(raw);
      if (!Array.isArray(data.shops) || data.shops.length === 0) return fallback;
      return {
        shops: data.shops.filter((s) => typeof s === "string" && s.trim()).slice(0, 12),
        noRepeat: !!data.noRepeat,
        last: typeof data.last === "string" ? data.last : null,
      };
    } catch {
      return fallback;
    }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* private mode etc. */ }
  }

  // ---------- wheel drawing ----------
  const SVG_NS = "http://www.w3.org/2000/svg";
  const R = 100;
  const point = (deg, r = R) => {
    const rad = (deg * Math.PI) / 180;
    return [r * Math.sin(rad), -r * Math.cos(rad)]; // 0° = 真上、時計回り
  };
  const el = (name, attrs) => {
    const node = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const colorAt = (i, n) => {
    // 最後と最初が同じ色で隣り合わないようにずらす
    let idx = i % PALETTE.length;
    if (n > 1 && i === n - 1 && idx === 0) idx = 1;
    return PALETTE[idx];
  };

  function drawWheel() {
    wheel.innerHTML = "";
    const shops = state.shops;
    const n = shops.length;
    const seg = 360 / n;

    // 外周の金の縁
    wheel.appendChild(el("circle", { r: R + 8, fill: "#d4a64a" }));
    wheel.appendChild(el("circle", { r: R + 3, fill: "#2a1418" }));

    shops.forEach((name, i) => {
      const { fill, text } = colorAt(i, n);
      const start = i * seg;
      const end = start + seg;
      let shape;
      if (n === 1) {
        shape = el("circle", { r: R, fill });
      } else {
        const [x1, y1] = point(start);
        const [x2, y2] = point(end);
        const large = seg > 180 ? 1 : 0;
        shape = el("path", {
          d: `M0 0 L${x1} ${y1} A${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`,
          fill,
          stroke: "#2a1418",
          "stroke-width": 1.2,
        });
      }
      shape.classList.add("seg");
      shape.dataset.index = i;
      wheel.appendChild(shape);

      // 店名：中心から外向きに放射状に配置
      const mid = start + seg / 2;
      // 半角は全角の約 0.6 文字分として幅を見積もる
      const len = [...name].reduce((w, c) => w + (/[\x20-\x7e]/.test(c) ? 0.6 : 1), 0);
      // 中央ボタンと外周の間（半径 34〜96）に収まる大きさにする
      const size = Math.max(6.5, Math.min(13, 60 / Math.max(len, 1), seg * 0.28));
      // 左半分は文字が逆さにならないよう 180° 返す
      const flip = mid > 180;
      const label = el("text", {
        x: 0,
        y: 0,
        fill: text,
        "font-size": size.toFixed(1),
        transform: flip
          ? `rotate(${mid + 90}) translate(${-R * 0.65} 0)`
          : `rotate(${mid - 90}) translate(${R * 0.65} 0)`,
      });
      label.classList.add("seg-label");
      label.textContent = name;
      wheel.appendChild(label);
    });

    // 中心の小さな飾り（ボタンの下に隠れる程度）
    wheel.appendChild(el("circle", { r: 18, fill: "#2a1418" }));
  }

  // ---------- list ----------
  function renderList() {
    list.innerHTML = "";
    const n = state.shops.length;
    state.shops.forEach((name, i) => {
      const li = document.createElement("li");
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.style.background = colorAt(i, n).fill;
      const nm = document.createElement("span");
      nm.className = "shop-name";
      nm.textContent = name;
      const rm = document.createElement("button");
      rm.className = "remove";
      rm.type = "button";
      rm.textContent = "×";
      rm.setAttribute("aria-label", `${name} を外す`);
      rm.disabled = n <= 2;
      rm.style.visibility = n <= 2 ? "hidden" : "visible";
      rm.addEventListener("click", () => {
        if (spinning) return;
        state.shops.splice(i, 1);
        if (state.last === name) state.last = null;
        commit();
      });
      li.append(sw, nm, rm);
      list.appendChild(li);
    });
    count.textContent = `${n} 軒`;
    noRepeat.checked = state.noRepeat;
    lastPickEl.textContent = state.last ? `前回の午餐：${state.last}` : "";
  }

  function commit() {
    save();
    drawWheel();
    renderList();
    verdict.hidden = true;
  }

  // ---------- spin ----------
  function pickIndex() {
    const n = state.shops.length;
    let candidates = state.shops.map((_, i) => i);
    if (state.noRepeat && state.last && n > 1) {
      const filtered = candidates.filter((i) => state.shops[i] !== state.last);
      if (filtered.length) candidates = filtered;
    }
    const buf = new Uint32Array(1);
    let r;
    if (window.crypto && crypto.getRandomValues) {
      crypto.getRandomValues(buf);
      r = buf[0] / 2 ** 32;
    } else {
      r = Math.random();
    }
    return candidates[Math.floor(r * candidates.length)];
  }

  function spin() {
    if (spinning || state.shops.length < 2) return;
    spinning = true;
    spinBtn.disabled = true;
    verdict.hidden = true;
    wheel.querySelectorAll(".seg.win").forEach((s) => s.classList.remove("win"));

    const n = state.shops.length;
    const seg = 360 / n;
    const idx = pickIndex();
    // セグメントの端ギリギリに止まらないよう、中央寄り 70% の範囲でランダムに
    const offset = (Math.random() - 0.5) * seg * 0.7;
    const targetAngle = idx * seg + seg / 2 + offset;
    const current = ((rotation % 360) + 360) % 360;
    const delta = ((360 - targetAngle - current) % 360 + 360) % 360;
    const turns = 6 + Math.floor(Math.random() * 3);
    rotation += turns * 360 + delta;
    wheel.style.transform = `rotate(${rotation}deg)`;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => finish(idx), reduced ? 50 : SPIN_MS + 80);
  }

  function finish(idx) {
    const name = state.shops[idx];
    state.last = name;
    save();

    const segEl = wheel.querySelector(`.seg[data-index="${idx}"]`);
    if (segEl) segEl.classList.add("win");

    verdictName.textContent = name;
    mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${AREA}`)}`;
    verdict.hidden = false;
    lastPickEl.textContent = `前回の午餐：${name}`;
    if (navigator.vibrate) navigator.vibrate([40, 60, 120]);

    spinning = false;
    spinBtn.disabled = false;
    verdict.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ---------- events ----------
  spinBtn.addEventListener("click", spin);
  againBtn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    spin();
  });

  addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = addInput.value.trim();
    if (!name || spinning) return;
    if (state.shops.includes(name)) { addInput.select(); return; }
    if (state.shops.length >= 12) { addInput.value = ""; addInput.placeholder = "食卓は12軒まで"; return; }
    state.shops.push(name);
    addInput.value = "";
    commit();
  });

  noRepeat.addEventListener("change", () => {
    state.noRepeat = noRepeat.checked;
    save();
  });

  resetBtn.addEventListener("click", () => {
    if (spinning) return;
    state = { shops: [...DEFAULT_SHOPS], noRepeat: state.noRepeat, last: null };
    commit();
  });

  drawWheel();
  renderList();
})();
