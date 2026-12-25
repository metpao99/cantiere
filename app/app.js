"use strict";
/* Cantiere – interfaccia della chat con Claude Code sul NAS */
const $ = s => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const touch = matchMedia("(pointer:coarse)").matches;

const S = { convs: [], cur: null, msgs: [], live: null, es: null, files: [], browse: "", tbrowse: "",
  tab: localStorage.getItem("cantiere-tab") || "chat", teams: [], team: null, poll: 0,
  teamView: localStorage.getItem("cantiere-teamview") || "log" };

/* ---------- collegamento col NAS: avviso in alto e nuovi tentativi ---------- */
const NET = { down: false, timer: 0, okTimer: 0, onBack: null, why: "" };
function netShow() {
  const n = $("#net"); clearTimeout(NET.okTimer);
  n.className = ""; n.hidden = false;
  n.innerHTML = `<span class="spin"></span><span>${esc(NET.why)} · riprovo…</span>`;
  const b = el("button", "", "Riprova"); b.type = "button"; b.onclick = () => ping(true); n.append(b);
}
function setDown(why) {
  NET.why = navigator.onLine === false ? "Il telefono è senza rete" : why || "Non collegato al NAS";
  if (!NET.down) { NET.down = true; }
  netShow(); schedulePing(4000);
}
function setUp() {
  if (!NET.down) return;
  NET.down = false;
  const n = $("#net"); n.className = "ok"; n.textContent = "Di nuovo collegato"; n.hidden = false;
  NET.okTimer = setTimeout(() => n.hidden = true, 2000);
  const f = NET.onBack; NET.onBack = null;
  if (f) f(); else if (!$("#app").hidden) refreshAll();
}
function schedulePing(ms) { clearTimeout(NET.timer); NET.timer = setTimeout(() => ping(), ms); }
async function ping(manual) {
  if (document.visibilityState !== "visible" && !manual) return schedulePing(15000);
  try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch("/api/state", { credentials: "same-origin", cache: "no-store", signal: ctl.signal });
    clearTimeout(to);
    if (r.status >= 500) throw new Error();
    const s = await r.json();   // se risponde qualcos'altro (es. pagina d'errore) non è il Cantiere
    setUp(); schedulePing(20000);
    return s;
  } catch { setDown(NET.why && NET.down ? NET.why : "Il NAS non risponde (spento o fuori rete?)"); }
}
function refreshAll() {
  loadConvs().catch(() => {}); notifyUpdate();
  if (S.team) loadTeam(S.team.id, true);
  if (S.cur) { closeStream(); S.live = null; loadConv(S.cur.id, true); }
}
addEventListener("offline", () => setDown("Il telefono è senza rete"));
addEventListener("online", () => ping(true));

async function api(path, opts = {}) {
  const o = { method: opts.method || "GET", headers: {}, credentials: "same-origin" };
  if (opts.body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(opts.body); }
  let r;
  try { r = await fetch(path, o); }
  catch { setDown("Non collegato al NAS"); throw new Error("NAS non raggiungibile: riprova quando torna il collegamento"); }
  if (r.status === 502 || r.status === 503 || r.status === 504) { setDown("Il server del Cantiere non risponde"); throw new Error("Il server del Cantiere non risponde"); }
  setUp();
  let data = {};
  try { data = await r.json(); } catch {}
  if (r.status === 401 && path !== "/api/login") { showLogin(); throw new Error(data.error || "Accedi"); }
  if (!r.ok) throw new Error(data.error || `Errore ${r.status}`);
  return data;
}


/* ---------- temi (contrasti verificati: testo ≥ 7:1, testo secondario/link/pulsanti ≥ 4,5:1, sia chiaro sia scuro) ---------- */
const THEMES = {"mare": {"name": "Mare", "light": {"--bg": "#f2f5f8", "--card": "#fbfcfe", "--fg": "#16212b", "--muted": "#55636f", "--line": "#d5dde5", "--accent": "#1f5f8b", "--accent-fg": "#f4f8fb", "--soft": "#dfeaf3", "--warn": "#8a5e00", "--warn-bg": "#f6ebcc", "--bad": "#a3361f", "--bad-bg": "#f6dcd4", "--code-bg": "#e9eef3"}, "dark": {"--bg": "#0f161d", "--card": "#17212b", "--fg": "#e4ebf1", "--muted": "#9aabbb", "--line": "#2a3744", "--accent": "#7db9e8", "--accent-fg": "#0b1a26", "--soft": "#18293a", "--warn": "#e2b04a", "--warn-bg": "#3a2f12", "--bad": "#ec8a72", "--bad-bg": "#3d1d15", "--code-bg": "#0b1218"}}, "salvia": {"name": "Salvia", "light": {"--bg": "#f3f5f0", "--card": "#fbfcf9", "--fg": "#1c241c", "--muted": "#55614e", "--line": "#d6ddd0", "--accent": "#3b6843", "--accent-fg": "#f3f8f2", "--soft": "#e2eadc", "--warn": "#805b06", "--warn-bg": "#f4ebcf", "--bad": "#a3361f", "--bad-bg": "#f5ddd5", "--code-bg": "#e8ede3"}, "dark": {"--bg": "#121812", "--card": "#1a221a", "--fg": "#e3eadf", "--muted": "#a0ad99", "--line": "#2c3a2c", "--accent": "#8fc79a", "--accent-fg": "#0f1d12", "--soft": "#1f2d21", "--warn": "#dcb257", "--warn-bg": "#3a2f13", "--bad": "#ec8a72", "--bad-bg": "#3d1d15", "--code-bg": "#0d130d"}}, "terracotta": {"name": "Terracotta", "light": {"--bg": "#f8f4f0", "--card": "#fdfbf9", "--fg": "#2a1d17", "--muted": "#69554a", "--line": "#e3d8cf", "--accent": "#9c4327", "--accent-fg": "#fdf6f2", "--soft": "#f1e4da", "--warn": "#805800", "--warn-bg": "#f5e9c8", "--bad": "#a12b2b", "--bad-bg": "#f6dada", "--code-bg": "#efe7df"}, "dark": {"--bg": "#1a1310", "--card": "#241a16", "--fg": "#f0e6df", "--muted": "#b9a497", "--line": "#3a2c25", "--accent": "#eb9a7a", "--accent-fg": "#2a120a", "--soft": "#2f211b", "--warn": "#e2b04a", "--warn-bg": "#3a2f12", "--bad": "#f08a8a", "--bad-bg": "#3f1a1a", "--code-bg": "#130d0b"}}, "lavanda": {"name": "Lavanda", "light": {"--bg": "#f5f3f8", "--card": "#fcfbfe", "--fg": "#221c2b", "--muted": "#5d546a", "--line": "#dcd6e4", "--accent": "#5a499c", "--accent-fg": "#f6f4fc", "--soft": "#e7e2f1", "--warn": "#805b06", "--warn-bg": "#f4ebcf", "--bad": "#a3361f", "--bad-bg": "#f6dcd4", "--code-bg": "#ebe7f1"}, "dark": {"--bg": "#15121b", "--card": "#1e1a26", "--fg": "#e9e4f1", "--muted": "#a89fb8", "--line": "#332c40", "--accent": "#b5a5f0", "--accent-fg": "#1a1233", "--soft": "#252036", "--warn": "#e2b04a", "--warn-bg": "#3a2f12", "--bad": "#ec8a72", "--bad-bg": "#3d1d15", "--code-bg": "#100d15"}}, "grafite": {"name": "Grafite", "light": {"--bg": "#f4f4f5", "--card": "#fcfcfc", "--fg": "#18181b", "--muted": "#595961", "--line": "#dcdce0", "--accent": "#2f2f35", "--accent-fg": "#fafafa", "--soft": "#e6e6e9", "--warn": "#805b06", "--warn-bg": "#f4ebcf", "--bad": "#a3361f", "--bad-bg": "#f6dcd4", "--code-bg": "#eaeaec"}, "dark": {"--bg": "#111113", "--card": "#1b1b1e", "--fg": "#ececee", "--muted": "#a1a1aa", "--line": "#2e2e33", "--accent": "#e4e4e7", "--accent-fg": "#18181b", "--soft": "#232327", "--warn": "#e2b04a", "--warn-bg": "#3a2f12", "--bad": "#ec8a72", "--bad-bg": "#3d1d15", "--code-bg": "#0c0c0e"}}};
const darkMQ = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const t = THEMES[localStorage.getItem("cantiere-theme")] || THEMES.mare;
  const sch = localStorage.getItem("cantiere-scheme") || "auto";
  const dark = sch === "dark" || (sch === "auto" && darkMQ.matches);
  const root = document.documentElement, p = t[dark ? "dark" : "light"];
  for (const [k, v] of Object.entries(p)) root.style.setProperty(k, v);
  root.style.colorScheme = dark ? "dark" : "light";
  root.classList.toggle("dark", dark);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.content = p["--bg"]);
}
function renderThemes() {
  const box = $("#themes"); if (!box) return;
  const cur = localStorage.getItem("cantiere-theme") || "mare", dark = document.documentElement.classList.contains("dark");
  box.innerHTML = "";
  for (const [k, t] of Object.entries(THEMES)) {
    const p = t[dark ? "dark" : "light"], b = el("button", "theme");
    b.type = "button"; b.setAttribute("aria-pressed", k === cur ? "true" : "false");
    b.innerHTML = `<span class="sw" style="background:${p["--bg"]};border-color:${p["--line"]}"><i style="background:${p["--accent"]}"></i><i style="background:${p["--soft"]}"></i></span>${esc(t.name)}`;
    b.onclick = () => { localStorage.setItem("cantiere-theme", k); applyTheme(); renderThemes(); };
    box.append(b);
  }
  $("#schemeSel").value = localStorage.getItem("cantiere-scheme") || "auto";
  $("#sbSel").value = localStorage.getItem("cantiere-statusbar") === "glass" ? "glass" : "auto";
}
applyTheme();
darkMQ.addEventListener("change", () => { applyTheme(); renderThemes(); });

/* ---------- Markdown essenziale (il testo viene sempre ripulito prima) ---------- */
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
       .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>")
       .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
       .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => `<code>${codes[i]}</code>`);
}
/* colori del codice: piccolo evidenziatore (commenti, testi, numeri, parole chiave, funzioni) */
const KW = new Set(("if else elif for while do return function def class import from export const let var new try catch except finally " +
  "raise throw with as in of not and or is async await yield break continue pass lambda true false null None True False undefined " +
  "this self switch case default static public private void int float str bool dict list echo then fi done esac local source " +
  "select insert update delete where create table into values set struct impl fn pub use mod match enum interface type extends").split(" "));
