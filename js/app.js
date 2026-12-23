(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = { get(k) { try { return JSON.parse(localStorage.getItem("og_" + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem("og_" + k) : localStorage.setItem("og_" + k, JSON.stringify(v)); } catch (e) {} } };
  const main = $("#main"), dlg = $("#dlg");
  const S = { lang: store.get("lang") || ((navigator.language || "ja").startsWith("ja") ? "ja" : "en"), token: store.get("token"), me: null, slots: null, err: false, filter: "all", sel: new Set(store.get("sel") || []), edit: false };
  // 前に開いたときの自分の情報と日程。Google の返事は2〜4秒かかるので、先にこれで描いて、届いたら描き直す
  { const c = store.get("cache"); if (c && S.token && c.token === S.token) { S.me = c.me || null; S.slots = c.slots || null; } else if (c) store.set("cache", null); }
  let ct = null, ctBusy = null, gen = 0, cf = {}, ink = []; // 契約書・入力の途中・手書きの線。この画面の中だけで持ち、端末には残さない
  const t = (k, o) => { let s = STR[S.lang][k]; if (s == null) s = STR.ja[k] == null ? k : STR.ja[k]; if (o && typeof s === "string") for (const x in o) s = s.replace("{" + x + "}", o[x]); return s; };
  const yen = n => Number(n).toLocaleString("en-US");
  const T = k => Core.TOURS[k], X = k => TOURS_TEXT[k], L = o => o[S.lang];
  const day = (d, long) => new Intl.DateTimeFormat(S.lang === "ja" ? "ja-JP" : "en-GB", { timeZone: "UTC", month: long ? "long" : "numeric", day: "numeric", weekday: "short", ...(long === "y" ? { year: "numeric" } : {}), ...(S.lang === "en" ? { month: "short" } : {}) }).format(new Date(d + "T00:00:00Z"));
  const span = s => s.start.replace(/^0/, "") + (S.lang === "ja" ? "〜" : " to ") + s.end;
  const dur = m => Math.floor(m / 60) + t("h") + (m % 60 ? (S.lang === "ja" ? "" : " ") + (m % 60) + t("m") : "");
  const base = k => Core.pay({ date: "2026-01-01", start: T(k).start, end: T(k).end, guests: 0 }, S.me ? S.me.rank : "白"), pay = s => Core.pay(s, S.me ? Core.rankOn(S.me, s.date) : "白");
  const money = n => S.lang === "ja" ? yen(n) + "円" : "¥" + yen(n);
  const payText = p => money(p.total);
  const mail = () => `<a href="mailto:${CONFIG.CONTACT_EMAIL}?subject=${encodeURIComponent(t("mail.sub"))}">${CONFIG.CONTACT_EMAIL}</a>`;
  const ICON = {
    video: '<path d="M3 7h11v10H3zM14 10.5 21 7v10l-7-3.5"/>', profile: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-6.5 7-6.5s7 2.6 7 6.5"/>',
    start: '<path d="M5 5h14v15H5zM9 3h6v4H9zM8.5 13.5l2.5 2.5 4.5-5"/>', pay: '<path d="M4 6h16v12H4zM4 10h16M8 14.5h3"/>',
    jobs: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>', about: '<circle cx="12" cy="12" r="8"/><path d="M9 8.5l3 4 3-4M12 12.5V17M9.5 13.5h5M9.5 15.5h5"/>', news: '<path d="M4 5h16v12H10l-4 3v-3H4zM8 9h8M8 13h5"/>' };

  function toast(m) { const e = $("#toast"); e.textContent = m; e.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("on"), 5000); }
  const errText = c => { if (String(c).startsWith("say:")) return String(c).slice(4); const k = "err." + c; return STR[S.lang][k] ? t(k) : STR[S.lang]["e." + c] ? t("e." + c) : String(c).startsWith("profile:") ? t("err.form") : t("err.busy"); };
  // 送っているあいだは「閉じないで」と見せ、閉じようとしたら確かめる
  const HOLD = ["register", "update", "sign", "payout"]; let held = 0;
  addEventListener("beforeunload", e => { if (held) { e.preventDefault(); e.returnValue = ""; } });
  function hold(a) {
    held++; const f = a === "sign" ? null : $("dialog[open] form") || $("main form"), p = f && document.createElement("p");
    if (p) { p.className = "fine"; p.setAttribute("role", "status"); f.append(p); p.textContent = t("keep"); }
    return () => { held--; if (p) p.remove(); };
  }
  async function call(a, p) {
    const tk = S.token, at = gen, off = HOLD.includes(a) ? hold(a) : null; let r;
    try { r = await API.call(a, { ...(tk ? { token: tk } : {}), ...p }); } finally { if (off) off(); }
    if (gen !== at) return { ok: false, error: "stale" }; // 待っているあいだにログアウトした。前の人の返事は使わない
    if (!r.ok && r.error === "login" && S.token) { logout(true); if (!/^#\/?(faq|contact)$/.test(location.hash)) location.hash = "#/login"; } // よくある質問は、ログインが切れていても読める
    return r;
  }
  async function refresh() {
    const at = gen; if (!S.token) { S.slots = []; S.err = false; return; }
    // 日程が出るのは、口座の確認まで終わった人だけ。それより前の人の分は聞きに行かない
    let [m, j] = await Promise.all([call("me"), S.me && S.me.step === "ok" ? call("jobs") : null]);
    if (gen !== at) return;
    if (m.ok) S.me = m.data;
    if (!j) { if (m.ok && m.data.step === "ok") j = await call("jobs"); else { S.err = !m.ok; if (m.ok) S.slots = []; } if (gen !== at) return; }
    if (j) S.err = !j.ok; if (j && j.ok) S.slots = j.data.slots;
    if (j && j.ok) { const ok = new Set(S.slots.map(s => s.id)); [...S.sel].forEach(i => { if (!ok.has(i) || why(S.slots.find(s => s.id === i))) S.sel.delete(i); }); keepSel(); }
    if (S.me && m.ok) keepMe();
  }
  const keepMe = () => store.set("cache", { token: S.token, me: S.me, slots: S.slots });
  // 送ったあとの自分の情報は、送ったときの返事に入っている。入っていないときだけ、もう一度聞く
  async function sync(r) {
    if (!r.me) return refresh();
    S.me = r.me; if (S.me.step !== "ok") { S.slots = []; S.err = false; keepMe(); return; }
    keepMe(); refresh().then(() => { if (/^#\/jobs?(\/|$)/.test(location.hash) && !dlg.open) route(true); });
  }
  const keepSel = () => store.set("sel", [...S.sel]);
  function logout(keep) { gen++; S.token = null; S.me = null; S.slots = []; S.sel.clear(); P.clear(); M.clear(); if (keep !== true) H.clear(); ct = null; cf = {}; ink = []; ["token", "draft", "video", "sel", "manual", "cache", "ctdone"].forEach(k => store.set(k, null)); proof = ""; proofN++; if (dlg.open) dlg.close(); dlg.replaceChildren(); }
  function dialog(html, on) {
    dlg.innerHTML = html; $$("[data-x]", dlg).forEach(b => b.onclick = () => dlg.close());
    $("#toast").classList.remove("on"); if (on) on(dlg); dlg.showModal();
  }
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  // 待っているあいだは、ボタンの文字を変えて、動いていることを見せる
  async function busy(btn, fn) {
    if (btn.getAttribute("aria-busy")) return; btn.setAttribute("aria-busy", "true");
    const was = btn.innerHTML, w = t("busy"), on = btn.classList.contains("btn") && setTimeout(() => { btn.style.minWidth = btn.offsetWidth + "px"; btn.textContent = w; }, 300);
    try { await fn(); } finally { clearTimeout(on); if (on && btn.textContent === w) btn.innerHTML = was; btn.style.minWidth = ""; btn.removeAttribute("aria-busy"); }
  }

  /* ---------- 枠 ---------- */
  function shell(cur) {
    document.documentElement.lang = S.lang;
    $("#skip").textContent = t("skip"); $("#lang").textContent = t("lang"); $("#lang").lang = S.lang === "ja" ? "en" : "ja";
    const ok = P.step() === "ok";
    $("#nav").innerHTML = (ok ? ["start", "pay", "jobs"] : ["start", "about", "jobs"]).map(k => `<a href="${k === "jobs" && !ok ? "#tours" : "#/" + k}"${cur === k ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg><span>${t("nav." + k)}</span></a>`).join("");
    const d = $("#demo"); d.hidden = !API.demo;
    if (API.demo) { d.innerHTML = `<div class="wrap"><p>${t("demo")}</p><span>${S.me && S.me.step !== "no" ? `<button type="button" id="dGo">${t("demo." + S.me.step)}</button>` : ""}${cur === "admin" ? "" : `<a href="#/admin">${t("demo.admin")}</a>`}<button type="button" id="dRe">${t("demo.reset")}</button></span></div>`;
      if ($("#dGo")) $("#dGo").onclick = async () => { const was = S.me.step; API.advance(S.token); await refresh(); P.leaveAdmin(); if (cur !== "admin") location.hash = was === "ok" ? "#/jobs/next" : "#/start"; route(); }; $("#dRe").onclick = async () => { API.reset(); logout(); await refresh(); location.hash = "#/jobs"; route(); }; }
    const b = $("#ctbar"), wait = !!S.me && S.me.step === "contract" && S.me.contract === "署名待ち" && !["contract", "start", "admin"].includes(cur); b.hidden = !wait;
    if (wait) b.innerHTML = `<div class="wrap"><p>${t("ct.bar")}</p><a class="btn" href="#/contract">${t("ct.open")}</a></div>`;
    $("#foot").innerHTML = `<div class="wrap"><p><a href="${CONFIG.SITE}">okaeritrip.com</a><a href="${CONFIG.INSTAGRAM_URL}">Instagram</a><a href="#/about">${t("nav.about")}</a><a href="#/privacy">${t("pr.h")}</a></p>
      <p class="cred">${t("credits")}: <a href="https://commons.wikimedia.org/wiki/File:Omoide_Yokocho_(53136554988).jpg">Dick Thomas Johnson</a> (<a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>), <a href="https://commons.wikimedia.org/wiki/File:Shibuya_Crossing,_Aerial.jpg">David Kernan</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), <a href="https://commons.wikimedia.org/wiki/File:Shimokitazawa_(3723226655).jpg">urbzoo</a> (<a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>), <a href="https://commons.wikimedia.org/wiki/File:Meiji_Jingu_2023-3.jpg">Akonnchiroll</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>), ${S.lang === "ja" ? "いずれもトリミング" : "all cropped"}. Wikimedia Commons</p></div>`;
  }

  /* ---------- 案件 ---------- */
  const mine = () => (S.me ? S.me.apps : []).filter(a => a.status === "確認中" || a.status === "確定");
  function why(s) { // 選べない理由
    if (!s) return "closed";
    if (mine().some(a => a.id === s.id)) return "applied";
    if (S.me && S.me.profile.age !== "20+" && T(s.tour).minAge >= 20) return "under";
    if (mine().some(a => Core.overlap(a, s))) return "over";
    if (!S.sel.has(s.id) && S.slots.some(x => S.sel.has(x.id) && Core.overlap(x, s))) return "over";
    return "";
  }
  function slotBtn(s) {
    const w = why(s), on = S.sel.has(s.id), note = w ? t(w) : s.guests ? t("guests", { n: s.guests }) + (s.guests >= Core.BIG_GROUP ? (S.lang === "ja" ? "・" : ", ") + t("plus") : "") : "";
    return `<button type="button" class="slot" data-slot="${esc(s.id)}" aria-pressed="${on}"${w ? ' aria-disabled="true"' : ""}><b>${day(s.date)}</b> ${span(s)}${note ? `<small>${note}</small>` : ""}</button>`;
  }
  const weekend = s => [0, 6].includes(new Date(s.date + "T00:00:00Z").getUTCDay());
  function picker(k, slots) {
    const n = slots.filter(s => S.sel.has(s.id)).length;
    return `<div class="pick" data-tour="${k}"><h3>${t("pick")}</h3><div class="slots">${slots.map(slotBtn).join("")}</div>
      <button type="button" class="btn wide" data-apply="${k}"${n ? "" : ' aria-disabled="true"'}>${n ? t("pick.n", { n }) : t("pick.none")}</button></div>`;
  }
  // 登録が終わるまでは、どんなツアーがあるかだけを見せる。日程とくわしい中身は、終わった人だけ
  function overview() {
    return Object.keys(Core.TOURS).map(k => { const p = base(k); return `<article class="job"><span class="ph"><img src="img/${k}.jpg" alt="" width="1200" height="800"></span><div><h2>${esc(L(T(k)))}</h2><p class="meta">${esc(L(X(k).area))}<span>${dur(p.minutes)}</span><span>${t("age" + T(k).minAge)}</span></p><p class="pay"><small>${t("pay")}</small>${payText(p)}${S.lang === "ja" ? "から" : " and up"}</p><p class="say">${esc(L(X(k).lead))}</p></div></article>`; }).join("");
  }
  function pageJobs(tab) {
    if (S.token && !S.me) return P.wait();
    if (P.step() !== "ok") {
      const n = !S.me;
      main.innerHTML = `<div class="lockbar"><div class="wrap"><p>${t("jobs.locked")}</p><a href="#/start">${t(n ? "s.begin" : "s.see")}</a></div></div><div class="wrap">${n ? `<section class="intro"><div><h1>${t("intro.h")}</h1><p>${t("intro.p")}</p><p class="acts left"><a class="btn" href="#/start">${t("s.begin")}</a><a href="#/about">${t("intro.more")}</a></p></div>
      <dl>${["pay", "tr", "ok"].map(k => `<div><dt>${t("intro." + k)}</dt><dd>${t("intro." + k + "2")}</dd></div>`).join("")}</dl></section>` : ""}<${n ? "h2" : "h1"} class="title" id="tours">${t("jobs.tours")}</${n ? "h2" : "h1"}><div id="list">${overview()}</div></div>`; return;
    }
    const tabs = [["", "open"], ["next", "next"], ["past", "past"]];
    let h = "";
    h += `<h1 class="title">${t("jobs.h")}</h1><nav class="tabs" aria-label="${t("jobs.h")}">${tabs.map(([u, k]) => `<a href="#/jobs${u ? "/" + u : ""}"${u === tab ? ' aria-current="page"' : ""}>${t("tab." + k)}${k === "next" && S.me ? `<i>${S.me.apps.filter(a => !a.past && ["確認中", "確定"].includes(a.status)).length || ""}</i>` : ""}</a>`).join("")}</nav>${S.me.pause ? `<p class="note">${t("pause", { d: day(S.me.pause, "y") })}</p>` : ""}${toManual()}`;
    h += tab ? listApps(tab) : `<div class="chips" role="group" id="tours">${["all", "bar", "walk", "we"].map(f => `<button type="button" data-f="${f}" aria-pressed="${S.filter === f}">${t("f." + f)}</button>`).join("")}</div><div id="list">${listOpen()}</div>`;
    main.innerHTML = `<div class="wrap">${h}</div>`;
    bindJobs();
  }
  function listOpen() {
    if (!S.slots) return S.err ? `<div class="empty"><p>${t("err.busy")}</p><button type="button" class="btn line" id="retry">${t("retry")}</button></div>` : `<div class="empty"><p>${t("load")}</p></div>`;
    const hit = S.slots.filter(s => S.filter === "all" || (S.filter === "we" ? weekend(s) : X(s.tour).kind === S.filter));
    const rows = Object.keys(Core.TOURS).map(k => [k, hit.filter(s => s.tour === k)]).filter(r => r[1].length).sort((a, b) => (a[1][0].date + a[1][0].start).localeCompare(b[1][0].date + b[1][0].start));
    if (!rows.length) return S.slots.length ? `<div class="empty"><p>${t("none.open")}</p><p>${t("none.open2")}</p></div>` : `<div class="empty"><p>${t("none.all")}</p><p>${t("none.all2")}</p></div>`;
    return rows.map(([k, ss]) => { const p = base(k); return `<article class="job"><a class="ph" href="#/job/${k}" tabindex="-1" aria-hidden="true"><img src="img/${k}.jpg" alt="" width="1200" height="800"></a>
      <div><h2><a href="#/job/${k}">${esc(L(T(k)))}</a></h2><p class="meta">${esc(L(X(k).area))}<span>${dur(p.minutes)}</span><span>${t("age" + T(k).minAge)}</span></p>
      <p class="pay"><small>${t("pay")}</small>${payText(p)}${S.lang === "ja" ? "から" : " and up"}</p><p class="go"><a href="#/job/${k}">${t("more")}</a></p>${picker(k, ss)}</div></article>`; }).join("");
  }
  function listApps(tab) {
    const a = (S.me ? S.me.apps : []).filter(x => tab === "past" ? x.past && x.status !== "取り消し" : !x.past && x.status !== "取り消し").sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start) * (tab === "past" ? -1 : 1));
    if (!a.length) return `<div class="empty"><p>${t("none." + tab)}</p><a class="btn line" href="#/jobs">${t("see")}</a></div>`;
    return `<ul class="apps">${a.map(x => { const total = x.total || pay(x).total, ok = x.status === "確定" && !x.off; return `<li><div class="when"><b>${day(x.date)}</b><span>${span(x)}</span></div><div><h2><a href="#/job/${x.tour}">${esc(L(T(x.tour)))}</a></h2>
      <p class="meta">${t("meet")} ${esc(S.lang === "ja" ? T(x.tour).meetJa : T(x.tour).meetEn)}</p>${x.status === "見送り" || x.off ? "" : `<p class="meta">${t("pay")} ${money(total)}${ok ? `<span>${t("paid.by", { d: day(Core.payDate(x.date), "y") })}</span>` : ""}</p>`}
      ${tab === "next" && ok ? `<p class="meta">${x.arrived ? t("ar.done", { t: x.arrived }) : t("ar.help")}</p><p class="meta">${t("confirmed.help", { mail: mail() })}</p>` : ""}</div><div class="side"><span class="st s${x.off ? -1 : ["確認中", "確定"].indexOf(x.status)}">${x.gone ? t("y.gone") : x.off ? t("y.off") : t("st." + x.status)}</span>${tab === "next" && x.canArrive ? `<button type="button" class="btn" data-arrive="${esc(x.appId)}">${t("ar.go")}</button>` : ""}${x.status === "確認中" ? `<button type="button" class="text" data-cancel="${esc(x.appId)}">${t("cancel")}</button>` : ""}${tab === "past" && x.status === "確定" && !x.fixed ? `<button type="button" class="${x.report ? "text" : "btn"}" data-rep="${esc(x.appId)}">${t(x.report ? "r.edit" : "r.h")}</button>` : ""}</div></li>`; }).join("")}</ul>`;
  }
  function bindJobs() {
    $$("[data-f]").forEach(b => b.onclick = () => { S.filter = b.dataset.f; $$("[data-f]").forEach(x => x.setAttribute("aria-pressed", x === b)); $("#list").innerHTML = listOpen(); bindPick(); });
    $$("[data-rep]").forEach(b => b.onclick = () => P.report(S.me.apps.find(a => a.appId === b.dataset.rep)));
    $$("[data-arrive]").forEach(b => b.onclick = () => busy(b, async () => { const r = await call("arrive", { appId: b.dataset.arrive }); if (r.error === "stale") return; await refresh(); route(true); toast(r.ok ? t("ar.ok", { t: r.data.at }) : errText(r.error)); }));
    $$("[data-cancel]").forEach(b => b.onclick = () => dialog(`<h2 id="dlgH">${t("cancel.q")}</h2><div class="acts"><button type="button" class="btn line" data-x>${t("cancel.n")}</button><button type="button" class="btn" id="y">${t("cancel.y")}</button></div>`, d => $("#y", d).onclick = e => busy(e.currentTarget, async () => {
      const r = await call("cancel", { appId: b.dataset.cancel }); dlg.close(); await refresh(); route(true); toast(r.ok ? t("cancel.ok") : errText(r.error)); })));
    bindPick();
  }
  function bindPick() {
    const rt = $("#retry"); if (rt) rt.onclick = () => busy(rt, async () => { await refresh(); route(true); });
    $$("[data-slot]").forEach(b => b.onclick = () => {
      const id = b.dataset.slot; if (b.getAttribute("aria-disabled")) return;
      S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); keepSel();
      // 重なる日程の表示も変わるので、見えている日程をまとめて描き直す
      $$(".pick").forEach(p => { const ids = $$("[data-slot]", p).map(x => x.dataset.slot); p.outerHTML = picker(p.dataset.tour, S.slots.filter(s => ids.includes(s.id))); });
      bindPick(); const again = $$("[data-slot]").find(x => x.dataset.slot === id); if (again) again.focus({ preventScroll: true });
    });
    $$("[data-apply]").forEach(b => b.onclick = () => {
      if (b.getAttribute("aria-disabled")) return;
      const shown = $$("[data-slot]", b.closest(".pick")).map(x => x.dataset.slot), picked = S.slots.filter(s => shown.includes(s.id) && S.sel.has(s.id));
      dialog(`<h2 id="dlgH">${t("ap.h")}</h2><h3>${esc(L(T(b.dataset.apply)))}</h3><ul class="sum">${picked.map(s => `<li><span>${day(s.date)} ${span(s)}</span><b>${money(pay(s).total)}</b></li>`).join("")}</ul><p>${t("ap.p")}</p><div class="acts"><button type="button" class="btn line" data-x>${t("ap.n")}</button><button type="button" class="btn" id="y">${t("ap.y")}</button></div>`, d => $("#y", d).onclick = e => busy(e.currentTarget, async () => {
        const r = await call("apply", { slotIds: picked.map(s => s.id) });
        if (r.ok) { picked.forEach(s => S.sel.delete(s.id)); keepSel(); }
        await refresh(); dlg.close();
        if (r.ok) { location.hash = "#/jobs/next"; toast(t("ap.ok", { n: r.data.count })); } else { route(true); toast(errText(r.error)); }
      }));
    });
  }
  function pageJob(k) {
    if (S.token && !S.me) return P.wait();
    if (P.step() !== "ok") return P.locked("jobs.h");
    if (!Object.prototype.hasOwnProperty.call(Core.TOURS, k)) { main.innerHTML = `<div class="wrap"><div class="empty"><p>${t("nf")}</p><a class="btn line" href="#/jobs">${t("back")}</a></div></div>`; return; }
    const c = T(k), x = X(k), p = base(k), ss = (S.slots || []).filter(s => s.tour === k), ja = S.lang === "ja";
    main.innerHTML = `<div class="wrap"><p class="back"><a href="#/jobs">${t("back")}</a></p><div class="detail"><div class="body">
      <img class="hero" src="img/${k}.jpg" alt="${esc(L(x.area))}" width="1200" height="800"><h1>${esc(L(c))}</h1><p class="lead">${esc(L(x.lead))}</p>
      <dl class="facts">${[["time", span(c) + (ja ? "（" + dur(p.minutes) + "）" : " (" + dur(p.minutes) + ")")], ["pay", payText(p) + (ja ? "から" : " and up")], ["travel", t("travel.v")], ["meet", ja ? c.meetJa : c.meetEn], ["end", ja ? c.endJa : c.endEn], ["group", t("maxg", { n: x.max })], ["who", t("age" + c.minAge)]].map(r => `<div><dt>${t(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join("")}</dl><p class="fine">${t("paynote.me", { r: rankName(S.me.rank) })}</p>
      <h2>${t("d.work")}</h2><ul class="dots">${t("d.works").map(w => `<li>${w}</li>`).join("")}</ul><p>${t("d.script")}</p>
      <h2>${t("d.flow")}</h2><ol class="flow">${L(x.flow).map(f => `<li><time>${f[0]}</time><div><b>${esc(f[1])}</b><span>${esc(f[2])}</span></div></li>`).join("")}</ol>
      <h2>${t("d.note")}</h2><p>${esc(L(x.note))}</p></div>
      <aside>${ss.length ? picker(k, ss) : `<div class="pick"><h3>${t("none.all")}</h3><p>${t("none.all2")}</p></div>`}</aside></div></div>`;
    bindPick();
  }

  /* ---------- プロフィール ---------- */
  const EN = { basic: "p.en0", daily: "p.en1", work: "p.en2", native: "p.en3" }, EX = { none: "p.x1", some: "p.x2", pro: "p.x3" };
  // 登録の進み具合の「プロフィール」を開くと出る中身
  function profileFacts() {
    const p = S.me.profile, list = [["p.name", p.name], ["p.rank", esc(rankName(S.me.rank)) + (S.me.step === "ok" ? ` <a href="#/pay">${t("k.see")}</a>` : ""), 1], ["p.email", p.email], ["p.station", p.station], ["p.age", t(p.age === "20+" ? "p.a20" : "p.a18")], ["p.english", EN[p.english] ? t(EN[p.english]) : ""], ["p.langs", p.languages], ["p.exp", EX[p.experience] ? t(EX[p.experience]) : ""], ["p.proof", p.experience === "pro" ? t(S.me.proof ? "p.proofok" : "p.proofno") : ""], ["p.camf", [].concat(p.camera || []).filter(k => k === "slr" || k === "photo").map(k => t("p.cam_" + k)).join(S.lang === "ja" ? "、" : ", ")], ["p.tours", p.tours.map(k => L(T(k))).join(S.lang === "ja" ? "、" : ", ")], ["p.times", p.times.map(k => t("p." + k)).join(S.lang === "ja" ? "、" : ", ")], ["p.note", p.note]].filter(r => r[1]);
    return `<dl class="facts">${list.map(r => `<div><dt>${t(r[0])}</dt><dd>${r[2] ? r[1] : esc(r[1])}</dd></div>`).join("")}</dl>`;
  }
  let proof = "", proofN = 0; // 経験の証明の写真。この画面の中だけで持ち、端末には残さない。proofN は、選び直したときに古い読み込みを捨てるための番号
  function pageProfile() {
    if (S.token && !S.me) { main.innerHTML = `<div class="wrap narrow"><div class="empty"><p>${t("err.busy")}</p><button type="button" class="btn line" id="retry">${t("retry")}</button></div></div>`; bindPick(); return; }
    const d = S.me ? S.me.profile : store.get("draft") || {}, ck = (a, v) => (a || []).includes(v) ? " checked" : "";
    const text = (k, type, ac, help, opt, dis) => `<div class="field" data-k="${k}"><label for="${k}">${t("p." + (k === "languages" ? "langs" : k))}${opt ? ` <small>${t("p.opt")}</small>` : ""}</label>${help ? `<p class="help" id="${k}h">${help}</p>` : ""}<input id="${k}" name="${k}" type="${type}" autocomplete="${ac}" maxlength="120" value="${esc(d[k])}"${dis ? " readonly" : ""} aria-describedby="${help ? k + "h " : ""}${k}e"><p class="err" id="${k}e"></p></div>`;
    const radio = (k, lab, o, help) => `<fieldset class="field" data-k="${k}"><legend>${t(lab)}</legend>${help ? `<p class="help">${help}</p>` : ""}<div class="opts">${o.map(([v, l]) => `<label><input type="radio" name="${k}" value="${v}"${d[k] === v ? " checked" : ""}><span>${t(l)}</span></label>`).join("")}</div><p class="err" id="${k}e"></p></fieldset>`;
    const multi = (k, lab, o) => `<fieldset class="field"><legend>${t(lab)} <small>${t("p.opt")}</small></legend><div class="opts">${o.map(([v, l]) => `<label><input type="checkbox" name="${k}" value="${v}"${ck(d[k], v)}><span>${esc(l)}</span></label>`).join("")}</div></fieldset>`;
    const one = (k, l, ex) => `<div class="field one" data-k="${k}"><label><input type="checkbox" name="${k}"${d[k] ? " checked" : ""}><span>${t(l)}</span></label>${ex || ""}<p class="err" id="${k}e"></p></div>`;
    const had = S.me && S.me.proof, pf = `<div class="field" data-k="proof" id="proofF"${d.experience === "pro" ? "" : " hidden"}><b>${t("p.proof")}</b><p class="help" id="proofh">${t("p.proofh")}</p>${proof ? `<img class="card" src="${proof}" alt="${t("p.proof")}">` : had ? `<p class="fine">${t("p.proofok")}</p>` : ""}<p><input class="vh" id="proof" type="file" accept="image/*" aria-describedby="proofh proofe"><label class="btn line" for="proof">${t(proof || had ? "p.proofre" : "p.proofgo")}</label></p><p class="err" id="proofe"></p></div>`;
    main.innerHTML = `<div class="wrap narrow"><p class="step"><a href="#/start">${t("s.h")}</a></p><h1>${t("p.h")}</h1><p class="lead">${t(S.me ? "p.pedit" : "p.p")}</p>
      <form id="pf" novalidate data-lang="${S.lang}" data-who="${esc(S.token || "")}">${text("name", "text", "name", t("p.nameh"))}${text("email", "email", "email", S.me ? t("p.same") : t("p.emailh"), 0, !!S.me)}${text("station", "text", "off")}
      ${radio("age", "p.age", [["20+", "p.a20"], ["18-19", "p.a18"]], t("p.ageh"))}${radio("english", "p.english", [["basic", "p.en0"], ["daily", "p.en1"], ["work", "p.en2"], ["native", "p.en3"]], t("p.englishh"))}${text("languages", "text", "off", "", 1)}${radio("experience", "p.exp", [["none", "p.x1"], ["some", "p.x2"], ["pro", "p.x3"]])}${pf}
      ${multi("camera", "p.camera", ["slr", "photo"].map(k => [k, t("p.cam_" + k)]))}
      ${multi("tours", "p.tours", Object.keys(Core.TOURS).map(k => [k, L(T(k))]))}${multi("times", "p.times", ["wd_day", "wd_night", "we_day", "we_night"].map(k => [k, t("p." + k)]))}
      <div class="field"><label for="note">${t("p.note")} <small>${t("p.opt")}</small></label><textarea id="note" name="note" rows="4" maxlength="600">${esc(d.note)}</textarea></div>
      ${S.me ? "" : one("canWork", "p.work") + one("privacy", "p.priv", `<a class="sub" href="#/privacy">${t("p.privl")}</a>`)}
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="btn">${t(S.me ? "p.upd" : "p.save")}</button>${S.me ? ` <a class="text" href="#/start">${t("ap.n")}</a>` : ""}</form>${S.me ? "" : `<p class="alt"><a href="#/login">${t("gate.have")}</a></p>`}</div>`;
    const f = $("#pf"), read = () => { const x = new FormData(f), o = {}; ["name", "email", "station", "age", "english", "languages", "experience", "note"].forEach(k => o[k] = x.get(k) || ""); o.tours = x.getAll("tours"); o.times = x.getAll("times"); o.camera = x.getAll("camera"); o.canWork = S.me ? true : f.canWork.checked; o.privacy = S.me ? true : f.privacy.checked; o.lang = S.lang; return o; };
    const keep = () => { if (!S.me) store.set("draft", read()); };
    f.oninput = f.onchange = () => { keep(); $("#proofF").hidden = read().experience !== "pro"; };
    // 写真を選んでも、フォームは描き直さない（入力中の内容を残す）
    $("#proof").onchange = async e => { const file = e.target.files[0], who = S.token, n = ++proofN, sb = $("#pf button.btn"); if (!file) return; sb.disabled = true; let v; try { v = await P.shrink(file); } finally { if (n === proofN) sb.disabled = false; } if (n !== proofN || S.token !== who || !$("#proofF")) return; if (!v) { $("#proofe").textContent = t("be.pic"); return; }
      proof = v; $("#proofe").textContent = ""; let im = $("#proofF img.card"); if (!im) { im = document.createElement("img"); im.className = "card"; im.alt = t("p.proof"); $("#proofF .help").after(im); } im.src = v; const ok = $("#proofF p.fine"); if (ok) ok.remove(); $("label[for=proof]").textContent = t("p.proofre"); };
    f.onsubmit = e => { e.preventDefault(); const o = read(), bad = Core.checkProfile(o).bad.filter(k => !(S.me && k === "email"));
      if (o.experience === "pro" && !proof && !had) bad.push("proof");
      $$("[data-k]", f).forEach(b => { const k = b.dataset.k, x = bad.includes(k), er = $("#" + k + "e"); if (er) er.textContent = x ? t("e." + k) : ""; $$("input", b).forEach(i => i.setAttribute("aria-invalid", x)); });
      if (bad.length) { const b = $$("[data-k]", f).find(b => bad.includes(b.dataset.k)); b.scrollIntoView({ block: "center" }); const i = b.querySelector("input"); if (i) i.focus({ preventScroll: true }); return; }
      const pr = o.experience === "pro" ? proof : "";
      busy($("button.btn", f), async () => {
        if (S.me) { const r = await call("update", { profile: o, proof: pr, withMe: 1 }); if (!r.ok) return toast(errText(r.error)); proof = ""; await sync(r); location.hash = "#/start"; toast(t("p.updok")); return; }
        await askCode(o.email, false, code => call("register", { profile: o, website: f.website.value, code, proof: pr, withMe: 1 }), r => { proof = ""; return t(r.data.exists ? "p.exists" : "p.ok"); }, "#/video");
      }); };
  }
  // 白は細いふちで見えるようにし、ゴールドは茶色がかった金色にして、プラチナ（銀色）と見分けられるようにする
  const RC = { "白": "#ffffff", "緑": "#3f8f5f", "ゴールド": "#a8823a", "プラチナ": "#c3c8cf", "ブラック": "#1f1c19" }, RE = { "白": "White", "緑": "Green", "ゴールド": "Gold", "プラチナ": "Platinum", "ブラック": "Black", "青": "Blue", "銀": "Silver", "黒": "Black", "金": "Gold" };
  const rankName = r => S.lang === "ja" ? r : RE[r] || r; // 青・銀・黒・金は、12/22 より前に署名した契約書に書いてある名前

  /* ---------- そのほか ---------- */
  function operator() { const o = CONFIG.OPERATOR, v = x => x ? esc(x) : `<em>${t("op.todo")}</em>`; return `<h2>${t("op.h")}</h2><dl class="facts"><div><dt>${t("op.name")}</dt><dd>${v(o.name)}</dd></div><div><dt>${t("op.rep")}</dt><dd>${v(o.rep)}</dd></div><div><dt>${t("op.addr")}</dt><dd>${v(o.address)}</dd></div><div><dt>${t("op.mail")}</dt><dd>${mail()}</dd></div></dl>`; }
  function pageAbout() {
    main.innerHTML = `<div class="wrap narrow"><h1>${t("a.h")}</h1><p class="lead">${t("a.p")}</p><p class="note">${t("a.few")}</p>
      <h2>${t("a.rank")}</h2><p>${t("a.rankp")}</p><ul class="ranks">${t("a.r").map(r => `<li><i style="background:${RC[r[0]]}"></i><b>${rankName(r[0])}</b><span>${r[1]}</span><strong>${r[2]}<small>${t("a.yen")}</small></strong></li>`).join("")}</ul>
      <h2>${t("a.plus")}</h2><dl class="plus">${t("a.pl").map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("")}</dl><p class="fine">${t("a.ex")}</p>
      <h2>${t("a.steps")}</h2><ol class="steps">${t("a.s").map(r => `<li><b>${r[0]}</b><span>${r[1]}</span></li>`).join("")}</ol>
      <h2>${t("a.faq")}</h2>${t("a.q").map(r => `<details><summary>${r[0]}</summary><p>${r[1]}</p></details>`).join("")}<p><a href="#faq">${t("a.more")}</a></p>${operator()}<p class="acts left"><a class="btn" href="#/start">${t(P.step() === "ok" ? "s.see" : "s.begin")}</a></p></div>`;
  }
  function pagePrivacy() { main.innerHTML = `<div class="wrap narrow"><h1>${t("pr.h")}</h1><ul class="dots">${t("pr.b").map(x => `<li>${x}</li>`).join("")}</ul>${operator()}</div>`; }
  function pageLogin() {
    main.innerHTML = `<div class="wrap narrow"><h1>${t("login.h")}</h1><p class="lead">${t("login.p")}</p><form id="lf" novalidate><div class="field"><label for="le">${t("p.email")}</label><input id="le" type="email" autocomplete="email" aria-describedby="lee"><p class="err" id="lee"></p></div><button class="btn">${t("login.go")}</button></form></div>`;
    $("#lf").onsubmit = e => { e.preventDefault(); const v = $("#le").value.trim(), bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); $("#lee").textContent = bad ? t("e.email") : ""; $("#le").setAttribute("aria-invalid", bad); if (bad) return $("#le").focus(); busy($("button", e.target), async () => { await askCode(v, true, code => call("login", { email: v, code, withMe: 1 }), () => t("login.in")); }); };
  }

  /* ---------- 契約書（電子契約） ---------- */
  async function loadContract() {
    const at = gen; if (ctBusy === at) return; ctBusy = at;
    const r = await call("contract", { ua: navigator.userAgent }); if (ctBusy === at) ctBusy = null;
    if (gen !== at) return;
    const was = ct; if (was && !r.ok) return; // もう出ている契約書は、読み直しに失敗しても消さない
    ct = r.ok ? r.data : { status: "error" }; keepDone();
    ctKey();
    if (r.ok && ct.status === "signed" && S.me && S.me.contract !== "署名済み") await refresh();
    if (was && was.status === ct.status && was.id === ct.id && was.contractHash === ct.contractHash) return; // 中身が同じなら描き直さない（入力や読んでいる場所を動かさない）
    if (location.hash === "#/contract" && !dlg.open) route(true);
  }
  // 契約書が出し直されていたら、前の契約書への同意・署名は使わない。契約書を入れたら、いつも呼ぶ
  const ctKey = () => { if (!ct || !ct.contractHash) return; const k = ct.id + ct.contractHash; if (cf.key && cf.key !== k) { [1, 2, 3, 4].forEach(n => cf["c" + n] = false); ink = []; } cf.key = k; };
  // 署名した日と番号だけ覚えておき、次に開いたときにすぐ出す
  const keepDone = () => { if (S.token && ct && ct.status === "signed") store.set("ctdone", { token: S.token, id: ct.id, signedAt: ct.signedAt, mailOk: ct.mailOk }); };
  const readable = c => !!c && (c.status === "sent" || c.status === "viewed");
  // 契約書のページを開いたとき。前に読んだ契約書があれば先に出し、裏で新しいものと比べる
  function openContract() {
    if (!ct && S.me && S.me.contract === "署名済み") { const c = store.get("ctdone"); if (c && c.token === S.token) ct = { status: "signed", id: c.id, signedAt: c.signedAt, mailOk: c.mailOk }; }
    if (ct && ct.status === "signed") { ct.fresh = false; return; }
    if (readable(ct)) { setTimeout(loadContract, 0); return; }
    ct = null;
  }
  function pageContract() {
    const say = (h, p, extra) => { main.innerHTML = `<div class="wrap narrow"><h1>${t(h)}</h1><p class="lead">${p}</p>${extra || ""}</div>`; };
    const load = `<div class="wrap narrow"><h1>${t("ct.h")}</h1><div class="empty"><p role="status">${t("ct.load")}</p></div></div>`;
    if (!S.token) return say("ct.login", t("ct.loginp"), `<p class="acts left"><a class="btn" href="#/login">${t("login.h")}</a></p>`);
    if (!S.me) { if (!route.ready) { main.innerHTML = load; return; } say("ct.h", t("err.busy"), `<button type="button" class="btn line" id="retry">${t("retry")}</button>`); return bindPick(); }
    if (!ct) { main.innerHTML = load; loadContract(); return; }
    if (ct.status === "error" || ct.status === "unsure") { const un = ct.status === "unsure"; say(un ? "ct.unsure" : "ct.h", t(un ? "ct.unsurep" : "err.busy"), `<p class="acts left"><button type="button" class="btn line" id="again">${t(un ? "ct.check" : "retry")}</button></p>`); $("#again").onclick = () => { ct = null; route(true); }; return; }
    if (ct.status === "none") return say("ct.none", t("ct.nonep"));
    if (ct.status === "signed") return say("ct.done", t(ct.mailOk === false ? "ct.mailng" : ct.fresh ? "ct.donep" : "ct.signedp"), (ct.id ? `<dl class="facts"><div><dt>${t("ct.no")}</dt><dd>${esc(ct.id)}</dd></div><div><dt>${t("ct.at")}</dt><dd>${esc(ct.signedAt)}</dd></div></dl>` : "") + (lineBtn() ? lineBox() + `<h2>${t("ct.next")}</h2>` : "") + `<p class="acts left"><a class="btn" href="#/${S.me.step === "payout" ? "payout" : S.me.step === "ok" ? "jobs" : "start"}">${t(S.me.step === "payout" ? "s.go.payout" : S.me.step === "ok" ? "ct.jobs" : "s.see")}</a></p>`);
    if (ct.status !== "sent" && ct.status !== "viewed") return say("ct.stop", t("ct.stopp", { mail: mail() }));
    const dl = cf.doc || S.lang, v = k => esc(cf[k] != null ? cf[k] : k === "nameKanji" ? S.me.profile.name : "");
    const text = (k, type, ac, help, opt, attr) => `<div class="field" data-k="${k}"><label for="${k}">${t("ct." + k)}${opt ? ` <small>${t("p.opt")}</small>` : ""}</label>${help ? `<p class="help" id="${k}h">${help}</p>` : ""}<input id="${k}" name="${k}" type="${type}" autocomplete="${ac}" value="${v(k)}" ${attr || 'maxlength="200"'} aria-describedby="${help ? k + "h " : ""}${k}e"><p class="err" id="${k}e"></p></div>`;
    main.innerHTML = `<div class="wrap narrow contract"><h1>${t("ct.h")}</h1><p class="lead">${t("ct.lead")}</p>
      <dl class="facts"><div><dt>${t("ct.no")}</dt><dd>${esc(ct.id)}</dd></div><div><dt>${t("ct.ver")}</dt><dd>${esc(S.lang === "en" && ct.label_en || ct.label)}</dd></div><div><dt>${t("ct.rank")}</dt><dd>${esc(rankName(ct.startRank) || ct.startRank)}</dd></div></dl>
      <p><button type="button" class="text" id="toSign">${t("ct.toSign")}</button></p>
      <div class="doctabs" role="group">${["ja", "en"].map(l => `<button type="button" data-d="${l}" aria-pressed="${l === dl}" lang="${l}">${t("ct." + l)}</button>`).join("")}</div>
      <article class="doc" lang="${dl}">${dl === "en" && t("ct.ennote") ? `<p class="fine">${t("ct.ennote")}</p>` : ""}${dl === "en" ? ct.en_html : ct.ja_html}</article>
      <form id="sf" novalidate><h2 id="signAt" tabindex="-1">${t("ct.info")}</h2>
      ${text("nameKanji", "text", "name", "", 0, 'maxlength="60"')}${text("nameRoman", "text", "off", "", 0, 'maxlength="80"')}${text("birthday", "date", "bday", t("ct.birthdayh"), 0, " ")}${text("address", "text", "street-address")}${text("phone", "tel", "tel", "", 0, 'maxlength="30"')}
      <p class="fine">${t("ct.bank")}</p>
      <h2>${t("ct.agree")}</h2><fieldset class="field" data-k="checks"><legend class="vh">${t("ct.agree")}</legend><div class="one">${[1, 2, 3, 4].map(n => `<label><input type="checkbox" name="c${n}"${cf["c" + n] ? " checked" : ""} aria-describedby="checkse"><span>${t("ct.c" + n)}</span></label>`).join("")}</div><p class="err" id="checkse"></p></fieldset>
      <h2>${t("ct.sign")}</h2><div class="field" data-k="pad"><p class="help">${t("ct.signh")}<span class="turn">${t("ct.turn")}</span></p><button type="button" class="pad" id="padOpen" aria-describedby="pade"><canvas id="pad" width="900" height="300" role="img" aria-label="${t("ct.sign")}"></canvas><span id="padLabel"></span></button><p class="err" id="pade"></p></div>
      <p class="err" id="se" role="alert"></p><button class="btn" id="go">${t("ct.go")}</button><p class="fine" id="wait" role="status"></p></form>
      <details id="qd"><summary>${t("ct.q")}</summary><p>${t("ct.qp")}</p><form id="qf" novalidate><div class="field"><label for="q">${t("ct.ql")}</label><textarea id="q" rows="4" maxlength="1000" aria-describedby="qe">${esc(cf.q)}</textarea><p class="err" id="qe"></p></div><button class="btn line">${t("ct.qgo")}</button></form></details></div>`;
    const f = $("#sf"), read = () => { ["nameKanji", "nameRoman", "birthday", "address", "phone"].forEach(k => cf[k] = f[k].value.trim()); [1, 2, 3, 4].forEach(n => cf["c" + n] = f["c" + n].checked); };
    f.oninput = f.onchange = read; $("#q").oninput = e => cf.q = e.target.value;
    $$("[data-d]").forEach(b => b.onclick = () => { cf.doc = b.dataset.d; const y = scrollY; route(true); scrollTo(0, y); $(`[data-d="${cf.doc}"]`).focus({ preventScroll: true }); });
    $("#toSign").onclick = () => { $("#signAt").scrollIntoView(); $("#signAt").focus({ preventScroll: true }); };
    setPad();
    f.onsubmit = e => { e.preventDefault(); read();
      const phone = cf.phone.normalize("NFKC"), b = cf.birthday, old = new Date(Date.now() + 9 * 3600e3); old.setUTCFullYear(old.getUTCFullYear() - 18);
      const bad = { nameKanji: !cf.nameKanji, nameRoman: !/^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F .'\-]*$/.test(cf.nameRoman), birthday: !/^(19|20)\d\d-\d\d-\d\d$/.test(b) || b > old.toISOString().slice(0, 10), address: !cf.address, phone: !/^[0-9+\-() ]{8,30}$/.test(phone) || phone.replace(/\D/g, "").length < 9, checks: ![1, 2, 3, 4].every(n => cf["c" + n]), pad: ink.flat().length < 12 };
      $("#se").textContent = "";
      $$("[data-k]", f).forEach(x => { const k = x.dataset.k; if (!(k in bad)) return; $("#" + k + "e").textContent = bad[k] ? t("ce." + k) : ""; $$("input", x).forEach(i => i.setAttribute("aria-invalid", k === "checks" ? bad[k] && !i.checked : bad[k])); });
      const first = $$("[data-k]", f).find(x => bad[x.dataset.k]);
      if (first) { const i = $("input:not(:checked)", first) || $("input,#padOpen", first); i ? i.focus() : first.scrollIntoView({ block: "center" }); return; }
      busy($("#go"), async () => {
        $("#wait").textContent = t("ct.wait"); $$("input,button,textarea", main).forEach(x => x.disabled = true); $("#lang").disabled = true;
        const r = await call("sign", { withMe: 1, ua: navigator.userAgent, shownHash: ct.contractHash, signature: $("#pad").toDataURL("image/png"), form: { nameKanji: cf.nameKanji, nameRoman: cf.nameRoman, birthday: b, address: cf.address, phone, strokes: ink.flat().slice(0, 5000), agreeContract: cf.c1, agreeNotEmployment: cf.c2, agreeWorkPermit: cf.c3, agreePrivacy: cf.c4 } });
        $("#lang").disabled = false; if (r.error === "stale") return;
        let done = r.ok ? { status: "signed", fresh: true, ...r.data } : null;
        // 返事が届かなくても、署名は終わっていることがある。もう一度署名させる前に確かめる
        if (!done && S.token && (r.error === "busy" || r.error === "cs_signed")) { const c = await call("contract", { ua: navigator.userAgent }); if (c.error === "stale") return; if (c.ok && c.data.status === "signed") done = c.data; else if (!c.ok && S.token) { ct = { status: "unsure" }; if (location.hash === "#/contract") { route(true); scrollTo(0, 0); } return; } }
        if (done) { cf = {}; ink = []; ct = done; keepDone(); await sync(r); if (location.hash === "#/contract") { route(true); scrollTo(0, 0); main.focus({ preventScroll: true }); } else route(true); return; }
        if (!$("#sf")) return; // 署名の途中で別のページへ移った
        $$("input,button,textarea", main).forEach(x => x.disabled = false); $("#wait").textContent = ""; $("#se").textContent = errText(r.error); $("#se").scrollIntoView({ block: "center" });
      }); };
    $("#qf").onsubmit = e => { e.preventDefault(); const q = $("#q").value.trim(); $("#qe").textContent = q ? "" : t("ct.qe"); if (!q) return $("#q").focus();
      busy($("button", e.target), async () => { const r = await call("askContract", { message: q, ua: navigator.userAgent }); if (r.error === "stale") return; if (r.ok) { cf.q = ""; const i = $("#q"); if (i) i.value = ""; } toast(r.ok ? t("ct.qok") : errText(r.error)); }); };
  }
  function setPad() {
    const show = () => { const cv = $("#pad"); if (!cv) return; SignPad.draw(cv, ink); $("#padOpen").classList.toggle("done", !!ink.length); $("#padLabel").textContent = t(ink.length ? "ct.padRedo" : "ct.padStart"); };
    $("#padOpen").onclick = async () => {
      const id = ct.id, s = await SignPad.open({ title: t("ct.sign"), turn: t("ct.turn"), hint: t("ct.padHint"), clear: t("ct.clear"), close: t("ct.padClose"), ok: t("ct.padOk"), empty: t("ct.padEmpty"), sideways: t("ct.padSideways"), upright: t("ct.padUpright"), across: t("ct.padAcross") });
      if (!s || ct.id !== id) return; // 開いているあいだに契約書が出し直されたら、使わない
      ink = s; const e = $("#pade"); if (e) e.textContent = ""; show();
    };
    show();
  }

  // メールに届いた6けたの番号を入れてもらう。登録とログインの両方で使う
  let asking = false;
  async function askCode(email, login, send, done, next) {
    if (asking) return; asking = true; const had = S.token; let r;
    try { r = await call("code", { email, login, lang: S.lang }); } finally { asking = false; }
    if (S.token !== had || r.error === "stale") return; // 待っているあいだにログインが終わっていたら、番号はもう聞かない
    if (!r.ok) return toast(errText(r.error));
    dialog(`<h2 id="dlgH">${t("c.h")}</h2><p>${t(login ? "c.pl" : "c.p", { mail: "<b>" + esc(email) + "</b>" })}</p>${API.demo ? `<p class="note">${t("c.demo")}</p>` : ""}<form id="cf" novalidate><div class="field"><label for="cc">${t("c.l")}</label><input id="cc" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-describedby="cce"><p class="err" id="cce" role="alert"></p></div><div class="acts"><button type="button" class="btn line" data-x>${t("ap.n")}</button><button class="btn">${t("c.go")}</button></div></form>`, d => {
      $("#cf", d).onsubmit = e => { e.preventDefault(); const i = $("#cc", d), code = i.value.normalize("NFKC").replace(/\D/g, ""); $("#cce", d).textContent = "";
        if (code.length !== 6) { $("#cce", d).textContent = t("c.six"); return i.focus(); }
        busy($("button.btn:not([data-x])", d), async () => {
          const x = await send(code);
          if (!x.ok) { $("#cce", d).textContent = errText(x.error); return i.focus(); }
          logout(); S.slots = null; S.token = x.data.token; store.set("token", S.token); // 前の人の情報と入力の途中を、先に全部消す
          // 前の画面のボタンをもう一度押せないようにしてから、自分の情報を読む（番号が2回出るのを防ぐ）
          main.innerHTML = `<div class="wrap narrow"><div class="empty"><p role="status">${t("load")}</p></div></div>`; await sync(x);
          if (dlg.open) dlg.close(); location.hash = S.back || (S.me && S.me.step === "video" && next) || (S.me && (S.me.step !== "ok" || !S.me.shift || !S.me.shift.days) ? "#/start" : "#/jobs"); toast(done(x)); }); }; });
  }

  const P = makeSteps({ profileFacts: () => profileFacts(), logout: () => logout(), joined: () => toManual(), line: main1 => lineBox(main1 ? "main" : "sub"), sync, contract: v => { if (v && !ct) { ct = v; ctKey(); } return readable(ct) ? ct : null; }, $, $$, S, RC, rankName, t, esc, call, refresh, route, busy, toast, errText, dialog, main, money, day, span, T, L, mail, close: () => dlg.close(), open: () => dlg.open, ready: () => route.ready });
  const H = makeHelp({ S, esc, call, busy, main });
  const M = makeManual({ S, store, t, esc, call, main, errText });
  const lineBtn = main1 => S.me && /^https:\/\//.test(S.me.line) ? `<a class="btn${main1 ? "" : " line"}" href="${esc(S.me.line)}" >${t("n.line")}</a>` : ""; // URL は、署名が確かめられた人にだけ受け口から届く
  // 同じ画面で開く。別のタブにすると、iPhone で LINE が開かないことがある。開けない人のために ID も見せる
  const lineBox = step => { const b = lineBtn(step === "main"), id = b && (decodeURIComponent(S.me.line).match(/@[a-z0-9]+/i) || [""])[0]; return b ? `${step ? `<p><strong>${t("n.lineh")}</strong></p>` : `<h2>${t("n.lineh")}</h2>`}<p>${t("n.linep")}</p><p class="acts left">${b}</p>${id ? `<p class="fine">${t("n.lineid", { id: "<b>" + esc(id) + "</b>" })}</p>` : ""}` : ""; };
  const toManual = () => S.me && S.me.status === "登録済み" && S.me.contract === "署名済み" ? `<p class="tomn"><a href="#/manual">${t("mn.h")}</a><span>${t("mn.sub")}</span></p>` : "";
  const jobsTop = () => { pageJobs(""); H.add(); }; // よくある質問とお問い合わせは、案件の一覧の下に出す
  async function route(stay) {
    const h = location.hash.replace(/^#\/?/, "").split("/");
    if (h[0] === "main") return;
    if (dlg.open) dlg.close();
    const jump = ["faq", "contact", "tours"].includes(h[0]) ? h[0] : "", back = H.hold(), p = jump ? "jobs" : h[0] || "jobs"; if (p === "admin" && stay !== true) P.leaveAdmin(); if (p !== "profile") S.edit = false; if (p === "contract" && stay !== true) openContract();
    if (["contract", "payout", "manual"].includes(p) && !S.token) S.back = "#/" + p; else if (p !== "login") S.back = null; // 契約書を読みに来た人は、ログインしたら契約書へ戻す
    shell(p === "job" ? "jobs" : p);
    const pages = { jobs: () => h[1] === "next" || h[1] === "past" ? pageJobs(h[1]) : jobsTop(), job: () => pageJob(h[1]), start: P.pageStart, video: P.pageVideo, payout: P.pagePayout, pay: P.pagePay, admin: P.pageAdmin, profile: () => { const f = $("#pf"); if (stay === true && f && f.dataset.lang === S.lang && f.dataset.who === (S.token || "") && (!S.token || S.me)) return; pageProfile(); }, news: P.pageStart, about: pageAbout, privacy: pagePrivacy, contract: pageContract, login: pageLogin, manual: () => M.page(stay) };
    (Object.prototype.hasOwnProperty.call(pages, p) ? pages[p] : jobsTop)();
    const h1 = $("h1", main); document.title = (h1 && p !== "jobs" ? h1.textContent : t("jobs.h")) + "｜Okaeri Trip";
    if (!jump) H.leave(); if (stay === true) back(); else if (jump) H.jump(jump); else { scrollTo(0, 0); if (route.ran) main.focus({ preventScroll: true }); } route.ran = true;
    // 運営が決めた結果をすぐ見られるよう、開くたびに読み直す
    if (stay !== true && route.ready && S.token && (["news", "start", "pay"].includes(p) || (p === "jobs" && P.step() !== "ok") || h[1] === "next" || h[1] === "past")) { const at = location.hash; const old = JSON.stringify([S.me, S.slots, S.err]); await refresh(); if (location.hash === at && !dlg.open && JSON.stringify([S.me, S.slots, S.err]) !== old) route(true); }
  }
  $("#skip").onclick = e => { e.preventDefault(); main.focus(); };
  $("#lang").onclick = () => { S.lang = S.lang === "ja" ? "en" : "ja"; store.set("lang", S.lang); route(true); };
  addEventListener("hashchange", () => route());
  // 別のタブでログアウトしたら、このタブもそろえる
  addEventListener("storage", e => { if (e.key === "og_token" && S.token && !e.newValue) { logout(); route(); } });
  (async () => { route(); await refresh(); route.ready = true; route(true); })();
})();