function highlight(code, lang) {
  const hash = /^(py|python|sh|bash|shell|zsh|yaml|yml|toml|ini|conf|r|rb|ruby|dockerfile|make|makefile|)$/i.test(lang || "");
  const slash = !/^(py|python|sh|bash|shell|zsh|yaml|yml|toml|ini|conf)$/i.test(lang || "");
  const parts = [
    /("""[\s\S]*?"""|'''[\s\S]*?''')/.source,
    slash ? /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)/.source : "((?!))",
    hash ? /(#[^\n]*)/.source : "((?!))",
    /(<!--[\s\S]*?-->)/.source,
    /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)/.source,
    /(\b\d+(?:\.\d+)?\b)/.source,
    /([A-Za-z_$][\w$]*)(?=\s*\()/.source,
    /([A-Za-z_$][\w$]*)/.source,
  ];
  const re = new RegExp(parts.join("|"), "g");
  let out = "", last = 0, m;
  while ((m = re.exec(code))) {
    if (m.index === re.lastIndex) { re.lastIndex++; continue; }
    out += esc(code.slice(last, m.index)); last = re.lastIndex;
    const t = m[0], cls = m[1] ? "s" : m[2] || m[3] || m[4] ? "c" : m[5] ? "s" : m[6] ? "n" : m[7] ? (KW.has(t) ? "k" : "f") : KW.has(t) ? "k" : "";
    out += cls ? `<span class="tk-${cls}">${esc(t)}</span>` : esc(t);
  }
  return out + esc(code.slice(last));
}
function md(src) {
  const L = String(src || "").split("\n"), out = [];
  const isList = l => /^\s*([-*+]|\d+[.)])\s+/.test(l);
  const isTable = i => /^\s*\|.*\|\s*$/.test(L[i]) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}/.test(L[i + 1]);
  const special = i => /^\s*```/.test(L[i]) || /^#{1,6}\s/.test(L[i]) || isList(L[i]) || /^\s*>/.test(L[i]) || isTable(i) || /^\s*(-{3,}|\*{3,})\s*$/.test(L[i]);
  let i = 0;
  while (i < L.length) {
    const l = L[i];
    const fence = l.match(/^\s*```\s*([\w+.#-]*)/);
    if (fence) {
      const buf = []; i++;
      while (i < L.length && !/^\s*```\s*$/.test(L[i])) buf.push(L[i++]);
      i++;
      out.push(`<div class="code"><div class="codebar"><span>${esc(fence[1])}</span><button type="button" class="copy">Copia</button></div><pre><code>${buf.length > 400 ? esc(buf.join("\n")) : highlight(buf.join("\n"), fence[1])}</code></pre></div>`);
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const h = l.match(/^(#{1,6})\s+(.*)/);
    if (h) { const n = Math.min(6, h[1].length + 2); out.push(`<h${n}>${inline(esc(h[2]))}</h${n}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
    if (isTable(i)) {
      const cells = r => r.trim().replace(/^\||\|$/g, "").split("|").map(c => inline(esc(c.trim())));
      const head = cells(L[i]); i += 2; const rows = [];
      while (i < L.length && /^\s*\|.*\|\s*$/.test(L[i])) rows.push(cells(L[i++]));
      out.push(`<div class="tbl"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      const buf = [];
      while (i < L.length && /^\s*>/.test(L[i])) buf.push(L[i++].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote>${md(buf.join("\n"))}</blockquote>`); continue;
    }
    if (isList(l)) {
      const ordered = /^\s*\d/.test(l), items = [];
      while (i < L.length && (isList(L[i]) || (/^\s{2,}\S/.test(L[i]) && items.length))) {
        if (isList(L[i])) items.push(L[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ""));
        else items[items.length - 1] += "\n" + L[i].trim();
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map(t => `<li>${inline(esc(t)).replace(/\n/g, "<br>")}</li>`).join("")}</${tag}>`);
      continue;
    }
    const buf = [];
    while (i < L.length && L[i].trim() && !special(i)) buf.push(L[i++]);
    out.push(`<p>${buf.map(b => inline(esc(b))).join("<br>")}</p>`);
  }
  return out.join("");
}

/* ---------- icone ---------- */
const ICON = {
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>',
  err: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
};
const TOOL_NAMES = { Bash: "Comando", Read: "Legge", Write: "Scrive", Edit: "Modifica", MultiEdit: "Modifica", Glob: "Cerca file",
  Grep: "Cerca testo", WebFetch: "Apre pagina", WebSearch: "Cerca sul web", Task: "Sotto-agente", Agent: "Sotto-agente",
  TodoWrite: "Piano", NotebookEdit: "Notebook" };

/* ---------- disegno dei messaggi ---------- */
function toolEl(b, mid) {
  const d = el("details", "tool " + (b.status || "run"));
  d.dataset.id = b.id;
  const st = b.status === "ok" ? ICON.ok : (b.status === "err" || b.status === "stop") ? ICON.err : '<span class="spin"></span>';
  d.innerHTML = `<summary><span class="st">${st}</span><span class="nm">${esc(TOOL_NAMES[b.name] || b.name)}</span><span class="sm">${esc(b.summary)}</span></summary>`
    + (b.detail ? `<pre>${esc(b.detail)}</pre>` : "") + (b.result ? `<pre>${esc(b.result)}</pre>` : "");
  if (b.more && mid) {   // i dettagli arrivano solo quando si apre lo strumento (le chat lunghe restano leggere)
    d.addEventListener("toggle", async () => {
      if (!d.open || d.dataset.loaded) return;
      d.dataset.loaded = "1";
      const wait = el("pre", "", "Carico…"); d.append(wait);
      try {
        const r = await api(`/api/tool?msg=${mid}&id=${encodeURIComponent(b.id)}`);
        wait.remove();
        if (r.detail) d.append(el("pre", "", esc(r.detail)));
        if (r.result) d.append(el("pre", "", esc(r.result)));
        if (!r.detail && !r.result) d.append(el("pre", "", "Nessun dettaglio."));
      } catch (e) { wait.textContent = e.message; d.dataset.loaded = ""; }
    });
  }
  return d;
}
function botBlocks(box, blocks, mid) {
  box.innerHTML = "";
  for (const b of blocks) {
    if (b.type === "text" && b.text.trim()) { const t = el("div", "md"); t.innerHTML = md(b.text); box.append(t); }
    else if (b.type === "tool") box.append(toolEl(b, mid));
  }
}
function metaEl(meta) {
  const f = document.createDocumentFragment();
  if (meta.error) f.append(el("div", "note bad", esc(meta.error)));
  if (meta.stopped) f.append(el("div", "note warn", "Risposta fermata."));
  if (meta.denied && meta.denied.length) f.append(el("div", "note warn",
    `Claude voleva usare <b>${esc(meta.denied.map(n => TOOL_NAMES[n] || n).join(", "))}</b> ma la modalità scelta non lo permette. Se ti va bene, passa ad <b>Autonomo</b> e scrivi «continua».`));
  const bits = [];
  if (meta.seconds != null) bits.push(meta.seconds >= 60 ? `${Math.floor(meta.seconds / 60)} min ${meta.seconds % 60} s` : `${meta.seconds} s`);
  if (bits.length) f.append(el("div", "metaline", bits.join(" · ")));
  return f;
}
function msgEl(m) {
  if (m.role === "user") {
    const d = el("div", "msg user");
    const t = m.blocks.find(b => b.type === "text"); d.textContent = t ? t.text : "";
    const f = m.blocks.find(b => b.type === "files");
    if (f) { const fs = el("div", "files"); f.files.forEach(n => fs.append(el("span", "filechip", esc(n.replace(/^allegati\/\d{8}-\d{6}-/, ""))))); d.append(fs); }
    return d;
  }
  const d = el("div", "msg bot"); const box = el("div"); botBlocks(box, m.blocks, m.id); d.append(box, metaEl(m.meta || {}));
  return d;
}
/* "incollato in fondo": lo decide solo chi scorre col dito. Se sei in fondo ci resti qualunque cosa cambi
   (testo che arriva, barra in vetro che cambia altezza, tastiera): prima i puntini finivano sotto la barra */
const STICK = { on: true };
function nearBottom() { return STICK.on; }
function toBottom() { const s = $("#scroller"); STICK.on = true; s.scrollTop = s.scrollHeight; }
function initStick() {
  const s = $("#scroller");
  s.addEventListener("scroll", () => {
    STICK.on = s.scrollHeight - s.scrollTop - s.clientHeight < 80;
  }, { passive: true });
  const keep = () => { if (STICK.on) toBottom(); };
  new ResizeObserver(keep).observe(s);
  new ResizeObserver(keep).observe($("#msgs"));
  if (window.visualViewport) visualViewport.addEventListener("resize", keep);
}

/* animo solo quello che compare di nuovo (non tutto a ogni ridisegno) */
const SEEN = { scope: null, keys: new Set() };
function animNew(node, scope, key) {
  if (SEEN.scope !== scope) { SEEN.scope = scope; SEEN.keys = new Set(); SEEN.fresh = true; }
  if (!SEEN.keys.has(key)) { SEEN.keys.add(key); if (!SEEN.fresh) node.classList.add("anim"); }
  return node;
}
function renderMsgs() {
  const box = $("#msgs"); box.innerHTML = "";
  if (!S.cur) {
    box.append(el("div", "empty", S.tab === "team"
      ? `<h2>Team</h2><p>Più sessioni di Claude, ognuna nella sua cartella, che si passano il lavoro. Tu scrivi al capo e segui lo scambio.</p><button class="btn" id="emptyNew">Nuovo team</button>`
      : `<h2>Ciao!</h2><p>Apri una conversazione: scegli una cartella del NAS e Claude ci lavora dentro con te.</p><button class="btn" id="emptyNew">Nuova conversazione</button>`));
    $("#emptyNew").onclick = openNew; return;
  }
  if (!S.msgs.length && !S.live) box.append(el("div", "empty", `<p>Claude lavora in <code>${esc(S.cur.folder || "~")}</code>. Chiedigli cosa vuoi costruire.</p>`));
  if (S.msgsMore) {   // le chat lunghe si caricano a pezzi: il telefono resta veloce
    const b = el("button", "btn ghost older", "Mostra messaggi precedenti"); b.type = "button";
    b.onclick = () => loadOlder(() => { S.convLimit += 30; return loadConv(S.cur.id, true); });
    box.append(b);
  }
  const off = (S.msgsTotal || S.msgs.length) - S.msgs.length;
  S.msgs.forEach((m, i) => box.append(animNew(msgEl(m), "c" + S.cur.id, m.role + (off + i))));
  if (S.live) { S.live.node = animNew(el("div", "msg bot"), "c" + S.cur.id, "assistant" + (off + S.msgs.length)); box.append(S.live.node); drawLive(); }
  SEEN.fresh = false;
  if (S.keepTop) return;   // caricando i messaggi precedenti resto dove ero
  toBottom();
}
let raf = 0;
function drawLive() {
  if (!S.live || !S.live.node) return;
  const stick = nearBottom();
  const n = S.live.node; n.innerHTML = "";
  const box = el("div"); botBlocks(box, S.live.blocks); n.append(box);
  const last = S.live.blocks[S.live.blocks.length - 1];
  if (!last || last.type !== "text" || !last.text) n.append(el("div", "thinking", '<span class="dots"><i></i><i></i><i></i></span>Claude sta lavorando…'));
  else { const mds = n.querySelectorAll(".md"), t = mds[mds.length - 1]; if (t) (t.lastElementChild || t).append(el("span", "caret")); }
  if (stick) toBottom();
}
const scheduleDraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawLive(); }); };

/* ---------- flusso della risposta in corso ---------- */
function closeStream() { if (S.es) { S.es.close(); S.es = null; } }
function openStream(id) {
  closeStream();
  S.live = { blocks: [], node: null };
  const es = new EventSource(`/api/convs/${id}/events`);
  S.es = es;
  es.onmessage = e => {
    if (!S.cur || S.cur.id !== id) return closeStream();
    const ev = JSON.parse(e.data), L = S.live;
    if (ev.op === "text_start") L.blocks.push({ type: "text", text: "" });
    else if (ev.op === "text") { const b = L.blocks[L.blocks.length - 1]; if (b && b.type === "text") b.text += ev.d; else L.blocks.push({ type: "text", text: ev.d }); }
    else if (ev.op === "tool") L.blocks.push(ev.block);
    else if (ev.op === "result") { const b = L.blocks.find(x => x.id === ev.id); if (b) { b.status = ev.status; b.result = ev.result; } }
    else if (ev.op === "done" || ev.op === "idle") { closeStream(); S.live = null; loadConv(id, true); loadConvs(); return; }
    scheduleDraw();
  };
  es.onerror = () => { ping(); if (es.readyState === EventSource.CLOSED) { S.es = null; setTimeout(() => S.cur && S.cur.id === id && loadConv(id, true), 2000); } };
  setBusy(true);
}
function setBusy(b) {
  const s = $("#sendBtn"); s.classList.toggle("stop", b); s.innerHTML = b ? ICON.stop : ICON.send;
  s.setAttribute("aria-label", b ? "Ferma" : "Invia");
}

/* ---------- conversazioni ---------- */
function ago(t) {
  const s = Date.now() / 1000 - t;
  if (s < 60) return "ora"; if (s < 3600) return `${Math.floor(s / 60)} min fa`;
  const d = new Date(t * 1000), today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
}
function renderTabs() {
  const busy = { chat: S.convs.some(c => c.running), team: S.teams.some(t => t.running) };
  document.querySelectorAll(".tabs button").forEach(b => {
    b.setAttribute("aria-selected", b.dataset.tab === S.tab ? "true" : "false");
    let d = b.querySelector(".dot");
    if (busy[b.dataset.tab] && !d) { d = el("span", "dot"); d.title = "Qualcuno sta lavorando"; b.append(d); }
    else if (!busy[b.dataset.tab] && d) d.remove();
  });
  /* sul telefono il menu è chiuso: il pallino compare anche sul pulsante ≡ */
  const mb = $("#menuBtn"), any = busy.chat || busy.team, md = mb.querySelector(".dot");
  if (any && !md) mb.append(el("span", "dot")); else if (!any && md) md.remove();
  $("#newLbl").textContent = S.tab === "team" ? "Nuovo team" : "Nuova conversazione";
}
function setTab(t) { S.tab = t; localStorage.setItem("cantiere-tab", t); renderTabs(); renderList(); if (t === "team") loadTeams().catch(() => {}); if (!S.cur && !S.team) renderMsgs(); }
function renderList() {
  renderTabs();
  if (S.tab === "team") return renderTeamList();
  const nav = $("#convList"); nav.innerHTML = "";
  if (!S.convs.length) { const p = el("p", "muted small", "Nessuna conversazione."); p.style.padding = "4px 10px"; nav.append(p); }
  for (const c of S.convs) {
    const b = el("button", "conv");
    b.setAttribute("aria-current", S.cur && S.cur.id === c.id ? "true" : "false");
    b.innerHTML = `<div class="t">${c.running ? '<span class="dot" title="Al lavoro"></span>' : ""}<span>${esc(c.title)}</span></div><div class="s">${esc(c.folder || "~")} · ${ago(c.updated)}</div>`;
    b.onclick = () => { go(c.id); closeSide(); };
    nav.append(b);
  }
}
async function loadConvs() { S.convs = (await api("/api/convs")).convs; renderList(); loadTeams().catch(() => {}); loadUsage(); }
async function loadConv(id, keepScroll) {
  try {
    if (!S.cur || S.cur.id !== id) S.convLimit = 30;   // altra chat: si riparte dagli ultimi 30 messaggi
    const d = await api(`/api/convs/${id}?limit=${S.convLimit}`);
    if (location.hash.slice(1) !== id) return;
    S.cur = d.conv; S.msgs = d.msgs; S.msgsTotal = d.total; S.msgsMore = d.more; S.team = null; stopPoll(); composerFor("chat");
    $("#backTeam").hidden = !d.conv.team_id; $("#backTeam").dataset.team = d.conv.team_id || "";
    $("#convTitle").textContent = d.conv.title; $("#convFolder").textContent = (d.conv.team_id ? "membro del team · " : "") + "~/" + d.conv.folder;
    $("#moreBtn").hidden = false; $("#filesBtn").hidden = false; $("#docsBtn").hidden = false; $("#composer").hidden = false;
    $("#modeSel").value = d.conv.mode; $("#modelSel").value = d.conv.model; $("#effortSel").value = d.conv.effort || ""; paintEffort(); paintMode();
    if (d.conv.running) { if (!S.es) openStream(id); else S.live = S.live || { blocks: [] }; }
    else { closeStream(); S.live = null; setBusy(false); }
    renderMsgs(); renderList();
  } catch (e) { toast(e.message); go(""); }
}
/* carica la parte precedente (chat o team) mantenendo la posizione di lettura */
async function loadOlder(fn) {
  const s = $("#scroller"), h0 = s.scrollHeight, t0 = s.scrollTop;
  S.keepTop = true;
  try { await fn(); } finally { S.keepTop = false; }
  s.scrollTop = s.scrollHeight - h0 + t0;
}
/* navigazione senza cronologia: così iOS non offre il "torna indietro" col dito, che si sovrapponeva al menu */
function go(h) {
  const nav = () => { history.replaceState(null, "", h ? "#" + h : location.pathname + location.search); return route(); };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion:reduce)").matches)
    document.startViewTransition(() => Promise.race([nav(), new Promise(r => setTimeout(r, 1500))]));
  else nav();
}
function route() {
  const id = location.hash.slice(1);
  closeStream(); S.live = null; setBusy(false); stopPoll(); $("#backTeam").hidden = true;
  if (id.startsWith("t-")) { S.cur = null; if (S.tab !== "team") setTab("team"); return loadTeam(id.slice(2)); }
  S.team = null; composerFor("chat");
  if (!id) {
    S.cur = null; S.msgs = [];
    $("#convTitle").textContent = "Cantiere"; $("#convFolder").textContent = "";
    $("#moreBtn").hidden = true; $("#filesBtn").hidden = true; $("#docsBtn").hidden = true; $("#composer").hidden = true; renderMsgs(); renderList(); return;
  }
  return loadConv(id);
}

/* ---------- invio ---------- */
async function send(e) {
  e.preventDefault();
  if (S.team) return teamSend();
  if (!S.cur) return;
  if (S.es || S.live) { try { await api(`/api/convs/${S.cur.id}/stop`, { method: "POST", body: {} }); } catch (err) { toast(err.message); } return; }
  const text = $("#input").value.trim();
  if (!text && !S.files.length) return;
  const files = S.files.map(f => ({ name: f.name, data: f.data }));
  $("#sendBtn").disabled = true;
  try {
    await api(`/api/convs/${S.cur.id}/send`, { method: "POST", body: { text, files } });
    S.msgs.push({ role: "user", blocks: [{ type: "text", text }].concat(files.length ? [{ type: "files", files: files.map(f => f.name) }] : []) }); S.msgsTotal = (S.msgsTotal || 0) + 1;
    $("#input").value = ""; autosize(); S.files = []; renderPending();
    if (S.cur.title === "Nuova conversazione" && text) $("#convTitle").textContent = S.cur.title = text.replace(/\s+/g, " ").slice(0, 60);
    openStream(S.cur.id); renderMsgs(); loadConvs();
  } catch (err) { toast(err.message); }
  finally { $("#sendBtn").disabled = false; }
}
function autosize() { const t = $("#input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight + 2, innerHeight * 0.4) + "px"; }

/* allegati: le foto grandi vengono ridotte (meno attesa e meno consumo) */
function readFile(file) {
  return new Promise((res, rej) => {
    const big = /^image\/(jpeg|png|heic|heif|webp)$/.test(file.type) && file.size > 600 * 1024;
    const fr = new FileReader();
    fr.onerror = () => rej(new Error("Non riesco a leggere " + file.name));
    fr.onload = () => {
      if (!big) return res({ name: file.name, data: fr.result.split(",")[1] });
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1800 / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        res({ name: file.name.replace(/\.\w+$/, "") + ".jpg", data: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
      };
      img.onerror = () => res({ name: file.name, data: fr.result.split(",")[1] });
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
async function addFiles(list) {
  for (const f of list) {
    if (f.size > 15 * 1024 * 1024) { toast(`${f.name}: troppo grande (max 15 MB)`); continue; }
    try { S.files.push(await readFile(f)); } catch (e) { toast(e.message); }
  }
  renderPending();
}
function renderPending() {
  const p = $("#pending"); p.innerHTML = "";
  S.files.forEach((f, i) => {
    const c = el("span", "filechip", `${esc(f.name)} <button type="button" aria-label="Togli">×</button>`);
    c.querySelector("button").onclick = () => { S.files.splice(i, 1); renderPending(); };
    p.append(c);
  });
}

/* ---------- opzioni della conversazione ---------- */
function paintMode() { const s = $("#modeSel"); s.className = "mode-" + s.value; }
async function patchConv(body) {
  try { const d = await api(`/api/convs/${S.cur.id}`, { method: "PATCH", body }); S.cur = d.conv; $("#convTitle").textContent = d.conv.title; loadConvs(); }
  catch (e) { toast(e.message); }
}
async function more() {
  if (S.team) return openTeamOpts();
  if (S.cur) openConvDlg(S.cur);
}

/* ---------- nuova conversazione: scelta della cartella ---------- */
async function browse(path, t) {
  const k = t === true ? "t" : (t || ""), nav = p => browse(p, k);
  try {
    const d = await api("/api/folders?path=" + encodeURIComponent(path));
    S[k + "browse"] = d.path;
    $(k ? `#${k}Crumb` : "#crumb").textContent = d.root + (d.path ? "/" + d.path : "") + "/";
    const box = $(k ? `#${k}Dirs` : "#dirs"); box.innerHTML = "";
    if (d.parent !== null) { const up = el("button", "", ICON.up + "<span>Cartella superiore</span>"); up.type = "button"; up.onclick = () => nav(d.parent); box.append(up); }
    d.dirs.forEach(n => { const b = el("button", "", ICON.folder + `<span>${esc(n)}</span>`); b.type = "button"; b.onclick = () => nav((d.path ? d.path + "/" : "") + n); box.append(b); });
    if (!d.dirs.length) { const p = el("p", "muted small", "Nessuna sottocartella."); p.style.padding = "4px 12px"; box.append(p); }
  } catch (e) { toast(e.message); }
}
/* ---------- visualizzatore dei file (elenco della cartella della chat o del team, lettura di un file) ---------- */
const FV = { path: "", file: null, docs: false };
const fmtSize = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB";
const CODE_EXT = /\.(js|mjs|py|sh|json|css|html?|md|txt|csv|yml|yaml|toml|ini|conf|cfg|sql|xml|svg|webmanifest|log|env|txt)$/i;
function fvOpen() {
  const folder = S.team ? S.team.folder : S.cur && S.cur.folder;
  if (folder == null) return;
  if (FV.path !== folder && !FV.path.startsWith(folder + "/")) FV.path = folder;
  FV.file = null;
  fvList(FV.path); $("#filesDlg").showModal();
}
/* documenti .md del progetto: cartella della chat (o del team e dei suoi membri) e cartelle in più */
function docRoots() {
  const r = [];
  if (S.team) { r.push(S.team.folder); S.team.members.forEach(m => { r.push(m.folder); (m.dirs || []).forEach(d => r.push(d)); }); }
  else if (S.cur) { r.push(S.cur.folder); (S.cur.dirs || []).forEach(d => r.push(d)); }
  return [...new Set(r)];
}
function docsOpen() { FV.file = null; docsList(); $("#filesDlg").showModal(); }
async function docsList() {
  FV.docs = true; FV.file = null;
  $("#fvFile").hidden = true; $("#fvList").hidden = false; $("#fvHead").textContent = "Documenti";
  const roots = docRoots();
  $("#fvCrumb").textContent = roots.map(r => "~/" + r).join(" · ");
  const box = $("#fvList"); box.innerHTML = "";
  try {
    const d = await api("/api/docs?" + roots.map(r => "path=" + encodeURIComponent(r)).join("&"));
    d.docs.forEach(f => {
      const b = el("button", "doc", ICON.file + `<span class="nm"><b>${esc(f.name)}</b><small>~/${esc(f.dir)}</small></span><span class="sz">${ago(f.mtime)}</span>`);
      b.type = "button"; b.onclick = () => fvShow(f.path); box.append(b);
    });
    if (!d.docs.length) { const p = el("p", "muted small", "Nessun file .md nelle cartelle del progetto."); p.style.padding = "8px 12px"; box.append(p); }
  } catch (e) { toast(e.message); }
}
async function fvList(path) {
  FV.docs = false;
  $("#fvFile").hidden = true; $("#fvList").hidden = false; FV.file = null;
  $("#fvHead").textContent = "File";
  try {
    const d = await api("/api/files?path=" + encodeURIComponent(path));
    FV.path = d.path;
    $("#fvCrumb").textContent = "~/" + d.path + (d.path ? "/" : "");
    const box = $("#fvList"); box.innerHTML = "";
    const row = (icon, name, size, fn) => { const b = el("button", "", icon + `<span class="nm">${esc(name)}</span>` + (size != null ? `<span class="sz">${fmtSize(size)}</span>` : "")); b.type = "button"; b.onclick = fn; box.append(b); };
    if (d.parent !== null) row(ICON.up, "Cartella superiore", null, () => fvList(d.parent));
    d.dirs.forEach(n => row(ICON.folder, n, null, () => fvList((d.path ? d.path + "/" : "") + n)));
    d.files.forEach(f => row(ICON.file, f.name, f.size, () => fvShow((d.path ? d.path + "/" : "") + f.name)));
    if (!d.dirs.length && !d.files.length) { const p = el("p", "muted small", "Cartella vuota."); p.style.padding = "8px 12px"; box.append(p); }
  } catch (e) { toast(e.message); }
}
async function fvShow(path) {
  try {
    const d = await api("/api/file?path=" + encodeURIComponent(path));
    FV.file = path;
    $("#fvList").hidden = true; $("#fvFile").hidden = false;
    $("#fvHead").textContent = d.name;
    $("#fvInfo").textContent = fmtSize(d.size) + " · " + new Date(d.mtime * 1000).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
    const body = $("#fvBody"); body.innerHTML = "";
    if (d.image) { const im = new Image(); im.src = "/api/file?path=" + encodeURIComponent(path) + "&raw=1&t=" + d.mtime; im.alt = d.name; body.append(im); }
    else if (d.binary) body.append(el("p", "muted", "File binario: non si può mostrare."));
    else if (/\.(md|markdown)$/i.test(d.name)) { const m = el("div", "md"); m.innerHTML = md(d.text); body.append(m); }
    else {
      const ext = (d.name.match(/\.([a-z0-9]+)$/i) || [])[1] || "";
      const pre = el("pre"); pre.innerHTML = d.text.length > 60000 || !CODE_EXT.test(d.name) ? esc(d.text) : highlight(d.text, ext); body.append(pre);
    }
    if (d.truncated) body.append(el("p", "muted small", "File lungo: mostrato solo il primo MB."));
    speakStop(); FV.speakText = d.text && !d.binary && !d.image ? d.text : "";
    $("#fvSpeak").hidden = !(FV.speakText && "speechSynthesis" in window);
    $("#filesDlg .body").scrollTop = 0;
  } catch (e) { toast(e.message); }
}
/* lettura ad alta voce del file aperto (voce del telefono, niente server): a pezzi brevi, perché iOS tronca i testi lunghi */
const SPK = { parts: [], i: 0, on: false, paused: false };
function speakClean(t) {
  return t.replace(/```[\s\S]*?```/g, " ").replace(/`([^`]*)`/g, "$1").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*\|?\s*:?-{2,}[-|:\s]*$/gm, "").replace(/\|/g, ", ").replace(/^#{1,6}\s*(.*)$/gm, "$1.")
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, "").replace(/^\s*>\s?/gm, "").replace(/[*_~]{1,3}/g, "").replace(/[→▸·]/g, ", ");
}
function speakParts(t) {
  const out = [];
  speakClean(t).split(/\n+/).map(x => x.trim()).filter(Boolean).forEach(par => {
    (par.match(/[^.!?;:]+[.!?;:]*\s*/g) || [par]).forEach(f => {
      const last = out[out.length - 1];
      if (last && (last + f).length < 220) out[out.length - 1] = last.replace(/\s*$/, " ") + f; else out.push(f);
    });
  });
  return out;
}
/* voce: di default non la scelgo io (iOS usa quella di Accessibilità › Contenuto letto ad alta voce);
   in Impostazioni si può sceglierne un'altra tra quelle italiane, prima le migliori (Premium, Avanzata, Siri) */
const voiceRank = v => /premium/i.test(v.name + v.voiceURI) ? 0 : /enhanced|avanzat|siri|neural/i.test(v.name + v.voiceURI) ? 1 : /compact|eloquence|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|nonn/i.test(v.name + v.voiceURI) ? 3 : 2;
const itVoices = () => ("speechSynthesis" in window ? speechSynthesis.getVoices() : []).filter(v => /^it/i.test(v.lang))
  .sort((a, b) => voiceRank(a) - voiceRank(b) || a.name.localeCompare(b.name));
function chosenVoice() {
  const want = localStorage.getItem("cantiere-voice");
  return want ? itVoices().find(v => v.voiceURI === want) || null : null;
}
function renderVoices() {
  const sel = $("#voiceSel"); if (!sel) return;
  const box = sel.closest("label"); box.hidden = !("speechSynthesis" in window);
  const want = localStorage.getItem("cantiere-voice") || "";
  const lbl = ["Premium", "Avanzata", "", "di base"];
  sel.innerHTML = "";
  sel.append(new Option("Predefinita del telefono (Accessibilità)", ""));
  itVoices().forEach(v => { const r = voiceRank(v); sel.append(new Option(v.name + (lbl[r] ? " · " + lbl[r] : ""), v.voiceURI)); });
  sel.value = itVoices().some(v => v.voiceURI === want) ? want : "";
}
function voiceTest() {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance("Ciao, sono la voce che leggerà i tuoi documenti nel Cantiere.");
  u.lang = "it-IT"; const v = chosenVoice(); if (v) u.voice = v;
  speechSynthesis.speak(u);
}
if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", renderVoices);   // su iPhone l'elenco arriva dopo
function speakPaint() { $("#fvSpeak").textContent = !SPK.on ? "▶ Ascolta" : SPK.paused ? "▶ Riprendi" : "⏸ Pausa"; }
function speakNext() {
  if (!SPK.on || SPK.i >= SPK.parts.length) { SPK.on = false; speakPaint(); return; }
  const u = new SpeechSynthesisUtterance(SPK.parts[SPK.i]);
  u.lang = "it-IT"; const v = chosenVoice(); if (v) u.voice = v;   // nessuna scelta = voce delle impostazioni di Accessibilità
  u.onend = () => { if (SPK.on && !SPK.paused) { SPK.i++; speakNext(); } };
  u.onerror = () => { SPK.on = false; speakPaint(); };
  speechSynthesis.speak(u);
}
function speakToggle() {
  if (!SPK.on) { speechSynthesis.cancel(); SPK.parts = speakParts(FV.speakText || ""); SPK.i = 0; SPK.on = true; SPK.paused = false; speakNext(); }
  else if (SPK.paused) { SPK.paused = false; speakNext(); }
  else { SPK.paused = true; speechSynthesis.cancel(); }
  speakPaint();
}
function speakStop() { if ("speechSynthesis" in window) speechSynthesis.cancel(); SPK.on = false; SPK.paused = false; if ($("#fvSpeak")) speakPaint(); }
function initFiles() {
  $("#fvSpeak").onclick = speakToggle;
  $("#voiceSel").onchange = () => { const v = $("#voiceSel").value; if (v) localStorage.setItem("cantiere-voice", v); else localStorage.removeItem("cantiere-voice"); voiceTest(); };
  $("#voiceTest").onclick = voiceTest;
  $("#filesDlg").addEventListener("close", speakStop);
  $("#filesBtn").onclick = () => { FV.docs = false; fvOpen(); };
  $("#docsBtn").onclick = docsOpen;
  $("#fvBack").onclick = () => { speakStop(); FV.docs ? docsList() : fvList(FV.path); };
  $("#fvReload").onclick = () => FV.file ? fvShow(FV.file) : FV.docs ? docsList() : fvList(FV.path);
}
/* ---------- Link: raccolta di quelli comparsi nelle chat ---------- */
const LK = { scope: "here", req: 0 };
function linkRow(l, dead) {
  if (!/^https?:\/\//.test(l.url)) return "";
  const row = el("div", "lk" + (dead ? " off" : "")), a = el("a", "lkmain"), nm = el("b"), where = el("small"), addr = el("small", "lkurl");
  a.href = l.url; a.target = "_blank"; a.rel = "noopener";
  nm.textContent = l.title; where.textContent = [l.app, `da «${l.where}»`, ago(l.created)].filter(Boolean).join(" · ");
  addr.textContent = l.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  a.append(nm, where, addr); row.append(a);
  const act = el("div", "lkact");
  if (l.lan && !dead) { const h = el("a", "", "In casa"); h.href = l.lan; h.target = "_blank"; h.rel = "noopener"; h.title = "Indirizzo diretto, senza Tailscale: solo dalla rete di casa"; act.append(h); }
  const c = el("button", "", "Copia"); c.type = "button"; c.setAttribute("aria-label", "Copia il link di " + l.title);
  c.onclick = () => copyText(l.url, () => { c.textContent = "Copiato"; setTimeout(() => c.textContent = "Copia", 1500); }, $("#linksDlg"));
  const g = el("button", "", "Chat"); g.type = "button"; g.setAttribute("aria-label", "Apri la chat " + l.where);
  g.onclick = () => { $("#linksDlg").close(); closeSide(); go(l.go); };
  act.append(c, g); row.append(act);
  return row;
}
async function linksLoad() {
  const here = S.team ? "?team=" + S.team.id : S.cur ? "?conv=" + S.cur.id : "", box = $("#lkList"), req = ++LK.req;
  if (!here) LK.scope = "all";
  $("#lkScope").hidden = !here;
  document.querySelectorAll("#lkScope button").forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.s === LK.scope)); if (b.dataset.s === "here") b.textContent = S.team ? "Questo team" : "Questa chat"; });
  if (!box.children.length) box.append(el("p", "muted small", "Cerco i link…"));
  let links;
  try { links = (await api("/api/links" + (LK.scope === "here" ? here : ""))).links; }
  catch (e) { if (req === LK.req) { box.innerHTML = ""; box.append(el("p", "muted small", "Non riesco a caricare i link. Riprova con «Ricarica».")); } return; }
  if (req !== LK.req) return;   // nel frattempo si è cambiato filtro
  box.innerHTML = "";
  const group = (title, list) => { if (list.length) box.append(el("h3", "", title), ...list.map(l => linkRow(l))); };
  group("App e anteprime sul NAS", links.filter(l => l.nas && l.alive));
  group("Pagine web", links.filter(l => !l.nas));
  const dead = links.filter(l => l.nas && !l.alive);
  if (dead.length) { const d = el("details", "", `<summary>Non rispondono adesso (${dead.length})</summary>`); d.append(...dead.map(l => linkRow(l, true))); box.append(d); }
  if (!links.length) box.append(el("p", "muted small", LK.scope === "here" ? "Qui non ci sono ancora link. Guarda in «Tutte»." : "Nessun link nelle chat."));
}
function linksOpen() { LK.scope = S.team || S.cur ? "here" : "all"; $("#lkList").innerHTML = ""; linksLoad(); $("#linksDlg").showModal(); }
function initLinks() {
  $("#linksBtn").onclick = linksOpen; $("#lkReload").onclick = linksLoad;
  document.querySelectorAll("#lkScope button").forEach(b => b.onclick = () => { LK.scope = b.dataset.s; $("#lkList").innerHTML = ""; linksLoad(); });
}
/* copia negli appunti; in http (rete di casa) serve il vecchio metodo, dentro la finestra aperta se c'è */
function copyText(txt, done, host) {
  if (navigator.clipboard && isSecureContext) return navigator.clipboard.writeText(txt).then(done, () => toast("Copia non riuscita"));
  const t = el("textarea"); t.value = txt; (host || document.body).append(t); t.select(); const ok = document.execCommand("copy"); t.remove();
  if (ok) done(); else toast("Copia non riuscita");
}

function openNew() { if (S.tab === "team") return openNewTeam(); closeSide(); $("#newDir").value = ""; browse(S.browse || ""); $("#newDlg").showModal(); }
async function mkdir() {
  const name = $("#newDir").value.trim(); if (!name) return;
  try { const d = await api("/api/folders", { method: "POST", body: { path: S.browse, name } }); $("#newDir").value = ""; browse(d.path); }
  catch (e) { toast(e.message); }
}
async function createConv(e) {
  if (e.submitter && e.submitter.value !== "ok") return;
  e.preventDefault();
  const mode = new FormData($("#newForm")).get("mode");
  try {
    const d = await api("/api/convs", { method: "POST", body: { folder: S.browse, mode, model: localStorage.getItem("cantiere-model") || "", effort: localStorage.getItem("cantiere-effort") || "" } });
    $("#newDlg").close(); await loadConvs(); go(d.conv.id); setTimeout(() => $("#input").focus(), 50);
  } catch (err) { toast(err.message); }
}


/* ---------- team: più sessioni di Claude che si scrivono ---------- */
const MODE_LBL = { plan: "Solo piano", acceptEdits: "Modifica file", bypassPermissions: "Autonomo" };
const MODEL_LBL = { "": "Modello predefinito", fable: "Fable", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };
const opts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join("");
function composerFor(kind) {
  const team = kind === "team";
  $("#toSel").hidden = !team;
  ["#modeSel", "#modelSel", "#effortSel"].forEach(s => $(s).hidden = team);
  $("#input").placeholder = team ? "Scrivi al team…" : "";
}
async function loadTeams() { S.teams = (await api("/api/teams")).teams; if (S.tab === "team") renderTeamList(); renderTabs(); }
/* le liste si aggiornano da sole: ogni 5 s se qualcuno lavora, se no ogni 20 s (solo con l'app in primo piano) */
function listLoop() {
  const busy = S.convs.some(c => c.running) || S.teams.some(t => t.running);
  setTimeout(async () => {
    if (document.visibilityState === "visible" && !$("#app").hidden && !NET.down) { try { await loadConvs(); } catch {} }
    listLoop();
  }, busy ? 5000 : 20000);
}
function renderTeamList() {
  const nav = $("#convList"); nav.innerHTML = "";
  if (!S.teams.length) { const p = el("p", "muted small", "Nessun team. Un team è un gruppo di sessioni di Claude che si passano il lavoro."); p.style.padding = "4px 10px"; nav.append(p); }
  for (const t of S.teams) {
    const b = el("button", "conv");
    b.setAttribute("aria-current", S.team && S.team.id === t.id ? "true" : "false");
    b.innerHTML = `<div class="t">${t.running ? '<span class="dot" title="Al lavoro"></span>' : ""}<span>${esc(t.title)}</span></div><div class="s">${esc(t.members.map(m => m.role).join(", "))} · ${ago(t.updated)}</div>`;
    b.onclick = () => { go("t-" + t.id); closeSide(); };
    nav.append(b);
  }
}
function stopPoll() { clearTimeout(S.poll); S.poll = 0; }
async function loadTeam(id, quiet) {
  stopPoll();
  const same = S.team && S.team.id === id;
  if (!same) S.teamLimit = 80;
  let d; try { d = await api(`/api/teams/${id}?limit=${S.teamLimit}&sig=${same && S.team.sig ? encodeURIComponent(S.team.sig) : ""}`); } catch (e) { toast(e.message); go(""); return; }
  if (location.hash.slice(1) !== "t-" + id) return;
  const t = d.team, first = !same, stick = first || nearBottom();
  if (t.same) { t.timeline = S.team.timeline; t.more = S.team.more; }   // niente di nuovo: tengo la cronologia che ho
  const strip = x => JSON.stringify(Object.assign({}, x, { timeline: null, same: null }));
  const changed = first || !t.same || strip(t) !== strip(S.team);
  S.team = t; S.cur = null;
  $("#convTitle").textContent = t.title; $("#convFolder").textContent = `${t.collab ? "team collaborativo" : "team"} · ~/${t.folder} · ${t.members.length} membri`;
  $("#moreBtn").hidden = false; $("#filesBtn").hidden = false; $("#docsBtn").hidden = false; $("#composer").hidden = false; composerFor("team");
  const sel = $("#toSel"), keep = sel.value;
  sel.innerHTML = t.members.map(m => `<option value="${esc(m.role)}">a: ${esc(m.role)}</option>`).join("");
  if (t.members.some(m => m.role === keep)) sel.value = keep;
  if (changed || S.teamView === "office") { renderTeam(); if (stick && S.teamView !== "office" && !S.keepTop) toBottom(); }   // l'ufficio si aggiorna sempre (tempi)
  if (S.tab === "team") renderTeamList();   // se stai guardando le Chat, il team aggiornato non deve rubarti la lista
  S.poll = setTimeout(() => loadTeam(id, true), t.running ? 2500 : 15000);
}
function teamColors(t) { const c = {}; t.members.forEach((m, i) => c[m.role] = "c" + (i % 6)); return c; }
function chipsEl(t, color, lastWork) {
  const box = $("#msgs"), oldChips = box.querySelector(".members"), keepX = oldChips && oldChips.dataset.team === t.id ? oldChips.scrollLeft : 0;
  const chips = el("div", "members");
  const sw = el("div", "vsw");
  for (const [v, lbl] of [["log", "Cronologia"], ["office", "Ufficio"]]) {
    const b = el("button", "", lbl); b.type = "button"; b.setAttribute("aria-pressed", S.teamView === v ? "true" : "false");
    b.onclick = () => { if (S.teamView === v) return; S.teamView = v; localStorage.setItem("cantiere-teamview", v); $("#msgs").innerHTML = ""; renderTeam(); if (v === "log") toBottom(); };
    sw.append(b);
  }
  chips.append(sw);
  t.members.forEach(m => {
    const c = el("button", "chip " + color[m.role]); c.type = "button";
    c.innerHTML = `${m.running ? '<span class="spin"></span>' : ""}<b>${esc(m.role)}</b>${!m.running && lastWork[m.role] && lastWork[m.role].denied ? '<span class="warn" title="Bloccato da un permesso">!</span>' : ""}<span class="q">${esc(MODE_LBL[m.mode] || "")}${m.model ? " · " + esc(MODEL_LBL[m.model]) : ""}${m.queued ? ` · ${m.queued} in coda` : ""}</span>`;
    c.title = "Impostazioni di " + m.role; c.onclick = () => openConvDlg(m);
    chips.append(c);
  });
  chips.dataset.team = t.id;
  requestAnimationFrame(() => chips.scrollLeft = keepX);   // il ridisegno automatico non deve riportare la riga all'inizio
  return chips;
}
function renderTeam() {
  const t = S.team, box = $("#msgs");
  const color = teamColors(t);
  const lastWork = {}; t.timeline.forEach(it => { if (it.kind === "work") lastWork[it.role] = it; });
  if (S.teamView === "office") return renderOffice(t, color, lastWork);
  const chips = chipsEl(t, color, lastWork);
  box.innerHTML = "";
  box.append(chips);
  if (t.more) {
    const b = el("button", "btn ghost older", "Mostra messaggi precedenti"); b.type = "button";
    b.onclick = () => loadOlder(() => { S.teamLimit += 80; S.team.sig = null; return loadTeam(t.id, true); });
    box.append(b);
  }
  if (!t.timeline.length) box.append(el("div", "empty", `<p>Scrivi al team: il messaggio va a <b>${esc(t.members[0].role)}</b> (o a chi scegli in basso). I membri si passano il lavoro da soli e tu vedi qui tutto lo scambio. Tocca un membro per aprire la sua chat completa.</p>`));
  const conv = {}; t.members.forEach(m => conv[m.role] = m.id);
  let idx = 0;
  for (const it of t.timeline) {
    const key = `${it.conv}-${it.kind}-${it.created}-${idx++}`;
    if (it.kind === "msg") {
      const me = it.from === "tu", n = el("div", "tl-msg " + (me ? "me" : color[it.from] || "c0"));
      n.innerHTML = `<div class="hd">${me ? "Tu" : `<span class="role ${color[it.from]}">${esc(it.from)}</span>`} → <span class="role ${color[it.role]}">${esc(it.role)}</span></div>`;
      n.append(document.createTextNode(it.text));
      if (it.files && it.files.length) { const fs = el("div", "files"); it.files.forEach(f => fs.append(el("span", "filechip", esc(f.replace(/^allegati\/\d{8}-\d{6}-/, ""))))); n.append(fs); }
      box.append(animNew(n, "t" + t.id, key));
    } else {
      const n = el("div", "tl-work " + color[it.role]);
      n.innerHTML = `<div class="hd"><span class="role">${esc(it.role)}</span></div>` + (it.text ? `<div class="md">${md(it.text)}</div>` : "");
      if (it.error) n.append(el("div", "note bad", esc(it.error)));
      if (it.stopped) n.append(el("div", "note warn", "Fermato."));
      if (it.denied && it.denied.length) {
        const w = el("div", "note warn", `Bloccato: voleva usare <b>${esc(it.denied.map(x => TOOL_NAMES[x] || x).join(", "))}</b> ma il modo o le cartelle di «${esc(it.role)}» non lo permettono.<br>`);
        const b = el("button", "btn", `Permessi di ${esc(it.role)}`); b.type = "button";
        b.onclick = () => { const m = t.members.find(x => x.role === it.role); if (m) openConvDlg(m, it.denied); };
        w.append(b); n.append(w);
      }
      const bits = [];
      if (it.tools) bits.push(`${it.tools} strumenti`);
      if (it.seconds != null) bits.push(it.seconds >= 60 ? `${Math.floor(it.seconds / 60)} min` : `${it.seconds} s`);
      const ft = el("div", "ft", esc(bits.join(" · ")) + (bits.length ? " · " : "") + "<a>dettagli</a>");
      ft.querySelector("a").onclick = () => go(conv[it.role]);
      n.append(ft); box.append(animNew(n, "t" + t.id, key));
    }
  }
  for (const m of t.members.filter(m => m.running || m.queued))
    box.append(el("div", "thinking " + color[m.role], m.running ? `<span class="dots"><i></i><i></i><i></i></span><span><span class="role">${esc(m.role)}</span> sta lavorando…</span>`
      : `<span><span class="role">${esc(m.role)}</span>: messaggio in coda (aspetta un posto libero)</span>`));
  SEEN.fresh = false;
}

/* ---------- vista Ufficio: il Palazzo, una stanza per ogni attività (pixel art) ---------- */
/* Tutto dentro una funzione: app.js non ha moduli e i nomi globali si pestano (vedi v3.13). Fuori esce solo renderOffice. */
const renderOffice = (() => {
  const W = 176, H = 146, FLOOR = [46, 94, 142], ROOM_X = [3, 94], ROOM_W = 79, STAIR = 88;
  const ROOMS = ["Studio", "Posta", "Archivio", "Officina", "Laboratorio", "Salotto"], ROOM_ICON = ["think", "message", "read", "edit", "test", "idle"];
  // attività (da run_activity del server) → [testo, stanza, icona]
  const ACT = {
    think: ["Ragiona", 0], write: ["Sta scrivendo", 0], plan: ["Organizza il lavoro", 0, "write"], message: ["Scrive a", 1], queued: ["In coda:", 1],
    read: ["Legge", 2], web: ["Cerca sul web:", 2], edit: ["Modifica", 3], save: ["Salva:", 3],
    test: ["Prova:", 4], command: ["Esegue:", 4], blocked: ["Bloccato da un permesso", 4], idle: ["In pausa", 5],
  };
  const EFFORT = { low: "basso", medium: "medio", high: "alto", xhigh: "molto alto", max: "massimo" };
  const RGB = { light: ["#1f5f8b", "#9a4f1a", "#2f7a3d", "#7a3d8f", "#a3361f", "#5d6b12"], dark: ["#7db9e8", "#eea36b", "#7fd08f", "#cf9be0", "#ec8a72", "#c8d46a"] };
  const WALL = { light: ["#eadfc8", "#d5e2ea", "#e6d2bb", "#dcdcc9", "#cfe3da", "#eed8d0"], dark: ["#4a4338", "#35434d", "#4a3b30", "#42443a", "#33483f", "#4b3a3a"] };
  const HAIR = ["#4a3426", "#b5651d", "#1f1b1a", "#c9a24b", "#6b2d1f", "#8a8f96"];
  const BACK = ["..hhhhh..", ".hhhhhhh.", ".hhhhhhh.", ".hhhhhhh.", "..shhhs..", "...sss...", ".bbbbbbb.", "bbbbbbbbb", "bbbbbbbbb", "sbbbbbbbs", ".bbbbbbb.", "..ppppp.."];
  const FRONT = ["..hhhhh..", ".hhhhhhh.", ".hsssssh.", ".ssesess.", "..sssss..", "...sss...", ".bbbbbbb.", "bbbbbbbbb", "bbbbbbbbb", "sbbbbbbbs", ".bbbbbbb.", "..ppppp.."];
  const LEGS = [["..pp.pp..", "..pp.pp..", "..kk.kk.."], ["..pp.pp..", ".pp...pp.", ".kk...kk."], ["..pp.pp..", "...p.p...", "..kk.kk.."]];
  const ICON = {
    think: [".#####.", "#######", "#.#.#.#", "#######", ".#####.", ".##....", "#......"],
    write: [".....##", "....###", "...###.", "..###..", ".###...", "###....", "##....."],
    read: ["##...##", "###.###", "###.###", "###.###", "###.###", "###.###", "..#.#.."],
    edit: [".####..", "######.", ".####..", "...#...", "...#...", "...#...", "...#..."],
    test: ["..###..", "...#...", "..#.#..", "..#.#..", ".#...#.", ".#####.", "#######"],
    save: ["######.", "#.##.##", "#.##..#", "#.....#", "#.###.#", "#.###.#", "#######"],
    command: ["#......", ".#.....", "..#....", ".#.....", "#......", ".......", "...####"],
    web: ["..###..", ".#.#.#.", "#..#..#", "#######", "#..#..#", ".#.#.#.", "..###.."],
    message: [".......", "#######", "##...##", "#.#.#.#", "#..#..#", "#######", "......."],
    idle: ["####...", "..#....", ".#.....", "####...", "....###", ".....#.", "....###"],
    queued: ["#######", ".#...#.", "..###..", "...#...", "..#.#..", ".#####.", "#######"],
    blocked: ["..###..", "..###..", "..###..", "..###..", ".......", "..###..", "..###.."],
  };
  const FONT = { A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", F: "111100110100100", H: "101101111101101", I: "111010010010111",
    L: "100100100100111", N: "110101101101101", O: "010101101101010", P: "110101110100100", R: "110101110101101", S: "011100010001110", T: "111010010010010", U: "101101101101111", V: "101101101101010" };
  const Z = ["###", "..#", ".#.", "#..", "###"], BANG = ["#", "#", "#", ".", "#"];
  const O = { team: null, ms: [], sel: null, cv: null, house: null, f: 0, last: 0, raf: 0, seen: null, meeting: false };
  const isDark = () => document.documentElement.classList.contains("dark");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const rgbOf = m => (isDark() ? RGB.dark : RGB.light)[m.i % 6];
  const clock = s => s >= 60 ? Math.floor(s / 60) + " min" : s + " s";
  function h(tag, at, ...kids) {   // solo testo, mai HTML: qui passano messaggi e nomi di file
    const e = document.createElement(tag);
    for (const k in at || {}) { const v = at[k]; if (v == null || v === false) continue; if (k === "onclick") e.onclick = v; else e.setAttribute(k, v); }
    kids.flat().forEach(k => { if (k != null && k !== false) e.append(k); });
    return e;
  }
  const px = (c, x, y, w, hh, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh)); };
  const bits = (c, rows, x, y, pal) => rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const col = typeof pal === "string" ? (r[i] === "#" ? pal : null) : pal[r[i]]; if (col) px(c, x + i, y + j, 1, 1, col); } });
  const word = (c, t, x, y, col) => [...t.toUpperCase()].forEach((ch, n) => { const g = FONT[ch]; if (g) for (let i = 0; i < 15; i++) if (g[i] === "1") px(c, x + n * 4 + i % 3, y + Math.floor(i / 3), 1, 1, col); });
  const looks = m => ({ h: HAIR[m.i % 6], s: isDark() ? "#d9a982" : "#f1c7a5", b: rgbOf(m), e: "#2b2f36", p: "#3b4250", k: "#20242b" });
  function icon(kind) {
    const cv = h("canvas", { class: "pxi", width: 7, height: 7, "aria-hidden": "true" });
    bits(cv.getContext("2d"), ICON[kind] || ICON.command, 0, 0, getComputedStyle(document.documentElement).getPropertyValue(kind === "blocked" ? "--bad" : "--fg").trim() || "#888");
    return cv;
  }
  function face(m) {
    const cv = h("canvas", { class: "pxface", width: 11, height: 11, "aria-hidden": "true" }), pal = looks(m);
    if (m.kind === "idle") pal.e = pal.s;   // occhi chiusi
    bits(cv.getContext("2d"), FRONT.slice(0, 9), 1, 2, pal); return cv;
  }

  /* ----- stanze ----- */
  function drawRoom(c, r, on, f) {
    const x = ROOM_X[r % 2], b = FLOOR[r >> 1], t = b - 42, dk = isDark(), wood = dk ? "#7a5436" : "#b98552", wd = dk ? "#5f412a" : "#94663c", sky = dk ? "#1e3553" : "#a8daf2";
    const F = (X, Y, w, hh, col) => px(c, x + X, b - Y, w, hh, col);
    px(c, x, t, ROOM_W, 42, WALL[dk ? "dark" : "light"][r]); px(c, x, b - 3, ROOM_W, 3, wd); px(c, x, b - 4, ROOM_W, 1, wood);
    if (r === 0) {   // studio: lavagna, finestra, scrivania con la lampada
      F(5, 30, 26, 16, wd); F(6, 29, 24, 14, "#2f5a4a"); for (let i = 0; i < 4; i++) F(8, 27 - i * 3, on ? 4 + (f + i * 5) % 16 : 8 + i * 3 % 9, 1, "#dfeee6");
      F(56, 31, 18, 15, "#8a8f96"); F(57, 30, 16, 13, sky); F(64, 30, 1, 13, "#8a8f96"); F(52, 13, 24, 2, wood); F(54, 11, 2, 8, wd); F(72, 11, 2, 8, wd); F(66, 19, 5, 6, "#e2b04a");
    } else if (r === 1) {   // posta: casellario e radio
      F(5, 31, 27, 19, wd); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { F(6 + i * 6.5, 30 - j * 6, 5, 5, wood); if ((i + j) % 2) F(7 + i * 6.5, 27 - j * 6, 3, 2, "#fff"); }
      F(54, 17, 22, 13, "#3a3f47"); F(56, 15, 8, 5, on ? "#7fd08f" : "#2a4a35"); F(67, 15, 2, 2, on && f % 4 < 2 ? "#e5484d" : "#6b2d2d"); F(65, 30, 1, 13, "#8a8f96"); F(63, 31, 5, 1, "#8a8f96");
      if (on) for (let i = 0; i <= (f >> 1) % 3; i++) { F(60 - i * 3, 32 + i, 1, 3 + i * 2, "#c98a1a"); F(70 + i * 3, 32 + i, 1, 3 + i * 2, "#c98a1a"); }
    } else if (r === 2) {   // archivio: due librerie
      [[4, 24], [56, 20]].forEach(([X, w]) => { F(X, 32, w, 28, wd); for (let j = 0; j < 3; j++) { F(X + 1, 31 - j * 9, w - 2, 8, dk ? "#33241a" : "#6d4a2c");
        for (let i = 0; i < (w - 3) / 2; i++) { const hh = 5 + (i * 7 + j * 3) % 3; F(X + 2 + i * 2, 23 - j * 9 + hh, 1 + i % 2, hh, ["#a3361f", "#1f5f8b", "#e2b04a", "#2f7a3d", "#d9d3c4"][(i * 3 + j) % 5]); } } });
    } else if (r === 3) {   // officina: attrezzi, banco, schermo con il codice
      F(5, 32, 24, 12, wd); [[8, 2, 8], [13, 4, 3], [19, 2, 9], [24, 3, 5]].forEach(([X, w, l]) => F(X, 31, w, l, "#c9d2db")); F(3, 15, 28, 3, wood); F(5, 12, 3, 9, wd); F(26, 12, 3, 9, wd);
      F(50, 32, 27, 19, "#2a2f37"); F(51, 31, 25, 17, "#101820"); for (let i = 0; i < 6; i++) F(53 + i % 3 * 2, 29 - i * 2.6, on ? 4 + (f + i * 4) % 13 : 5, 1, i % 2 ? "#8fd19a" : "#e6edf3"); F(62, 13, 3, 10, "#2a2f37");
      if (on && f % 3) { F(28 + f % 4, 18 + f % 5, 1, 1, "#ffd35c"); F(31 - f % 3, 20 + f % 3, 1, 1, "#ff9d3c"); }
    } else if (r === 4) {   // laboratorio: server e tavolo delle prove
      [4, 17].forEach((X, k) => { F(X, 33, 12, 30, "#2a2f37"); for (let j = 0; j < 6; j++) { F(X + 1, 31 - j * 4.5, 10, 3, "#3a424d"); F(X + 2, 30 - j * 4.5, 1, 1, !on || (f + j + k) % 3 ? "#7fd08f" : "#e2b04a"); F(X + 4, 30 - j * 4.5, 1, 1, on && (f + j) % 4 < 2 ? "#7db9e8" : "#2a4358"); } });
      F(50, 14, 27, 2, "#c9d2db"); F(52, 12, 2, 9, "#8a8f96"); F(73, 12, 2, 9, "#8a8f96"); F(56, 24, 3, 4, "#eef4f8"); F(54, 20, 7, 6, "#7fd08f"); F(67, 21, 4, 7, "#cf9be0");
      if (on) { F(56, 26 + f % 6, 1, 1, "#7fd08f"); F(58, 28 + (f + 3) % 6, 1, 1, "#7fd08f"); }
    } else {   // salotto: quadro, divano, caffè, pianta
      F(26, 17, 34, 13, dk ? "#6b3a3a" : "#c0574b"); F(23, 12, 4, 9, dk ? "#5a3030" : "#a3453b"); F(59, 12, 4, 9, dk ? "#5a3030" : "#a3453b"); F(28, 32, 22, 11, wd); F(29, 31, 20, 9, sky); F(33, 27, 10, 4, "#4f9a4a");
      F(5, 14, 13, 11, wood); F(7, 24, 8, 10, "#2a2f37"); F(9, 20, 2, 1, "#e5484d"); F(68, 10, 7, 7, "#b8683b"); [[66, 16], [69, 20], [72, 17], [70, 14]].forEach(([X, Y], i) => F(X, Y, 3, 5, i % 2 ? "#4f9a4a" : "#3d7d3a"));
    }
    if (!on) px(c, x, t, ROOM_W, 42, dk ? "rgba(8,12,18,.62)" : "rgba(40,52,68,.42)");   // luce spenta
    px(c, x + 1, t + 1, ROOMS[r].length * 4 + 3, 8, on ? "#fbfcfe" : "#2a3440"); word(c, ROOMS[r], x + 3, t + 3, on ? "#16212b" : "#c9d6e2");
  }

  /* ----- personaggi ----- */
  // chi ha appena mandato un messaggio passa dalla Posta anche se il controllo ogni 2,5 s non l'ha visto scrivere;
  // con la fase di brainstorming o piano chi è in pausa va alla lavagna dello Studio
  const roomOf = m => O.f < m.post ? 1 : O.meeting && m.kind === "idle" ? 0 : ACT[m.kind][1];
  function spot(m) {
    const r = roomOf(m), n = O.ms.filter(x => roomOf(x) === r).indexOf(m);
    return [ROOM_X[r % 2] + [38, 20, 56, 70, 9, 47][n], FLOOR[r >> 1]];
  }
  const toward = (v, t, s) => Math.abs(t - v) <= s ? t : v + Math.sign(t - v) * s;
  function move(m) {
    const [tx, ty] = spot(m);
    if (still.matches || m.x == null) { m.x = tx; m.y = ty; m.moving = false; return; }
    m.moving = m.x !== tx || m.y !== ty;
    if (m.y !== ty) { if (m.x !== STAIR) m.x = toward(m.x, STAIR, 5); else m.y = toward(m.y, ty, 5); }   // prima alla scala, poi al piano
    else m.x = toward(m.x, tx, 5);
  }
  function drawPerson(c, m, f) {
    const x = Math.round(m.x) - 4, y = Math.round(m.y) - 18, rgb = rgbOf(m), pal = looks(m), idle = !m.moving && m.kind === "idle", climb = m.moving && m.x === STAIR;
    const back = climb || (!m.moving && !["idle", "queued", "message", "blocked"].includes(m.kind) && f >= m.post);
    bits(c, back ? BACK : FRONT, x, y + (m.moving && f % 2 ? -1 : 0), pal);
    bits(c, LEGS[m.moving ? 1 + f % 2 : 0], x, y + 12, pal);
    if (back && !climb) { const a = f % 2; px(c, x - 1, y + 7 + a, 1, 2, rgb); px(c, x + 9, y + 8 - a, 1, 2, rgb); }   // gomiti: lavora
    if (idle && !O.meeting) bits(c, Z, x + 9 + (f % 12 >> 2), y - 1 - (f % 12 >> 2), isDark() ? "#e4ebf1" : "#2a3440");
    if (m.kind === "blocked" && f % 4 < 3) { px(c, x + 9, y - 3, 5, 9, "#fff"); bits(c, BANG, x + 11, y - 1, "#c22a30"); }
    if (f < m.mail) { const k = Math.min(0, 12 - (m.mail - f)); px(c, x + 10, y - 1 + k, 7, 5, "#fff"); px(c, x + 10, y - 1 + k, 7, 1, "#9aa5b1"); px(c, x + 12, y + 1 + k, 3, 1, "#9aa5b1"); }   // busta che arriva da te
    if (m.id === O.sel && O.ms.length > 1) { const q = (f >> 2) % 2; [7, 5, 3, 1].forEach((w, i) => px(c, x + 1 + i, y - 5 - q + i, w, 1, rgb)); }
  }
  function placeTags() {
    const rooms = {}; O.ms.forEach(m => { if (!m.moving) (rooms[roomOf(m)] = rooms[roomOf(m)] || []).push(m); });
    O.ms.forEach(m => {
      if (!m.tag) return;
      const mates = (rooms[roomOf(m)] || []).slice().sort((a, b) => a.x - b.x), lvl = m.moving ? 0 : mates.indexOf(m) % 3;   // nomi vicini su altezze diverse
      const l = Math.min(90, Math.max(10, (m.x + .5) / W * 100)).toFixed(1) + "%", t = ((m.y - 24 - lvl * 8) / H * 100).toFixed(1) + "%";
      if (m.tag.style.left !== l) m.tag.style.left = l;
      if (m.tag.style.top !== t) m.tag.style.top = t;
    });
  }
  function draw() {
    const c = O.cv && O.cv.getContext("2d"); if (!c) return;
    const f = still.matches ? O.f = O.f + 1 : O.f, g = still.matches ? 4 : f, dk = isDark();
    O.ms.forEach(move);
    px(c, 0, 0, W, H, dk ? "#1b2430" : "#5b4a3c");
    const on = new Set(O.ms.filter(m => !m.moving).map(roomOf));
    for (let r = 0; r < 6; r++) drawRoom(c, r, on.has(r), g);
    px(c, 82, 4, 12, 138, dk ? "#26313e" : "#7d6857"); for (let y = 8; y < 142; y += 4) px(c, 84, y, 8, 1, "#c9a878"); px(c, 84, 4, 1, 138, "#c9a878"); px(c, 91, 4, 1, 138, "#c9a878");
    O.ms.forEach(m => drawPerson(c, m, g));
    placeTags();
  }
  function loop(ts) {
    if (!O.cv || !document.body.contains(O.cv) || S.teamView !== "office" || !S.team) { O.raf = 0; return; }
    O.raf = requestAnimationFrame(loop);
    if (still.matches || document.visibilityState !== "visible" || ts - O.last < 105) return;   // ~9 fotogrammi al secondo
    O.last = ts; O.f++; draw();
  }

  /* ----- stato dei membri ----- */
  function stateOf(m, last) {
    if (m.running) { const a = m.activity || {}; return [ACT[a.kind] ? a.kind : "think", a.kind === "message" ? `«${a.to}»` : a.text || ""]; }
    if (m.queued) return ["queued", m.queued > 1 ? `${m.queued} messaggi da leggere` : "un messaggio da leggere"];
    if (last && last.denied && last.denied.length) return ["blocked", ""];
    return ["idle", ""];
  }
  const oneLine = s => String(s || "").replace(/```[\s\S]*?(```|$)/g, " ").replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1").replace(/^\s*(#+|>|[-*])\s+/gm, "").replace(/[*`]+/g, "").replace(/\s+/g, " ").trim().replace(/^(.{200}\S*).+$/, "$1…");
  const phraseOf = m => m.kind === "queued" ? "Aspetta che si liberi un posto, poi legge." : m.run ? m.act.phrase : m.last && (m.last.error || oneLine(m.last.text));
  function events(t) {   // messaggi nuovi nella cronologia: chi scrive passa dalla Posta, i tuoi arrivano in busta
    const keys = t.timeline.filter(it => it.kind === "msg").map(it => [`${it.conv}-${it.created}-${it.from}-${(it.text || "").length}`, it]);
    if (!O.seen) { O.seen = new Set(keys.map(k => k[0])); return; }
    for (const [k, it] of keys) {
      if (O.seen.has(k)) continue;
      O.seen.add(k);
      const m = O.ms.find(x => it.from === "tu" ? x.id === it.conv : x.role === it.from);
      if (m) { if (it.from === "tu") m.mail = O.f + 45; else m.post = O.f + 90; }   // 90: anche il tempo di fare le scale
    }
  }
  const settings = m => { const c = S.team.members.find(z => z.id === m.id); if (c) openConvDlg(c, m.kind === "blocked" ? m.last.denied : null); };
  function select(id) { O.sel = id; cards(); if (still.matches) draw(); }

  /* ----- schede sotto il palazzo ----- */
  function card(m) {
    const open = m.id === O.sel, l = m.last, phrase = phraseOf(m);
    const info = [MODEL_LBL[m.model || ""], EFFORT[m.effort]].filter(Boolean).join(" · ");
    const visits = ROOMS.map((_, r) => Object.entries(m.act.steps || {}).reduce((s, [k, n]) => s + (ACT[k] && ACT[k][1] === r ? n : 0), 0));
    return h("div", { class: "mcard " + m.cls, "data-id": m.id },
      h("button", { type: "button", class: "mhead", "aria-expanded": String(open), onclick: () => select(m.id) }, face(m), h("span", { class: "mbody" },
        h("span", { class: "ml1" }, h("b", { class: "role" }, m.role), h("span", { class: "msub" }, info), h("span", { class: "tm", "data-since": m.run && m.act.since ? m.act.since : null }, m.run && m.act.since ? clock(Math.max(0, Math.round(Date.now() / 1000 - m.act.since))) : "")),
        h("span", { class: "mact" }, icon(ACT[m.kind][2] || m.kind), h("span", {}, `${ACT[m.kind][0]} ${m.target}`)),
        m.kind === "idle" && l && h("span", { class: "msub" }, [`Ultimo turno ${ago(l.created)}`, l.tools ? (l.tools === 1 ? "1 passo" : `${l.tools} passi`) : "", l.seconds != null ? `in ${clock(l.seconds)}` : ""].filter(Boolean).join(" · ")))),
      m.kind === "blocked" && h("button", { type: "button", class: "mfix", onclick: () => settings(m) }, "Sistema il permesso"),
      open && [
        phrase && h("div", { class: "mphrase" }, `«${phrase}»`),
        m.mission && h("div", { class: "mmission" }, h("b", {}, "Incarico "), h("span", { class: "msub" }, `da ${m.mission.from === "tu" ? "te" : m.mission.from} · `), m.mission.text),
        visits.some(Boolean) && h("div", { class: "visits" }, ROOMS.map((r, i) => visits[i] > 0 && h("span", {}, icon(ROOM_ICON[i]), r, h("b", {}, String(visits[i])))), m.act.errors > 0 && h("span", { class: "merr" }, m.act.errors === 1 ? "1 fallito" : `${m.act.errors} falliti`)),
        h("div", { class: "mlinks" }, h("button", { type: "button", onclick: () => go(m.id) }, "Apri la chat"), h("button", { type: "button", onclick: () => settings(m) }, "Impostazioni"))]);
  }
  function cards() {
    const box = $("#msgs").querySelector(".staff"); if (!box) return;
    const had = box.contains(document.activeElement) && document.activeElement.closest("[data-id]");   // il ridisegno non deve far perdere il fuoco
    const at = had && [...had.querySelectorAll("button")].indexOf(document.activeElement);
    box.replaceChildren(...O.ms.map(card));
    if (had) { const c = [...box.children].find(x => x.dataset.id === had.dataset.id), b = c && c.querySelectorAll("button")[at]; if (b) b.focus({ preventScroll: true }); }
  }
  setInterval(() => { if (S.teamView === "office" && S.team) document.querySelectorAll("#msgs [data-since]").forEach(e => e.textContent = clock(Math.max(0, Math.round(Date.now() / 1000 - e.dataset.since)))); }, 1000);

  return function (t, color, lastWork) {
    const box = $("#msgs"), chips = chipsEl(t, color, lastWork);
    let house = box.querySelector(".house");
    if (!house || O.team !== t.id) {
      if (O.team !== t.id) { O.sel = null; O.ms = []; }
      O.team = t.id; O.seen = null; O.ms.forEach(m => m.tag = null);
      O.cv = h("canvas", { width: W, height: H, role: "img", "aria-label": "Palazzo del team: ogni stanza è un'attività" });
      O.cv.onclick = e => {
        const r = O.cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
        let best = null, bd = 16; O.ms.forEach(m => { const d = Math.hypot(m.x - x, m.y - 10 - y); if (d < bd) { bd = d; best = m; } });
        if (best) select(best.id);
      };
      house = O.house = h("div", { class: "house" }, O.cv);
      box.innerHTML = ""; box.append(chips, h("div", { class: "office-head" }), house, h("div", { class: "staff" }));
    } else box.querySelector(".members").replaceWith(chips);
    O.meeting = !!(t.collab && t.phase && /brainstorm|riunion|piano/i.test(t.phase.text));
    O.ms = t.members.slice(0, 6).map((m, i) => {
      const old = O.ms.find(x => x.id === m.id) || { x: null, y: null, post: 0, mail: 0, tag: null }, [kind, target] = stateOf(m, lastWork[m.role]);
      return Object.assign(old, { id: m.id, i, role: m.role, cls: color[m.role], model: m.model, effort: m.effort, kind, target, run: m.running, act: m.activity || {}, last: lastWork[m.role], mission: m.mission });
    });
    events(t);
    if (!O.ms.some(m => m.id === O.sel)) O.sel = (O.ms.find(m => m.kind === "blocked") || O.ms.find(m => m.run) || O.ms[0] || {}).id;
    O.ms.forEach(m => { if (!m.tag || m.tag.parentNode !== house) { m.tag = h("div", { class: "tag" }); house.append(m.tag); } m.tag.className = "tag " + m.cls; m.tag.textContent = m.role; });
    [...house.querySelectorAll(".tag")].forEach(x => { if (!O.ms.some(m => m.tag === x)) x.remove(); });
    const n = O.ms.filter(m => m.run).length;
    box.querySelector(".office-head").replaceChildren(...[
      h("span", { class: "phase" }, (t.collab && t.phase ? t.phase.text + " · " : "") + (n ? `${n} al lavoro` : "Tutti in pausa")),
      t.energy != null && h("span", { class: "energy", title: "Quanto resta della finestra di 5 ore dell'abbonamento" }, "Energia ", h("span", { class: "cells" + (t.energy <= 20 ? " low" : ""), "aria-hidden": "true" }, Array.from({ length: 10 }, (_, i) => h("i", { class: i < Math.round(t.energy / 10) ? "on" : null }))), h("b", {}, t.energy + "%")),
      h("span", {}, "Scambi ", h("b", {}, `${t.hops}/${t.max_hops}`))].filter(Boolean));
    cards(); draw();
    if (!O.raf) O.raf = requestAnimationFrame(loop);
  };
})();

async function teamSend() {
  const text = $("#input").value.trim(); if (!text && !S.files.length) return;
  const files = S.files.map(f => ({ name: f.name, data: f.data }));
  $("#sendBtn").disabled = true;
  try {
    await api(`/api/teams/${S.team.id}/send`, { method: "POST", body: { to: $("#toSel").value, text, files } });
    $("#input").value = ""; autosize(); S.files = []; renderPending(); loadTeam(S.team.id);
  } catch (e) { toast(e.message); }
  finally { $("#sendBtn").disabled = false; }
}
function memberRow(m = {}) {
  const r = el("div", "mrow");
  r.innerHTML = `<input class="role-in" placeholder="nome (es. capo)" value="${esc(m.role || "")}" autocapitalize="off" autocorrect="off">
    <input class="dir-in" placeholder="sottocartella (facoltativa)" value="${esc(m.folder || "")}" autocapitalize="off" autocorrect="off">
    <button type="button" class="iconbtn x" aria-label="Togli">${ICON.err}</button>
    <select class="mode-in">${opts(MODE_LBL, m.mode || "acceptEdits")}</select><select class="model-in">${opts(MODEL_LBL, m.model || "")}</select>`;
  r.querySelector(".x").onclick = () => { if ($("#tMembers").children.length > 2) r.remove(); else toast("Servono almeno 2 membri"); };
  return r;
}
function openNewTeam() {
  closeSide(); $("#tTitle").value = ""; $("#tCollab").checked = false; browse(S.tbrowse || S.browse || "", true);
  const box = $("#tMembers"); box.innerHTML = "";
  box.append(memberRow({ role: "capo" }), memberRow({ role: "sviluppo" }));
  $("#teamNewDlg").showModal();
}
async function createTeam(e) {
  if (e.submitter && e.submitter.value !== "ok") return;
  e.preventDefault();
  const members = [...$("#tMembers").children].map(r => ({ role: r.querySelector(".role-in").value, folder: r.querySelector(".dir-in").value,
    mode: r.querySelector(".mode-in").value, model: r.querySelector(".model-in").value }));
  try {
    const d = await api("/api/teams", { method: "POST", body: { title: $("#tTitle").value, folder: S.tbrowse, collab: $("#tCollab").checked, members } });
    $("#teamNewDlg").close(); await loadTeams(); go("t-" + d.team.id); setTimeout(() => $("#input").focus(), 50);
  } catch (err) { toast(err.message); }
}
function newMemberRow() {
  const r = memberRow({ role: "" }); r.querySelector(".x").hidden = true;
  $("#tdNew").innerHTML = ""; $("#tdNew").append(r);
}
async function addMember() {
  const r = $("#tdNew .mrow"), t = S.team;
  const body = { role: r.querySelector(".role-in").value, folder: r.querySelector(".dir-in").value, mode: r.querySelector(".mode-in").value, model: r.querySelector(".model-in").value };
  if (!body.role.trim()) return toast("Scrivi il nome del nuovo membro (es. tester)");
  try {
    const d = await api(`/api/teams/${t.id}/members`, { method: "POST", body });
    toast("Membro aggiunto"); newMemberRow(); S.team = Object.assign(S.team, { members: d.team.members }); loadTeam(t.id); loadTeams();
  } catch (e) { toast(e.message); }
}
function openTeamOpts() {
  newMemberRow();
  const t = S.team; $("#tdTitle").value = t.title; $("#tdHops").value = t.max_hops; $("#tdCollab").checked = !!t.collab;
  $("#tdInfo").textContent = `Scambi automatici finora: ${t.hops} su ${t.max_hops}. Cartella: ~/${t.folder}`;
  $("#teamDlg").showModal();
}
async function patchTeam(body) {
  try { await api(`/api/teams/${S.team.id}`, { method: "PATCH", body }); toast("Salvato"); loadTeam(S.team.id); loadTeams(); } catch (e) { toast(e.message); }
}
function initTeam() {
  document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => setTab(b.dataset.tab));
  $("#teamForm").addEventListener("submit", createTeam);
  $("#tAdd").onclick = () => { if ($("#tMembers").children.length < 6) $("#tMembers").append(memberRow()); else toast("Massimo 6 membri"); };
  $("#backTeam").onclick = () => go("t-" + $("#backTeam").dataset.team);
  $("#tdSave").onclick = () => patchTeam({ title: $("#tdTitle").value });
  $("#tdHopsSave").onclick = () => patchTeam({ maxHops: Number($("#tdHops").value) });
  $("#tdAdd").onclick = addMember;
  $("#tdCollab").onchange = async () => { await patchTeam({ collab: $("#tdCollab").checked }); if (S.team) $("#tdHops").value = S.team.max_hops; };
  $("#tdStop").onclick = async () => { try { await api(`/api/teams/${S.team.id}/stop`, { method: "POST", body: {} }); toast("Fermati"); $("#teamDlg").close(); loadTeam(S.team.id); } catch (e) { toast(e.message); } };
  $("#tdDelete").onclick = async () => {
    if (!confirm(`Eliminare il team «${S.team.title}» e le chat dei suoi membri? I file nelle cartelle restano.`)) return;
    try { await api(`/api/teams/${S.team.id}`, { method: "DELETE" }); $("#teamDlg").close(); S.team = null; go(""); loadTeams(); } catch (e) { toast(e.message); }
  };
}


/* ---------- impostazioni di una conversazione o di un membro del team ---------- */
const CD = { c: null, dirs: [] };
function openConvDlg(c, denied) {
  CD.c = c; CD.dirs = [...(c.dirs || [])];
  const member = !!c.team_id;
  $("#cdHead").textContent = member ? `Membro «${c.role}»` : "Conversazione";
  $("#cdTitleBox").hidden = member; $("#cdTitle").value = c.title;
  $("#cdMode").value = c.mode; $("#cdModel").value = c.model; $("#cdEffort").value = c.effort || "";
  $("#cdEffort").disabled = c.model === "haiku";
  $("#cdOwn").textContent = "~/" + c.folder;
  $("#cdDenied").hidden = !denied;
  if (denied) $("#cdDenied").innerHTML = `Era bloccato su <b>${esc(denied.map(x => TOOL_NAMES[x] || x).join(", "))}</b>. Per programmi e test scegli <b>Autonomo</b>; per file fuori dalla sua cartella aggiungi la cartella qui sotto (il percorso di solito è scritto nel suo messaggio).`;
  $("#cdRetry").hidden = !member; $("#cdOpen").hidden = !member || (S.cur && S.cur.id === c.id);
  $("#cdDelete").textContent = member ? "Togli dal team" : "Elimina";
  $("#cdPick").hidden = true; renderCdDirs();
  $("#convDlg").showModal();
}
function renderCdDirs() {
  const box = $("#cdDirs"); box.innerHTML = "";
  if (!CD.dirs.length) box.append(el("div", "muted small", "Nessuna."));
  CD.dirs.forEach((d, i) => {
    const r = el("div", "d", `<span>~/${esc(d)}</span><button type="button" class="iconbtn" aria-label="Togli">${ICON.err}</button>`);
    r.querySelector("button").onclick = () => { CD.dirs.splice(i, 1); renderCdDirs(); };
    box.append(r);
  });
}
async function saveConvDlg(retry) {
  const c = CD.c, body = { mode: $("#cdMode").value, model: $("#cdModel").value, effort: $("#cdEffort").value, dirs: CD.dirs };
  if (!c.team_id && $("#cdTitle").value.trim()) body.title = $("#cdTitle").value.trim();
  try {
    const d = await api(`/api/convs/${c.id}`, { method: "PATCH", body });
    if (retry) {
      const what = [`modo «${$("#cdMode").selectedOptions[0].text.split(" – ")[0]}»`].concat(CD.dirs.length ? [`cartelle in più: ${CD.dirs.map(x => "~/" + x).join(", ")}`] : []);
      await api(`/api/teams/${c.team_id}/send`, { method: "POST", body: { to: c.role, text: `Ho aggiornato i tuoi permessi (${what.join("; ")}). Riprova quello che era stato bloccato e continua il lavoro.` } });
    }
    $("#convDlg").close(); toast(retry ? `Salvato: «${c.role}» riprova` : "Salvato");
    if (S.team) loadTeam(S.team.id);
    else if (S.cur && S.cur.id === c.id) { S.cur = d.conv; $("#convTitle").textContent = d.conv.title; $("#modeSel").value = d.conv.mode; $("#modelSel").value = d.conv.model; $("#effortSel").value = d.conv.effort || ""; paintMode(); paintEffort(); loadConvs(); }
  } catch (e) { toast(e.message); }
}
function initConvDlg() {
  $("#cdModel").onchange = () => $("#cdEffort").disabled = $("#cdModel").value === "haiku";
  $("#cdAddDir").onclick = () => { $("#cdPick").hidden = false; browse(S.cbrowse || CD.c.folder || "", "c"); };
  $("#cdPickCancel").onclick = () => $("#cdPick").hidden = true;
  $("#cdPickOk").onclick = () => {
    const p = S.cbrowse || "";
    if (p === CD.c.folder) return toast("È già la sua cartella");
    if (!CD.dirs.includes(p)) CD.dirs.push(p);
    $("#cdPick").hidden = true; renderCdDirs();
  };
  $("#cdSave").onclick = () => saveConvDlg(false);
  $("#cdRetry").onclick = () => saveConvDlg(true);
  $("#cdOpen").onclick = () => { const id = CD.c.id; $("#convDlg").close(); go(id); };
  $("#cdDelete").onclick = async () => {
    const c = CD.c, member = !!c.team_id;
    if (!confirm(member ? `Togliere «${c.role}» dal team? La sua chat si cancella, i file nelle cartelle restano.` : "Eliminare questa conversazione? I file nella cartella restano.")) return;
    try {
      await api(`/api/convs/${c.id}`, { method: "DELETE" }); $("#convDlg").close();
      if (member) { toast(`«${c.role}» tolto dal team`); if (S.team && S.team.id === c.team_id) loadTeam(c.team_id); else go("t-" + c.team_id); loadTeams(); }
      else { go(""); loadConvs(); }
    } catch (e) { toast(e.message); }
  };
}

/* ---------- menu laterale col dito: dal bordo sinistro verso destra si apre, verso sinistra si chiude ---------- */
function initEdgeSwipe() {
  const side = $("#side"), EDGE = 28;
  let sw = null;
  const small = () => matchMedia("(max-width:860px)").matches;
  document.addEventListener("touchstart", e => {
    if (!small() || $("#app").hidden || e.touches.length !== 1) return;
    const t = e.touches[0], open = $("#app").classList.contains("open");
    if (!open && t.clientX <= EDGE) sw = { x: t.clientX, y: t.clientY, open: false, dx: 0, dir: null };
    else if (open && (e.target.closest("#side") || e.target.id === "scrim")) sw = { x: t.clientX, y: t.clientY, open: true, dx: 0, dir: null };
    else sw = null;
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (!sw) return;
    const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (!sw.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      sw.dir = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (sw.dir === "v") { sw = null; return; }
      if (!sw.open) { document.querySelectorAll("dialog[open]").forEach(d => d.close()); dropKeyboard(); }   // dalla finestra "nuovo…" si passa al menu
      side.style.transition = "none";
    }
    sw.dx = dx;
    const w = side.offsetWidth;
    const x = sw.open ? Math.min(0, dx) : Math.min(0, -w + Math.max(0, dx));
    side.style.transform = `translateX(${x}px)`;
  }, { passive: true });
  const end = () => {
    if (!sw || sw.dir !== "h") { sw = null; return; }
    const w = side.offsetWidth, d = sw.dx;
    side.style.transition = ""; side.style.transform = "";
    if (sw.open) { if (d < -w * 0.25) closeSide(); }
    else if (d > Math.min(80, w * 0.3)) openSide();
    sw = null;
  };
  document.addEventListener("touchend", end);
  document.addEventListener("touchcancel", end);
}

/* Haiku non ha i livelli di effort: il menu si disattiva */
function paintEffort() { $("#effortSel").disabled = $("#modelSel").value === "haiku"; }

/* ---------- impostazioni ---------- */
async function openSettings() {
  closeSide();
  $("#setDlg").showModal();
  try {
    const s = await api("/api/settings");
    const st = $("#claudeStatus");
    st.classList.toggle("bad", !s.claudeInstalled);
    st.innerHTML = !s.claudeInstalled ? "Claude Code non trovato sul NAS (manca <code>~/.local/bin/claude</code>)."
      : s.tokenSaved ? `Claude Code pronto con il tuo abbonamento. Token valido fino al <b>${esc(s.tokenExpires || "?")}</b> circa.`
      : "Claude Code installato. Nessun token salvato qui: userà il login di Claude Code sul NAS, se c'è.";
    $("#notesIn").value = s.notes;
  } catch (e) { $("#claudeStatus").textContent = e.message; }
  loadUpdate(false);
  renderThemes(); renderVoices();
  loadUsage();
}
async function saveToken() {
  try { await api("/api/settings", { method: "POST", body: { token: $("#tokenIn").value } }); $("#tokenIn").value = ""; toast("Token salvato"); openSettings(); }
  catch (e) { toast(e.message); }
}
async function testClaude() {
  const b = $("#testBtn"); b.disabled = true; b.textContent = "Provo…";
  try { const r = await api("/api/settings/test", { method: "POST", body: {} }); toast(r.ok ? "Funziona: " + r.message : r.message, !r.ok); }
  catch (e) { toast(e.message, true); }
  finally { b.disabled = false; b.textContent = "Prova collegamento"; }
}
async function saveNotes() {
  try { await api("/api/settings", { method: "POST", body: { notes: $("#notesIn").value } }); toast("Istruzioni salvate"); } catch (e) { toast(e.message); }
}

/* ---------- aggiornamenti (da GitHub) ---------- */
let updPoll = 0;
function paintUpdate(s) {
  const st = $("#updStatus"), go = $("#updGo");
  const cur = s.installed.label + (s.installed.message ? ` – ${esc(s.installed.message)}` : "");
  st.classList.toggle("bad", !!(s.error || s.failed));
  st.innerHTML = s.running ? "Aggiornamento in corso…"
    : s.failed ? `L'ultimo aggiornamento non è riuscito: ${esc(s.failed)}`
    : s.error ? `${esc(s.error)}<br>Installata: ${cur}`
    : s.available ? `Nuova versione: <b>${esc(s.latest.message)}</b> (${esc(s.latest.sha.slice(0, 7))})<br>Installata: ${cur}`
      + (s.busy && s.busy.length ? `<br><b>Bloccato finché lavora:</b> ${esc(s.busy.join(", "))}. Si sblocca da solo quando hanno finito.` : "")
    : s.latest ? `Cantiere è aggiornato. Versione: ${cur}` : `Versione installata: ${cur}`;
  const busy = !!(s.busy && s.busy.length);
  go.hidden = !s.available || s.running;
  go.disabled = busy;
  $("#updTop").hidden = !s.available;
  $("#updTop").disabled = !!s.running || busy;
  $("#updTopLbl").textContent = busy ? `Aggiorna · ${s.busy.length} al lavoro` : "Aggiorna";
  $("#updTop").title = busy ? "Bloccato finché lavora: " + s.busy.join(", ") : "";
  /* c'è una versione nuova: ricontrollo spesso chi lavora, così il pulsante si sblocca da solo */
  clearTimeout(updPoll);
  if (s.available && !s.running) updPoll = setTimeout(() => document.visibilityState === "visible" && notifyUpdate(), busy ? 5000 : 30000);
  $("#verLine").textContent = `Versione ${s.version || "?"} · ${s.installed.label}`;
}
async function loadUpdate(check) {
  try { paintUpdate(await api(check ? "/api/update/check" : "/api/update", check ? { method: "POST", body: {} } : {})); }
  catch (e) { $("#updStatus").textContent = e.message; }
}
async function runUpdate() {
  if (!confirm("Aggiornare Cantiere adesso? Il server si riavvia: le risposte in corso si interrompono.")) return;
  const go = $("#updGo"), before = (await api("/api/update")).installed.sha;
  go.disabled = true; $("#updTop").disabled = true;
  try { await api("/api/update/run", { method: "POST", body: {} }); } catch (e) { if (!/già in corso/.test(e.message)) { toast(e.message, true); go.disabled = false; $("#updTop").disabled = false; return; } }
  /* barra: ogni fase ha un tratto; dentro la fase avanza piano da sola finché il NAS non passa alla successiva */
  const STEPS = [[0, 15, "Avvio…"], [15, 40, "Copia del database…"], [40, 70, "Scarico la nuova versione da GitHub…"], [70, 95, "Riavvio del server…"]];
  let step = 0, pct = 0, down = false;
  document.querySelectorAll("dialog[open]").forEach(d => d.close());   // le finestre stanno sopra a tutto: chiudo, se no la barra resta dietro
  $("#updOverlay").hidden = false;
  const paint = () => {
    const [a, b, txt] = STEPS[step];
    pct = Math.max(pct, a); pct += (b - pct) * 0.08;
    $("#updBar").style.width = pct + "%";
    $("#updStep").textContent = down ? "Riavvio del server… (il NAS torna tra pochi secondi)" : txt;
  };
  const tick = setInterval(paint, 500); paint();
  const end = (msg, bad) => { clearInterval(tick); $("#updOverlay").hidden = true; toast(msg, bad); go.disabled = false; $("#updTop").disabled = false; };
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 1000));
    let s; try { s = await api("/api/update"); down = false; } catch { down = true; step = 3; continue; }   // durante il riavvio il NAS non risponde
    if (s.failed) { end("Aggiornamento non riuscito: " + s.failed, true); return paintUpdate(s); }
    if (s.running && s.step != null) step = Math.max(step, s.step);
    if (!s.running && s.installed.sha !== before) {
      clearInterval(tick); $("#updBar").style.width = "100%"; $("#updStep").textContent = `Fatto: versione ${s.version || ""}. Ricarico l'app…`;
      setTimeout(() => location.reload(), 1200); return;
    }
  }
  end("Il NAS non ha ancora finito: riapri l'app tra poco", true);
}
async function notifyUpdate() {
  try {
    const s = await api("/api/update");
    paintUpdate(s);
  } catch {}
}

/* ---------- utilizzo dell'abbonamento (5 ore e settimana) ---------- */
function fmtReset(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000), now = new Date(), hm = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  if (d - now < 20 * 3600 * 1000 && d.getDate() === now.getDate()) return "riparte alle " + hm;
  if (d - now < 40 * 3600 * 1000 && d.getDate() === new Date(now.getTime() + 864e5).getDate()) return "riparte domani alle " + hm;
  return "riparte " + d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric" }) + " alle " + hm;
}
function usageRows(u) {
  return [["five_hour", "5 ore"], ["seven_day", "Settimana"]].filter(([k]) => u[k]).map(([k, lbl]) => {
    const w = u[k], pct = Math.min(100, w.pct), cls = w.status === "rejected" || pct >= 90 ? "bad" : pct >= 75 ? "warn" : "";
    return `<div class="u ${cls}"><b>${lbl}</b><span></span><span class="pc">${pct}%</span><div class="bar"><i style="width:${pct}%"></i></div>`
      + `<span class="rs">${w.status === "rejected" ? "Limite raggiunto · " : ""}${esc(fmtReset(w.resetsAt))}</span></div>`;
  }).join("");
}
let usageData = null;
function renderUsage(u) {
  usageData = u;
  const has = u && (u.five_hour || u.seven_day);
  $("#usageSide").hidden = !has;
  if (!has) return;
  $("#usageSide").innerHTML = usageRows(u);
  const old = Math.round((Date.now() / 1000 - u.updated) / 60);
  $("#usageSet").innerHTML = usageRows(u) + `<span class="muted small">Aggiornato ${old < 1 ? "adesso" : old < 60 ? `${old} min fa` : "alle " + new Date(u.updated * 1000).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}: si aggiorna da solo a ogni risposta di Claude.</span>`;
}
async function loadUsage() { try { renderUsage(await api("/api/usage")); } catch {} }
async function refreshUsage() {
  const b = $("#usageRefresh"); b.disabled = true; b.textContent = "Aggiorno…";
  try { renderUsage(await api("/api/usage/refresh", { method: "POST", body: {} })); } catch (e) { toast(e.message, true); }
  finally { b.disabled = false; b.textContent = "Aggiorna ora"; }
}

/* ---------- login ---------- */
function showLogin() { closeStream(); $("#app").hidden = true; $("#login").hidden = false; setTimeout(() => $("#pw").focus(), 50); }
async function login(e) {
  e.preventDefault(); $("#loginErr").textContent = "";
  try { await api("/api/login", { method: "POST", body: { password: $("#pw").value } }); $("#pw").value = ""; start(); }
  catch (err) { $("#loginErr").textContent = err.message; }
}
async function logout() { try { await api("/api/logout", { method: "POST", body: {} }); } catch {} $("#setDlg").close(); showLogin(); }

/* ---------- varie ---------- */
function toast(msg, bad) {
  const t = el("div", "", esc(msg));
  Object.assign(t.style, { position: "fixed", left: "50%", bottom: "calc(90px + env(safe-area-inset-bottom))", transform: "translateX(-50%)", zIndex: 99,
    background: bad ? "var(--bad)" : "var(--fg)", color: "var(--bg)", padding: "9px 14px", borderRadius: "8px", fontSize: ".9rem", maxWidth: "min(90vw,480px)", boxShadow: "0 4px 18px rgba(0,0,0,.2)" });
  document.body.append(t); setTimeout(() => t.remove(), 4000);
}
const closeSide = () => $("#app").classList.remove("open");
/* con la tastiera aperta iOS sposta in su tutta la pagina: il menu si apriva già scorso (si vedeva solo il fondo) */
function dropKeyboard() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur();
  window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0;
}
function openSide() { dropKeyboard(); $("#app").classList.add("open"); }

async function start() {
  $("#login").hidden = true; $("#app").hidden = false;
  try { await loadConvs(); } catch { return; }
  if (!S.listLoop) { S.listLoop = true; listLoop(); }
  route();
  notifyUpdate();
}

function init() {
  $("#loginForm").onsubmit = login;
  $("#composer").onsubmit = send;
  /* con la tastiera aperta il primo tocco chiudeva solo la tastiera (la casella si abbassava e il pulsante
     scappava da sotto il dito): invio già al rilascio del dito, senza togliere il fuoco alla casella */
  $("#sendBtn").addEventListener("touchend", e => {
    const t = e.changedTouches[0], r = $("#sendBtn").getBoundingClientRect();
    if (t.clientX < r.left - 10 || t.clientX > r.right + 10 || t.clientY < r.top - 10 || t.clientY > r.bottom + 10) return;
    e.preventDefault();
    if (!$("#sendBtn").disabled) $("#composer").requestSubmit();
  }, { passive: false });
  $("#input").addEventListener("input", autosize);
  $("#input").addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); $("#composer").requestSubmit(); }
  });
  $("#attachBtn").onclick = () => $("#fileInput").click();
  $("#fileInput").onchange = e => { addFiles([...e.target.files]); e.target.value = ""; };
  $("#input").addEventListener("paste", e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
  $("#modeSel").onchange = () => { paintMode(); patchConv({ mode: $("#modeSel").value }); };
  $("#modelSel").onchange = () => { localStorage.setItem("cantiere-model", $("#modelSel").value); paintEffort(); patchConv({ model: $("#modelSel").value }); };
  $("#effortSel").onchange = () => { localStorage.setItem("cantiere-effort", $("#effortSel").value); patchConv({ effort: $("#effortSel").value }); };
  $("#moreBtn").onclick = more;
  $("#convTitle").onclick = () => S.cur && more();
  $("#newBtn").onclick = openNew;
  $("#mkdirBtn").onclick = mkdir;
  $("#newDir").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); mkdir(); } });
  $("#newForm").addEventListener("submit", createConv);
  $("#settingsBtn").onclick = openSettings;
  initTeam(); renderTabs();
  $("#sbSel").onchange = () => { localStorage.setItem("cantiere-statusbar", $("#sbSel").value); toast("iOS la cambia solo riaggiungendo l'app alla Home: vedi la spiegazione qui sopra"); };
  $("#schemeSel").onchange = () => { localStorage.setItem("cantiere-scheme", $("#schemeSel").value); applyTheme(); renderThemes(); };
  initEdgeSwipe(); initConvDlg(); initFiles(); initLinks();
  $("#tokenSave").onclick = saveToken;
  $("#testBtn").onclick = testClaude;
  $("#notesSave").onclick = saveNotes;
  $("#updCheck").onclick = () => loadUpdate(true);
  $("#usageRefresh").onclick = refreshUsage;
  $("#updGo").onclick = runUpdate;
  $("#updTop").onclick = runUpdate;
  /* spazio lasciato all'intestazione fissa (cambia con la barra di stato e la rotazione) */
  new ResizeObserver(() => document.documentElement.style.setProperty("--toph", $(".top").offsetHeight + "px")).observe($(".top"));
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--compoh", ($("#composer").hidden ? 0 : $("#composer").offsetHeight) + "px");
    if (STICK.on) requestAnimationFrame(toBottom);
  }).observe($("#composer"));
  initStick();
  /* tastiera aperta: tolgo lo spazio per la barra home sotto la casella */
  $("#input").addEventListener("focus", () => document.body.classList.add("kb"));
  $("#input").addEventListener("blur", () => document.body.classList.remove("kb"));
  /* trascinando la chat verso il basso si abbassa la tastiera (come in Messaggi) */
  let y0 = null;
  const down = e => { y0 = e.touches.length === 1 ? e.touches[0].clientY : null; };
  const move = e => {
    if (y0 == null || document.activeElement !== $("#input")) return;
    if (e.target === $("#input") && $("#input").scrollHeight > $("#input").clientHeight) return;   // scorre il testo
    if (e.touches[0].clientY - y0 > 40) { $("#input").blur(); y0 = null; }
  };
  for (const n of [$("#scroller"), $("#composer")]) {
    n.addEventListener("touchstart", down, { passive: true });
    n.addEventListener("touchmove", move, { passive: true });
  }
  $("#logoutBtn").onclick = logout;
  $("#menuBtn").onclick = openSide;
  $("#scrim").onclick = closeSide;
  $("#msgs").addEventListener("click", e => {
    const b = e.target.closest(".copy"); if (!b) return;
    const txt = b.closest(".code").querySelector("code").textContent;
    const done = () => { b.textContent = "Copiato"; setTimeout(() => b.textContent = "Copia", 1500); };
    copyText(txt, done);
  });
  addEventListener("hashchange", route);
  /* tornando sull'app (iPhone la sospende in background) ricarico lo stato */
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") ping(true);
    if (document.visibilityState !== "visible" || $("#app").hidden) return;
    loadConvs().catch(() => {});
    notifyUpdate();
    if (S.team) loadTeam(S.team.id, true);
    if (S.cur) { closeStream(); S.live = null; loadConv(S.cur.id, true); }
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  /* all'apertura: se il NAS non risponde mostro l'avviso e riprovo da solo; appena torna, entro */
  const boot = async () => {
    const s = await ping(true);
    if (!s) { NET.onBack = boot; showLogin(); $("#loginErr").textContent = "In attesa del NAS: entro da solo appena risponde."; return; }
    if (!s.configured) { showLogin(); $("#loginErr").textContent = "Password non ancora impostata: sul NAS lancia python3 imposta-password.py"; }
    else if (s.logged) start(); else showLogin();
  };
  boot();
}
init();
