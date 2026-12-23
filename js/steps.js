/* 登録の進み具合・動画を送る・口座・報酬のページと、運営の画面。app.js から道具（o）を受け取って動く */
window.makeSteps = function (o) {
  "use strict";
  const { $, $$, S, t, esc, call, refresh, sync, route, busy, toast, errText, dialog, main, money, day, span, T, L, mail } = o;
  const ja = () => S.lang === "ja";

  /* ---------- 進み具合 ---------- */
  const step = () => S.me ? S.me.step : "new";
  const AT = { "new": 0, video: 1, review: 1, contract: 2, payout: 3, check: 3, ok: 5, no: 1 };
  const LINK = { "new": "#/profile", video: "#/video", contract: "#/contract", payout: "#/payout" };
  const KEYS = ["profile", "video", "contract", "payout", "line", "jobs"], opened = new Set(); // 開いている段。描き直しても閉じないように覚えておく
  const applied = () => S.me ? S.me.apps.filter(a => a.status !== "取り消し") : [];
  // 段をタップしたときに広がる中身。入れたもの・送ったものを、あとから見て直せる
  function more(k) {
    const m = S.me; if (!m) return "";
    if (k === "profile") return `${o.profileFacts()}<p class="acts left"><a class="btn line" href="#/profile">${t("s.pedit")}</a></p>`;
    if (k === "video") {
      if (!m.video) return "";
      const v = m.video === "file" ? `<div class="vbox" id="vbox">${vurl ? `<video src="${vurl}" controls playsinline preload="metadata"></video>` : `<button type="button" class="btn line" id="vplay">${t("s.vplay")}</button><p class="fine" id="vst" role="status"></p>`}</div>`
        : m.video === "sent" ? `<p>${t("v.got")}</p>` : `<p>${t("s.vlink")}<br><a href="${esc(m.video)}" target="_blank" rel="noopener noreferrer">${esc(m.video)}</a></p>`;
      return v + (step() === "review" ? `<p class="fine">${t("s.vhow")}</p>` : "");
    }
    if (k === "contract") {
      if (m.contract === "署名済み") return `<p>${t("s.ctpdf")}</p><p><a href="#/contract">${t("s.ctopen")}</a></p>`;
      if (m.contract === "署名待ち") return `<div class="docbox" id="docbox" tabindex="0" aria-label="${t("s.contract")}"><p class="fine">${t("load")}</p></div><p class="acts left"><button type="button" class="btn line" id="docfull">${t("s.ctfull")}</button></p>`;
      return "";
    }
    if (k === "payout") {
      const p = m.payout; if (!p) return "";
      return `<dl class="facts">${[["b.bank", p.text], ["b.number", "••••" + p.last], ["b.holder", p.holder]].map(r => `<div><dt>${t(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join("")}</dl><p><a href="#/payout">${t("s.bedit")}</a></p>`;
    }
    if (k === "jobs") {
      const a = applied().sort((x, y) => (y.date + y.start).localeCompare(x.date + x.start));
      if (!a.length) return "";
      return `<h3>${t("s.hist")}</h3><ul class="hist">${a.map(x => `<li><span>${day(x.date, "y")} ${esc(span(x))}</span><b>${esc(L(T(x.tour)))}</b><em>${x.off ? t("y.off") : t("st." + x.status)}</em></li>`).join("")}</ul><p><a href="#/jobs/next">${t("s.histall")}</a></p>`;
    }
    return "";
  }
  // LINE のフォームまで終わったか。運営が答えを照らし合わせた人か、本人が「終わった」を押した人（この端末に覚える）
  const lineKey = () => "og_line_" + ((S.me && S.me.refCode) || "");
  const lineDone = () => { if (!S.me) return false; if (S.me.lineOk) return true; try { return !!localStorage.getItem(lineKey()); } catch (e) { return lineMem === lineKey(); } }; let lineMem = "";
  const allDone = () => step() === "ok" && lineDone() && !!(S.me.shift && S.me.shift.days > 0);
  // LINE は、署名が終わった人にだけ開く。口座の確認を待つあいだも進められる
  function lineStep(i) {
    const box = o.line(step() !== "payout" && !lineDone()), st = !box ? "lock" : lineDone() ? "done" : "now";
    const head = `<i aria-hidden="true">${st === "done" ? "✓" : i + 1}</i><div><b>${t("s.line")}</b>${st === "now" ? "" : `<span>${t(st === "done" ? "s.linedone" : S.me && S.me.contract === "署名済み" ? "s.linewait" : "s.lock.line")}</span>`}</div>`;
    if (st === "done") return `<li class="done"><details data-k="line"${opened.has("line") ? " open" : ""}><summary>${head}</summary><div class="more">${box}</div></details></li>`;
    return `<li class="${st}"${st === "now" ? ' aria-current="step"' : ""}><div class="row">${head}</div>${st === "now" ? `<div class="more">${box}<p class="acts left"><button type="button" class="btn line" id="linemark">${t("s.linemark")}</button></p></div>` : ""}</li>`;
  }
  function list() {
    const at = AT[step()];
    return `<ol class="prog">${KEYS.map((k, i) => {
      if (k === "line") return lineStep(i);
      let st = i < at ? "done" : i > at ? "lock" : "now"; const sh = (S.me && S.me.shift) || {}, url = /^https:\/\//.test(sh.url) ? sh.url : ""; if (k === "jobs" && st === "now" && url && sh.days > 0) st = "done"; // 1日でもシフトが入ったら終わり
      const ready = k === "contract" && S.me && S.me.contract !== "署名待ち";
      const now = { review: "s.review", check: "s.check", no: "s.no" }[step()] || (ready ? "s.ctwait" : k === "jobs" && !url ? (sh.off ? "s.shoff" : "s.shwait") : "");
      const text = st === "done" ? t(k === "jobs" ? "s.applied" : "s.done") : st === "lock" ? t("s.lock." + k) : now ? t(now) : t("s.now." + k);
      const go = k === "jobs" && url && st !== "lock" ? `<a class="${st === "now" ? "btn" : "go2"}" href="${esc(url)}&from=guide">${t(st === "now" ? "s.go.jobs" : "s.shre")}</a>` : st === "now" && !now ? `<a class="btn" href="${LINK[step()]}">${t("s.go." + k)}</a>` : st === "now" && step() === "review" ? `<a class="go2" href="#/video">${t("s.again")}</a>` : "";
      const head = `<i aria-hidden="true">${st === "done" ? "✓" : i + 1}</i><div><b>${t("s." + k)}</b><span>${text}</span></div>`, body = st === "lock" ? "" : more(k);
      return `<li class="${st}"${st === "now" ? ' aria-current="step"' : ""}>${body ? `<details data-k="${k}"${opened.has(k) ? " open" : ""}><summary>${head}</summary><div class="more">${body}</div></details>` : `<div class="row">${head}</div>`}${go ? `<div class="act">${go}</div>` : ""}</li>`; }).join("")}</ol>`;
  }
  // 動画を分けて受け取る。はじめの1つで大きさを知り、残りは3つずつ同時に読む。途切れた所は1回だけ読み直す
  async function pull(get, live, tell) {
    const parts = [], put = d => { const bin = atob(d.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    const one = async at => { let r = await get(at); if (!r.ok && r.error === "busy" && live()) r = await get(at); return r; };
    const a = await one(0); if (!a.ok || !live() || !(a.data.next > 0)) return null;
    const size = a.data.size, step = a.data.next, todo = []; parts[0] = put(a.data); let got = step, bad = false; tell(Math.min(100, Math.round(got / size * 100)));
    for (let at = step; at < size; at += step) todo.push(at);
    await Promise.all([1, 2, 3].map(async () => { while (todo.length && !bad) { const at = todo.shift(), r = await one(at); if (!live() || !r.ok || r.data.next !== Math.min(size, at + step)) { bad = true; return; } parts[at / step] = put(r.data); got += r.data.next - at; tell(Math.min(100, Math.round(got / size * 100))); } }));
    return bad ? null : new Blob(parts, { type: a.data.type || "video/mp4" });
  }
  // 送った動画は、本人がこのサイトから見られる。ドライブから少しずつ受け取って、この画面の中だけで再生する
  let vurl = "", vbusy = false;
  async function playVideo() {
    if (vbusy) return; vbusy = true; const st = () => $("#vst"), who = S.token;
    try {
      if (API.demo) { if (!API.demoVideo) { if (st()) st().textContent = t("s.vdemo"); return; } vurl = API.demoVideo; }
      else {
        const b = await pull(at => call("videoGet", { offset: at }), () => S.token === who, p => { if (st()) st().textContent = t("s.vload", { p }); });
        if (S.token !== who) return; if (!b) { if (st()) st().textContent = t("s.vng"); return; }
        vurl = URL.createObjectURL(b);
      }
      const b = $("#vbox"); if (b) { b.innerHTML = `<video src="${vurl}" controls playsinline preload="metadata"></video>`; const v = $("video", b); if (v) { v.focus(); v.play().catch(() => {}); } }
    } finally { vbusy = false; }
  }
  let doc = null; // 署名を待っている契約書の文。開いたときに読む
  async function loadDoc() {
    const box = $("#docbox"); if (!box) return;
    const who = S.token; // 読んでいるあいだにログアウトした人の契約書は、残さない
    if (!doc) doc = o.contract(); // 契約書のページで読んだものがあれば、それを使う
    if (!doc) { const r = await call("contract", { ua: navigator.userAgent }); if (S.token !== who) return; if (!r.ok || !r.data.ja_html) { const b = $("#docbox"); if (b) b.innerHTML = `<p class="fine">${t("err.busy")}</p>`; return; } doc = r.data; o.contract(doc); }
    const html = S.lang === "en" && doc.en_html ? doc.en_html : doc.ja_html, b = $("#docbox"); if (b) { b.lang = S.lang; b.innerHTML = html; }
    const f = o.open() && document.querySelector("dialog.wide .doc"); if (f) f.innerHTML = html; // 大きな画面を先に開いた人にも出す
  }
  function bindList() {
    $$(".prog details").forEach(d => d.ontoggle = () => { const k = d.dataset.k; d.open ? opened.add(k) : opened.delete(k); if (d.open && k === "contract") loadDoc(); });
    if ($("#docbox") && opened.has("contract")) loadDoc();
    const lm = $("#linemark"); if (lm) lm.onclick = () => { lineMem = lineKey(); try { localStorage.setItem(lineKey(), "1"); } catch (e) {} route(true); toast(t("s.lineok")); };
    const pl = $("#vplay"); if (pl) pl.onclick = () => busy(pl, playVideo);
    const f = $("#docfull"); if (f) f.onclick = () => dialog(`<div class="full"><h2 id="dlgH">${t("s.contract")}</h2><div class="doc" lang="${S.lang}">${doc ? (S.lang === "en" && doc.en_html ? doc.en_html : doc.ja_html) : `<p>${t("load")}</p>`}</div><div class="acts"><button type="button" class="btn line" data-x>${t("ct.padClose")}</button><a class="btn" href="#/contract">${t("s.ctsign")}</a></div></div>`, d => { d.classList.add("wide"); d.addEventListener("close", () => d.classList.remove("wide"), { once: true }); });
  }
  function pageStart() {
    const me = S.me;
    if (location.hash === "#/start/saved") { history.replaceState(null, "", "#/start"); toast(t("s.shsaved")); } // シフトのページで保存して戻ってきたとき
    main.innerHTML = `<div class="wrap narrow"><h1>${t("s.h")}</h1><p class="lead">${t(allDone() ? "s.pok" : "s.p")}</p>${list()}${o.joined()}
      <h2>${t("n.contact")}</h2><p>${t("n.contactp")}<br>${mail()}</p>${me ? `<p class="acts left"><button type="button" class="text" id="out">${t("p.out")}</button></p>` : `<p class="alt"><a href="#/login">${t("gate.have")}</a></p>`}</div>`;
    bindList();
    const out = $("#out"); if (out) out.onclick = () => { o.logout(); location.hash = "#/jobs"; toast(t("p.outok")); };
  }
  // まだ開かないページに来た人に、いま何をすればよいかを見せる
  const locked = h => { main.innerHTML = `<div class="wrap narrow"><h1>${t(h)}</h1><p class="lead">${t("s.p")}</p>${list()}</div>`; bindList(); };
  function wait() { // ログイン中なのに、自分の情報がまだ届いていない
    main.innerHTML = o.ready() ? `<div class="wrap narrow"><div class="empty"><p>${t("err.busy")}</p><button type="button" class="btn line" id="retry">${t("retry")}</button></div></div>` : `<div class="wrap narrow"><div class="empty"><p>${t("load")}</p></div></div>`;
    const b = $("#retry"); if (b) b.onclick = () => busy(b, async () => { await refresh(); route(true); });
  }

  /* ---------- 動画を送る。別のページを見ていても続く ---------- */
  let up = null; // {file,url,sent,state:ready|send|stop|done}
  const mb = n => Math.max(0.1, Math.round(n / 104857.6) / 10);
  const typeOf = f => /^video\//.test(f.type) ? f.type : ({ mov: "video/quicktime", mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm" })[(f.name.split(".").pop() || "").toLowerCase()] || "";
  const b64 = blob => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ng; r.readAsDataURL(blob); });
  const nap = n => new Promise(r => setTimeout(r, n));
  function dropVideo() { if (up && up.xhr) up.xhr.abort(); if (up && up.url) URL.revokeObjectURL(up.url); up = null; }
  addEventListener("beforeunload", e => { if (up && up.state === "send") { e.preventDefault(); e.returnValue = ""; } });
  function paint() {
    const b = $("#bar"); if (!b || !up) return;
    const p = Math.round(up.sent / up.file.size * 100); $("#barin").style.width = p + "%"; b.setAttribute("aria-valuenow", p);
    $("#upt").textContent = up.state === "send" ? (p >= 100 ? t("v.fin") : t("v.sending", { p }) + t("v.of", { a: mb(up.sent || 1), b: mb(up.file.size) })) : "";
  }
  // 送っているあいだに画面が暗くなって止まらないようにする（使えない端末では、何もしない）
  let lamp = null; const awake = async on => { try { if (on) { if (!lamp || lamp.released) lamp = await navigator.wakeLock.request("screen"); } else if (lamp) { const l = lamp; lamp = null; await l.release(); } } catch (e) {} };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && up && up.state === "send") awake(true); });
  // 端末からドライブへ、残りを1回で送る。戻り値は HTTP の番号（0 は途切れた）
  const shoot = (me, url) => new Promise(ok => {
    const x = me.xhr = new XMLHttpRequest(), from = me.sent, size = me.file.size; let last = Date.now();
    const end = c => { clearInterval(watch); me.xhr = null; ok(c); }, watch = setInterval(() => { if (Date.now() - last > 60000) x.abort(); }, 5000); // 1分進まなければ、つなぎ直す
    x.open("PUT", url); if (from) x.setRequestHeader("Content-Range", `bytes ${from}-${size - 1}/${size}`);
    x.upload.onprogress = e => { last = Date.now(); if (e.loaded > 0) me.moved = true; if (up === me) { me.sent = Math.min(size, from + e.loaded); paint(); } };
    x.onload = () => end(x.status); x.onerror = x.onabort = () => end(0); x.send(from ? me.file.slice(from) : me.file);
  });
  // true＝終わった、"plain"＝この端末では直接送れない、ほか＝止まった理由
  async function direct(me, go) {
    for (let miss = 0; ;) {
      const before = me.sent, c = await shoot(me, me.direct); if (!go()) return "gone";
      let r; for (let n = 0; n < 3; n++) { r = await call("videoDone", { id: me.id, withMe: 1 }); if (!go()) return "gone"; if (r.ok || r.error !== "busy") break; await nap(2000); if (!go()) return "gone"; }
      if (!r.ok) return r.error === "video_again" || (r.error === "busy" && ++me.ng > 1) ? "plain" : r.error; // 送り先が使えない・確かめが2回続けてできないときは、分けて送る方法に変える
      if (r.data.done) { me.last = r; return true; }
      me.sent = r.data.next; paint(); if (!r.data.next && (!me.moved || ++me.zero > 1)) return "plain";
      if (me.sent > before) miss = 0; if (++miss > 4) return "busy"; if (c === 0) await nap(miss * 2000); if (!go()) return "gone";
    }
  }
  async function send() { awake(true); try { await sendAll(); } finally { if (!up || up.state !== "send") awake(false); } }
  async function sendAll() {
    const me = up, go = () => up === me && S.token; me.ng = me.ng || 0; me.zero = me.zero || 0;
    me.state = "send"; me.err = ""; if (location.hash === "#/video") route(true);
    const stop = c => { if (up !== me) return; me.state = "stop"; me.err = c; if (c === "video_again") { me.id = null; me.sent = 0; me.moved = false; } if (location.hash === "#/video") route(true); else toast(t("v.stop")); };
    for (;;) {
      if (!me.id) { const r = await call("videoStart", { size: me.file.size, type: typeOf(me.file), ...(me.plain ? { plain: 1 } : {}) }); if (!go()) return; if (!r.ok) return stop(r.error); me.id = r.data.id; me.chunk = r.data.chunk; me.direct = r.data.url || ""; me.sent = 0; }
      if (!me.direct) break;
      const r = await direct(me, go); if (r === true) break; if (r === "gone") return; if (r !== "plain") return stop(r);
      me.plain = true; me.id = null; // 直接送れない端末は、今までどおり分けて送る
    }
    for (let miss = 0; !me.direct;) {
      let data; try { data = await b64(me.file.slice(me.sent, me.sent + me.chunk)); } catch (e) { return stop("video_read"); }
      const r = await call("videoChunk", { id: me.id, offset: me.sent, data, withMe: 1 }); if (!go()) return;
      if (r.ok) { miss = 0; me.sent = r.data.next; paint(); if (!r.data.done) continue; me.last = r; break; }
      if (r.error !== "busy" || ++miss > 3) return stop(r.error);
      await nap(miss * 2000); if (!go()) return;
    }
    me.state = "done"; me.sent = me.file.size; await sync(me.last); if (up !== me) return;
    toast(t("v.ok")); if (location.hash === "#/video") location.hash = "#/start"; else route(true);
  }
  function pageVideo() {
    if (vurl) { if (vurl.startsWith("blob:")) URL.revokeObjectURL(vurl); vurl = ""; } // 送り直したら、前の動画は見せない
    if (S.token && !S.me) return wait();
    const st = step(), can = st === "video" || st === "review", sending = !!up && up.state === "send";
    main.innerHTML = `<div class="wrap narrow"><p class="step"><a href="#/start">${t("s.h")}</a></p><h1>${t("v.h")}</h1><p class="lead">${t("v.p")}</p>
      ${st === "new" ? `<div class="note"><p>${t("v.first")}</p><p class="acts left"><a class="btn" href="#/profile">${t("s.go.profile")}</a></p></div>` : !can ? `<p class="note">${t(st === "no" ? "s.no" : "v.closed")}</p>` : st === "review" && !(up && up.state !== "done") ? `<p class="note">${t("v.got")}</p>` : ""}
      <h2>${t("v.q")}</h2><ol class="talk"><li><b>${t("v.q1")}</b><span>${t("v.q1p")}</span></li><li><b>${t("v.q2")}</b><span>${t("v.q2p")}</span></li></ol>
      <h2>${t("v.tip")}</h2><ul class="dots">${t("v.tips").map(x => `<li>${x}</li>`).join("")}</ul>
      ${!can ? "" : `<h2 id="sendAt">${t(st === "review" ? "v.redo" : "v.up")}</h2><p class="help">${t("v.uph")}</p>
      <input class="vh" id="file" type="file" accept="video/*"${sending ? " disabled" : ""}><label class="btn line" for="file"${sending ? " hidden" : ""}>${t(up && up.state !== "done" ? "v.other" : "v.choose")}</label>
      ${up && up.state !== "done" ? `<div class="clip"><video src="${up.url}" controls playsinline preload="metadata"></video><p class="fine">${esc(up.file.name)}（${mb(up.file.size)}MB）</p>
        ${up.state === "ready" ? `<button type="button" class="btn" id="send">${t("v.send")}</button>` : `<div class="bar" id="bar" role="progressbar" aria-label="${t("v.up")}" aria-valuemin="0" aria-valuemax="100"><i id="barin"></i></div><p id="upt" role="status"></p>`}
        ${sending ? `<p class="fine">${t("v.keep")}</p><button type="button" class="text" id="quit">${t("v.quit")}</button>` : ""}${up.state === "stop" ? `<p class="err" role="alert">${errText(up.err)}</p><button type="button" class="btn" id="send">${t(up.id ? "v.resume" : "v.resend")}</button>` : ""}</div>` : ""}<p class="err" id="fe" role="alert"></p>
      ${sending ? "" : `<details><summary>${t("v.alt")}</summary><p>${t("v.linkp")}${t("v.linkw")}</p><form id="vf" novalidate><div class="field"><label for="video">${t("v.link")}</label><input id="video" type="url" inputmode="url" autocomplete="off" placeholder="https://drive.google.com/..." aria-describedby="ve"><p class="err" id="ve"></p></div><button class="btn line">${t("v.linkgo")}</button></form></details>`}`}</div>`;
    if (!can) return;
    paint();
    $("#file").onchange = e => { const f = e.target.files[0]; if (!f) return; const bad = !typeOf(f) ? "video_type" : f.size > Core.VIDEO_MAX ? "video_big" : !f.size ? "video_read" : ""; if (bad) { $("#fe").textContent = errText(bad); return; }
      dropVideo(); up = { file: f, url: URL.createObjectURL(f), sent: 0, state: "ready" }; if (API.demo) API.demoVideo = up.url; route(true); const b = $("#send"); if (b) b.focus(); };
    if ($("#send")) $("#send").onclick = () => { send(); };
    if ($("#quit")) $("#quit").onclick = () => { dropVideo(); route(true); };
    if ($("#vf")) $("#vf").onsubmit = e => { e.preventDefault(); const i = $("#video"), bad = Core.videoProblem(i.value); $("#ve").textContent = bad ? t("e." + bad) : ""; i.setAttribute("aria-invalid", !!bad); if (bad) return i.focus();
      busy($("button", e.target), async () => { const r = await call("videoLink", { video: i.value.trim(), withMe: 1 }); if (r.error === "stale") return; if (!r.ok) return toast(errText(r.error)); dropVideo(); await sync(r); toast(t("v.ok")); location.hash = "#/start"; }); };
  }

  /* ---------- 口座と在留カード ---------- */
  const TYPES = { "1": "b.t1", "2": "b.t2", "4": "b.t4" };
  let bf = {}, card = {}, edit = false, sure = 0; // 入力の途中。この画面の中だけで持ち、端末には残さない
  function clear() { dropVideo(); dropClip(); bf = {}; card = {}; edit = false; admin = null; adm = null; if (vurl && vurl.startsWith("blob:")) URL.revokeObjectURL(vurl); vurl = ""; doc = null; opened.clear(); }
  async function shrink(f) { // カードの写真を、読める大きさのまま軽くする
    const url = URL.createObjectURL(f); try {
      const im = new Image(); await new Promise((ok, ng) => { im.onload = ok; im.onerror = ng; im.src = url; });
      for (let w = 1800, q = .86; w >= 900; w -= 300, q -= .04) { const k = Math.min(1, w / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); const d = c.toDataURL("image/jpeg", q); if (d.length < 1300000) return d; }
      return "";
    } catch (e) { return ""; } finally { URL.revokeObjectURL(url); }
  }
  function pagePayout() {
    if (S.token && !S.me) return wait();
    const st = step(), p = S.me && S.me.payout; if (!["payout", "check", "ok"].includes(st)) return locked("b.h");
    const back = `<p class="step"><a href="${st === "ok" ? "#/pay" : "#/start"}">${t(st === "ok" ? "y.h" : "s.h")}</a></p>`;
    if (p && p.status !== "出し直し" && !edit) {
      main.innerHTML = `<div class="wrap narrow">${back}<h1>${t("b.h")}</h1>${p.status === "確認中" ? `<p class="note">${t("s.check")}</p>` : ""}<dl class="facts">${[["b.bank", p.text], ["b.type", t(TYPES[p.type] || "b.t1")], ["b.number", "••••" + p.last], ["b.holder", p.holder], ...(p.nation === "other" ? [["b.visa", t("b.v." + p.visa)], ["b.until", day(p.visaUntil, "y")]] : [])].map(r => `<div><dt>${t(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join("")}</dl><div class="acts left"><button type="button" class="btn line" id="ed">${t("b.change")}</button></div></div>`;
      $("#ed").onclick = () => { edit = true; bf = { nation: p.nation, resident: p.resident, visa: p.visa, visaUntil: p.visaUntil }; route(true); scrollTo(0, 0); }; return;
    }
    if (p && !bf.nation) bf = { nation: p.nation, resident: p.resident, ...bf };
    const text = (k, help, attr) => `<div class="field" data-k="${k}"><label for="${k}">${t("b." + k)}</label>${help ? `<p class="help" id="${k}h">${help}</p>` : ""}<input id="${k}" name="${k}" type="text" autocomplete="off" value="${esc(bf[k])}" ${attr || 'maxlength="40"'} aria-describedby="${help ? k + "h " : ""}${k}e"><p class="err" id="${k}e"></p></div>`;
    const radio = (k, opts, help) => `<fieldset class="field" data-k="${k}"><legend>${t("b." + k)}</legend>${help ? `<p class="help">${help}</p>` : ""}<div class="opts">${opts.map(([v, l]) => `<label><input type="radio" name="${k}" value="${v}"${bf[k] === v ? " checked" : ""} aria-describedby="${k}e"><span>${t(l)}</span></label>`).join("")}</div><p class="err" id="${k}e"></p></fieldset>`;
    const num = n => `inputmode="numeric" maxlength="${n}"`, pic = k => `<div class="field" data-k="${k}"><b>${t("b." + k)}</b>${card[k] ? `<img class="card" src="${card[k]}" alt="${t("b." + k)}">` : ""}<p><input class="vh" id="${k}" type="file" accept="image/*" aria-describedby="${k}e"><label class="btn line" for="${k}">${t(card[k] ? "b.again" : "b.photo")}</label></p><p class="err" id="${k}e"></p></div>`;
    main.innerHTML = `<div class="wrap narrow">${back}<h1>${t("b.h")}</h1><p class="lead">${t("b.p")}</p>${p && p.status === "出し直し" ? `<p class="note">${t("b.redo")}</p>` : ""}${API.demo ? `<p class="note">${t("b.demo")}</p>` : ""}
      <form id="bf" novalidate><h2>${t("b.sec1")}</h2><details><summary>${t("b.yucho")}</summary><p>${t("b.yuchop")}</p></details>
      <div class="two">${text("bank")}${text("bankCode", t("b.bankCodeh"), num(4))}${text("branch")}${text("branchCode", t("b.branchCodeh"), num(3))}</div>
      ${radio("type", [["1", "b.t1"], ["2", "b.t2"], ["4", "b.t4"]])}${text("number", t("b.numberh"), num(8))}${text("holder", t("b.holderh"), 'maxlength="60"')}<p class="fine" id="kana" role="status"></p>
      <h2>${t("b.sec2")}</h2>${radio("nation", [["jp", "b.n1"], ["special", "b.n2"], ["other", "b.n3"]])}
      <div id="alien"${bf.nation === "other" ? "" : " hidden"}><p class="note">${t("b.cardp")}</p>${radio("visa", Core.VISAS.map(v => [v, "b.v." + v]))}<p class="fine" id="student"${bf.visa === "student" || bf.visa === "dependent" ? "" : " hidden"}>${t("b.student")}</p>
      <div class="field" data-k="visaUntil"><label for="visaUntil">${t("b.visaUntil")}</label><input id="visaUntil" name="visaUntil" type="date" value="${esc(bf.visaUntil)}" aria-describedby="visaUntile"><p class="err" id="visaUntile"></p></div><div class="two">${pic("front")}${pic("back")}</div></div>
      ${radio("resident", [["yes", "b.yes"], ["no", "b.no"]], t("b.residenth"))}
      <p class="err" id="be" role="alert"></p><button class="btn" id="bgo">${t(p && p.status !== "出し直し" ? "p.upd" : "b.go")}</button>${edit ? ` <button type="button" class="text" id="bx">${t("ap.n")}</button>` : ""}</form></div>`;
    const f = $("#bf"), K = ["bank", "bankCode", "branch", "branchCode", "type", "number", "holder", "nation", "visa", "visaUntil", "resident"], read = () => { const x = new FormData(f); K.forEach(k => bf[k] = String(x.get(k) || "").trim()); };
    const kana = () => { const v = bf.holder ? Core.bankName(bf.holder) : ""; $("#kana").textContent = v ? t("b.kana", { v }) : ""; };
    const fix = () => { const bad = Core.checkPayout(bf, new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)).bad; $$("[data-k]", f).forEach(x => { const k = x.dataset.k, e = $("#" + k + "e"); if (e.textContent && k !== "front" && k !== "back" && !bad.includes(k)) { e.textContent = ""; $$("input", x).forEach(i => i.setAttribute("aria-invalid", false)); } }); }; // 直したら、赤い注意をすぐ消す
    f.oninput = f.onchange = () => { read(); kana(); fix(); $("#alien").hidden = bf.nation !== "other"; $("#student").hidden = !["student", "dependent"].includes(bf.visa); }; kana();
    ["front", "back"].forEach(k => $("#" + k).onchange = async e => { const file = e.target.files[0]; if (!file) return; read(); const d = await shrink(file); if (!d) { const x = $("#" + k + "e"); if (x) x.textContent = t("be.pic"); return; } card[k] = d; if (location.hash === "#/payout") { const y = scrollY; route(true); scrollTo(0, y); } });
    if ($("#bx")) $("#bx").onclick = () => { edit = false; bf = {}; card = {}; route(true); };
    f.onsubmit = e => { e.preventDefault(); read(); const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), bad = Core.checkPayout(bf, today).bad.slice(), o1 = p && p.status === "確認済み" && p.nation === bf.nation && p.visa === bf.visa && p.visaUntil === bf.visaUntil;
      if (bf.nation === "other" && !o1) ["front", "back"].forEach(k => { if (!card[k]) bad.push(k); });
      $("#be").textContent = "";
      $$("[data-k]", f).forEach(x => { const k = x.dataset.k, no = bad.includes(k); $("#" + k + "e").textContent = no ? t("be." + k) : ""; $$("input", x).forEach(i => i.setAttribute("aria-invalid", no)); });
      const first = $$("[data-k]", f).find(x => bad.includes(x.dataset.k)); if (first) { $("input", first).focus(); first.scrollIntoView({ block: "center" }); return; }
      busy($("#bgo"), async () => { const form = {}; K.forEach(k => form[k] = bf[k]); const r = await call("payout", { withMe: 1, form, files: form.nation === "other" ? { front: card.front || "", back: card.back || "" } : {} }); if (r.error === "stale") return;
        if (!r.ok) { const x = $("#be"); if (x) x.textContent = r.error.startsWith("payout:") ? t("err.form") : errText(r.error); return; }
        bf = {}; card = {}; edit = false; await sync(r); toast(t(r.data.status === "確認済み" ? "b.ok" : "b.sent")); if (location.hash === "#/payout") { location.hash = S.me && S.me.step === "ok" ? (st === "ok" ? "#/pay" : "#/start") : "#/start"; } else route(true); }); };
  }

  /* ---------- 報酬 ---------- */
  const worth = a => (a.off ? 0 : a.total || Core.pay(a, Core.rankOn(S.me, a.date)).total) + a.travel + a.adjust;
  // いまのランクと、次のランクまであと何回か
  function rank() {
    const g = S.me.grow; if (!g) return ""; const bk = S.me.back, n = g.next, dot = r => `<i style="background:${o.RC[r]}"></i>`, per = x => `${t("k.per", { n: money(x) })}`;
    const row = (k, have, need, left) => `<li><div><span>${t("k." + k)}</span><b>${left ? t("k." + k + "left", { n: left, s: left === 1 ? "" : "s" }) : t("k.done")}</b></div><div class="bar" aria-hidden="true"><i style="width:${Math.min(100, have / need * 100)}%"></i></div><small>${t("k.of", { a: have, b: need })}</small></li>`;
    return `<section class="rank"><h2 class="vh">${t("k.h")}</h2><p class="now">${dot(g.rank)}<b>${t("k.now", { r: o.rankName(g.rank) })}</b><span>${per(g.rate)}</span></p>${S.me.nextRank ? `<p class="note">${t("k.soon", { d: day(S.me.nextFrom, "y"), r: t("k.now", { r: o.rankName(S.me.nextRank) }) })}</p>` : ""}${bk ? `<h3>${t("k.back", { r: t("k.now", { r: o.rankName(bk.to) }) })}</h3><p>${bk.left ? t("k.backp", { n: bk.left }) : S.me.nextRank ? "" : t("k.back0")}</p>` : n ? `<h3>${t("k.next", { r: o.rankName(n.rank), n: per(n.rate) })}</h3><ul>${row("tours", g.tours, n.tours, n.left.tours)}${row("stars", g.stars, n.stars, n.left.stars)}</ul>${g.reach ? `<p class="note">${t("k.reach", { r: o.rankName(g.reach) })}</p>` : `<p class="fine">${t("k.note")}</p>`}` : `<p>${t("k.top")}</p>`}
      <details><summary>${t("k.all")}</summary><ul class="ranks">${t("a.r").map(r => `<li${r[0] === g.rank ? ' aria-current="true"' : ""}>${dot(r[0])}<b>${o.rankName(r[0])}</b><span>${r[0] === g.rank ? `<em>${t("k.here")}</em>` : ""}${r[1]}</span><strong>${r[2]}<small>${t("a.yen")}</small></strong></li>`).join("")}</ul></details></section><section class="refer"><h2>${t("k.ref")}</h2><dl class="plus">${t("k.refl").map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("")}</dl>${S.me.refCode ? `<div class="refbox"><p>${t("k.code")}<b>${esc(S.me.refCode)}</b></p><p class="fine">${t("k.codeh")}</p><p class="link"><code>https://okaeritrip.com/?ref=${esc(S.me.refCode)}</code><button type="button" class="btn line" id="cpy">${t("k.copy")}</button></p></div>` : ""}<p class="fine">${t("k.refh")}</p></section>`;
  }
  function pagePay() {
    if (S.token && !S.me) return wait();
    if (step() !== "ok") return locked("y.h");
    const by = {}; S.me.apps.filter(a => a.status === "確定").forEach(a => { const k = a.paid || a.date.slice(0, 7); (by[k] = by[k] || []).push(a); });
    const m = k => ja() ? `${+k.slice(0, 4)}年${+k.slice(5)}月分` : new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(k + "-01T00:00:00Z"));
    main.innerHTML = `<div class="wrap narrow"><h1>${t("y.h")}</h1>${rank()}<h2>${t("y.list")}</h2><p>${t("y.p")}</p>${Object.keys(by).sort().reverse().map(k => { const l = by[k].sort((a, b) => a.date.localeCompare(b.date)), paid = l.every(a => a.paid);
      return `<section class="month"><h2>${m(k)}</h2><p class="meta">${t(paid ? "y.paid" : "y.due", { d: day(Core.payDate(k + "-01"), "y") })}</p><ul class="sum">${l.map(a => `<li><span>${day(a.date)} ${esc(L(T(a.tour)))}${a.travel ? `<small>${t("y.travel", { n: money(a.travel) })}</small>` : ""}${a.off ? `<small>${t(a.gone ? "y.gone" : "y.off")}</small>` : ""}${a.adjust ? `<small>${t("y.adjust", { n: money(a.adjust) })}</small>` : ""}${!a.past ? `<small>${t("y.plan")}</small>` : ""}</span><b>${money(worth(a))}</b></li>`).join("")}<li class="total"><span>${t("y.total")}</span><b>${money(l.reduce((n, a) => n + worth(a), 0))}</b></li></ul></section>`; }).join("") || `<p class="note">${t("y.none")}</p>`}
      <h2>${t("b.h")}</h2><p>${S.me.payout ? esc(S.me.payout.text) + " ••••" + esc(S.me.payout.last) : ""}</p><p><a href="#/payout">${t("y.bank")}</a></p></div>`;
    const c = $("#cpy"); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText("https://okaeritrip.com/?ref=" + S.me.refCode); toast(t("k.copied")); } catch (e) { toast(t("k.copyng")); } };
  }
  function report(a) {
    dialog(`<h2 id="dlgH">${t("r.h")}</h2><p>${esc(L(T(a.tour)))} ${day(a.date)}</p><form id="rf" novalidate><div class="field"><label for="rt">${t("r.travel")}</label><p class="help" id="rth">${t("r.travelh")}</p><input id="rt" type="text" inputmode="numeric" maxlength="5" value="${a.travel || ""}" aria-describedby="rth rte"><p class="err" id="rte"></p></div><div class="field gap"><label for="rn">${t("r.note")}</label><textarea id="rn" rows="4" maxlength="600" placeholder="${t("r.noteh")}"></textarea></div><div class="acts"><button type="button" class="btn line" data-x>${t("ap.n")}</button><button class="btn">${t("r.go")}</button></div></form>`, d => $("#rf", d).onsubmit = e => { e.preventDefault(); const i = $("#rt", d), v = i.value.normalize("NFKC").trim(); if (v && (!/^\d+$/.test(v) || +v > 1000)) { $("#rte", d).textContent = t("err.travel"); return i.focus(); }
      busy($("button.btn:not([data-x])", d), async () => { const r = await call("report", { appId: a.appId, travel: v || "0", note: $("#rn", d).value }); if (r.error === "stale") return; if (!r.ok) { $("#rte", d).textContent = errText(r.error); return; } await refresh(); o.close(); route(true); toast(t("r.ok")); }); });
  }

  /* ---------- 運営の画面（日本語だけ） ---------- */
  let admin = null, adm = null, tab = "guides";
  const sess = { get: () => { try { return localStorage.getItem("og_admin"); } catch (e) { return null; } }, set: v => { try { v ? localStorage.setItem("og_admin", v) : localStorage.removeItem("og_admin"); } catch (e) {} } }; // 30日のあいだ、番号を入れずに開ける
  const STEP = { video: "動画待ち", review: "動画の審査", contract: "契約書", payout: "口座待ち", check: "口座の確認", ok: "登録完了", no: "見送り" };
  const V = { permanent: "永住者", spouse: "配偶者など・定住者", student: "留学", dependent: "家族滞在", working: "就労の在留資格", holiday: "ワーキングホリデー・特定活動", other: "そのほか" };
  async function ad(a, p) { const r = await API.call(a, { admin: admin, ...p }); if (!r.ok && r.error === "admin") { admin = null; adm = null; sess.set(null); if (location.hash === "#/admin") route(true); } return r; }
  async function load() { const r = await ad("adminList"); if (r.ok) { adm = r.data; adm.guides.forEach(g => { if (!Array.isArray(g.camera)) g.camera = []; }); } else if (r.error !== "admin") { adm = { error: 1 }; } if (location.hash === "#/admin" && !o.open()) route(true); }
  const driveId = u => (String(u).match(/\/file\/d\/([\w-]+)/) || [])[1];
  // ドライブの写真は、先に Google のアカウントを選ぶ画面を通す（ちがうアカウントで開いて「見られません」になるのを防ぐ）
  const pick = u => /^https:\/\/drive\.google\.com\//.test(u) ? "https://accounts.google.com/AccountChooser?continue=" + encodeURIComponent(u) : u;
  const pics = id => pick(`https://drive.google.com/file/d/${encodeURIComponent(id)}/view`);
  function pageAdmin() {
    if (!admin) admin = sess.get();
    if (!admin) {
      main.innerHTML = `<div class="wrap narrow" lang="ja"><h1>運営の画面</h1><p class="lead">運営のメールアドレスに、6けたの番号を送ります。一度入ると、この端末では30日のあいだ番号なしで開けます。</p><p class="fine">ほかの人も使う端末では、終わったら「この画面から出る」を押してください。</p>${API.demo ? '<p class="note">見本ではメールは届きません。番号は 000000 です。</p>' : ""}<form id="af" novalidate><button type="button" class="btn line" id="ac">番号を送る</button><div class="field gap"><label for="an">6けたの番号</label><input id="an" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-describedby="ane"><p class="err" id="ane" role="alert"></p></div><button class="btn">開く</button></form></div>`;
      $("#ac").onclick = e => busy(e.currentTarget, async () => { const r = await API.call("adminCode", {}); toast(r.ok ? "番号を送りました。15分以内に入れてください。" : errText(r.error)); });
      $("#af").onsubmit = e => { e.preventDefault(); const c = $("#an").value.normalize("NFKC").replace(/\D/g, ""); if (c.length !== 6) { $("#ane").textContent = "6けたの数字を入れてください。"; return $("#an").focus(); } busy($("#af .btn:not(.line)"), async () => { const r = await API.call("adminLogin", { code: c }); if (!r.ok) { $("#ane").textContent = errText(r.error); return; } admin = r.data.admin; sess.set(admin); adm = null; route(true); }); }; return;
    }
    if (!adm) { main.innerHTML = `<div class="wrap" lang="ja"><h1 class="title">運営の画面</h1><div class="empty"><p>読み込んでいます</p></div></div>`; load(); return; }
    if (adm.error) { main.innerHTML = `<div class="wrap" lang="ja"><h1 class="title">運営の画面</h1><div class="empty"><p>読み込めませんでした。</p><button type="button" class="btn line" id="re">もう一度読み込む</button></div></div>`; $("#re").onclick = () => { adm = null; route(true); }; return; }
    const act = g => g.step === "review" || g.step === "check" || (g.step === "contract" && g.contract !== "署名待ち"), n = { guides: adm.guides.filter(act).length, apps: adm.apps.filter(a => a.status === "確認中").length, bookings: adm.bookings.filter(b => b.status === "要確認").length, rank: adm.rank.pend.length + adm.rank.checks.length };
    main.innerHTML = `<div class="wrap admin" lang="ja"><h1 class="title">運営の画面</h1><nav class="tabs" aria-label="運営の画面">${[["guides", "ガイド"], ["apps", "応募"], ["bookings", "予約"], ["rank", "ランク"]].map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${k === tab}">${l}${n[k] ? `<i>${n[k]}</i>` : ""}</button>`).join("")}</nav>
      <p class="acts left"><button type="button" class="text" id="re">読み直す</button><button type="button" class="text" id="aout">この画面から出る</button></p>${{ guides, apps, bookings, rank: ranks }[tab]()}</div>`;
    $$("[data-t]").forEach(b => b.onclick = () => { tab = b.dataset.t; route(true); $(`[data-t="${tab}"]`).focus(); }); $("#re").onclick = () => { adm = null; route(true); }; $("#aout").onclick = () => { API.call("adminLogout", { admin }); dropClip(); admin = null; adm = null; sess.set(null); location.hash = "#/start"; };
    $$("[data-do]").forEach(b => b.onclick = () => DO[b.dataset.do](b.dataset.id, b));
  }
  const none = s => `<p class="empty">${s}</p>`;
  function guides() {
    if (!adm.guides.length) return none("まだ登録した人がいません。");
    const rank = { review: 0, check: 1, contract: 2, payout: 3, video: 4, ok: 5, no: 6 }, en = { basic: "簡単な会話", daily: "日常会話", work: "仕事で使う", native: "母語くらい" }, ex = { none: "経験なし", some: "少しある", pro: "有料20回以上か通訳案内士（申告）" };
    return `<ul class="alist">${[...adm.guides].sort((a, b) => rank[a.step] - rank[b.step]).map(g => { const id = `data-id="${esc(g.gid)}"`, p = g.payout;
      const todo = g.step === "review" ? `<button type="button" class="btn" data-do="pass" ${id}>合格にする</button><button type="button" class="btn line" data-do="reject" ${id}>見送りにする</button>` : g.step === "contract" ? `<button type="button" class="btn${g.contract === "署名待ち" ? " line" : ""}" data-do="contract" ${id}>${g.contract === "署名待ち" ? "契約書を出し直す" : "契約書を出す"}</button>` : g.step === "check" ? `<button type="button" class="btn" data-do="cardok" ${id}>${p.nation === "other" ? "在留カードを確認した" : "答えを確認した"}</button><button type="button" class="btn line" data-do="cardng" ${id}>出し直してもらう</button>` : "";
      return `<li><div class="ahead"><h2>${esc(g.name)}</h2><span class="st${todo ? " s0" : ""}">${STEP[g.step]}${g.step === "contract" && g.contract === "署名待ち" ? "（署名待ち）" : ""}</span></div><p class="meta">${esc(g.station)}<span>${g.age === "20+" ? "20歳以上" : "18・19歳"}</span><span>英語 ${en[g.english] || ""}</span><span>${ex[g.experience] || ""}</span><span>${esc(g.rank)}ランク</span></p>${g.experience === "pro" ? `<p class="meta">${API.demo ? "見本では、証明の写真は開けません。" : g.proof ? `<a href="${esc(pics(g.proof))}" target="_blank" rel="noopener noreferrer">経験の証明を見る</a> <span>（「ガイド募集」の表を持っているアカウントを選ぶ）</span>` : "経験の証明：まだ出ていません"}</p>` : ""}${g.camera.length ? `<p class="meta">${g.camera.length === 2 ? "<b>フォトツアーの候補</b>" : ""}${g.camera.map(k => `<span>${{ slr: "一眼レフあり", photo: "フォトツアーに興味あり" }[k]}</span>`).join("")}</p>` : ""}${g.refCode ? `<p class="meta">紹介コード ${esc(g.refCode)}</p>` : ""}${g.nextRank ? `<p class="meta">${day(g.nextFrom)} のツアーから ${esc(g.nextRank)}ランク</p>` : ""}${g.back ? `<p class="meta">${esc(g.back.to)}ランクに戻る途中。次の1つまで、あと${g.back.left}回</p>` : ""}${g.pause ? `<p class="err">${day(g.pause, "y")} まで依頼を止めています。<button type="button" class="text" data-do="resume" ${id}>解除する</button></p>` : ""}${g.grow ? `<p class="meta">有料ツアー ${g.grow.tours}回<span>★5レビュー ${g.grow.stars}件</span>${g.grow.reach ? `<span>${g.back ? "" : g.grow.reach + "に上がる条件を満たしています"}</span>` : ""}</p><p><button type="button" class="text" data-do="grow" ${id}>★5の数を入れる</button></p>` : ""}${g.languages ? `<p class="meta">ほかの言語：${esc(g.languages)}</p>` : ""}${g.note ? `<p>${esc(g.note)}</p>` : ""}
        ${g.video ? `<p><button type="button" class="btn line" data-do="video" ${id}>動画を見る</button></p>` : ""}${p ? `<p class="meta">${p.nation === "other" ? "在留資格：" + esc(V[p.visa] || "") + "、期限 " + esc(p.visaUntil) : p.nation === "special" ? "特別永住者" : "日本国籍"}${p.resident === "no" ? "<span>日本に住んで1年未満（税金を先に確かめる）</span>" : ""}</p>` : ""}${g.step === "check" && API.demo ? '<p class="meta">見本では、カードの写真は残しません。</p>' : g.step === "check" ? `<p class="acts left">${["front", "back"].map((k, i) => p[k] ? `<a href="${esc(pics(p[k]))}" target="_blank" rel="noopener noreferrer">在留カード・${i ? "裏" : "表"}を開く</a>` : "").join("")}</p><p class="fine">アカウントを選ぶ画面が出たら、「ガイド募集」の表を持っているアカウントを選んでください。</p>` : ""}${todo ? `<div class="acts left">${todo}</div>` : ""}</li>`; }).join("")}</ul>`;
  }
  function apps() { return adm.apps.length ? `<ul class="alist">${adm.apps.map(a => `<li><div class="ahead"><h2>${esc(T(a.tour).ja)}</h2><span class="st${a.off ? "" : a.status === "確定" ? " s1" : " s0"}">${a.off ? "中止" : a.status}</span></div><p>${day(a.date)} ${span(a)}、${esc(a.name)} さん</p>${a.status === "確認中" ? `<div class="acts left"><button type="button" class="btn" data-do="confirm" data-id="${esc(a.id)}">担当に決める</button></div>` : ""}</li>`).join("")}</ul>` : none("これからの応募はありません。"); }
  function bookings() { return `${API.demo ? '<p class="note">見本の予約です。本番では、Viator・GetYourGuide のメールと自社サイトの予約がここに並びます。</p>' : ""}` + (adm.bookings.length ? `<ul class="alist">${adm.bookings.map(b => `<li><div class="ahead"><h2>${b.tour && T(b.tour) ? esc(T(b.tour).ja) : "ツアー不明"}</h2><span class="st${b.status === "要確認" ? " s0" : b.status === "確定" ? " s1" : ""}">${esc(b.status)}</span></div><p>${b.date ? day(b.date) : "日付不明"} ${esc(b.start)}、${b.guests || "?"}名（${esc(b.source)}）</p><p class="meta">${esc(b.name) || "お名前は読み取れず"}<span>${esc(b.ref)}</span></p><p class="meta">担当：${b.guides.length ? esc(b.guides.join("、")) : "まだ"}${b.need > b.guides.length ? `（あと${b.need - b.guides.length}名）` : ""}</p>${b.memo ? `<p class="err">${esc(b.memo)}</p>` : ""}</li>`).join("")}</ul>` : none("これからの予約はありません。")); }
  // 決めること → 確かめる回 → 記録できるツアー → これまでの記録
  const CLOCK = v => v.slice(11).replace(/^0/, "");
  function ranks() {
    const r = adm.rank, sec = (h, p, body) => `<section class="rsec"><h2 class="rh">${h}</h2>${p ? `<p>${p}</p>` : ""}${body}</section>`, at = a => `${day(a.date)} ${span(a)}`;
    const pend = r.pend.map((q, i) => { const down = q.type === "down", stop = down && !q.to;
      return `<li><div class="ahead"><h3>${esc(q.name)}</h3><span class="st s0">${stop ? "依頼を止めるか" : q.off ? "上げる予定を取りやめる対象" : down ? "下げる対象" : q.type === "back" ? "戻す対象" : "上げる対象"}</span></div><p class="move">${esc(q.from)}${q.to ? ` → <b>${esc(q.to)}</b>` : "ランク（いちばん下）"}</p>
        ${down ? `<p>${q.rule === "b" ? "6か月のあいだに3回以上ありました。やむを得ない理由のものも入っています。" : "やむを得ない理由のない記録があります。"}</p><ul class="dots">${q.marks.map(m => `<li>${esc(m)}</li>`).join("")}</ul>` : `<p>${q.type === "back" ? "有料ツアーを3回続けて、問題なく終えました。" : "上がる条件を満たしました。"}${day(q.start, "y")} 以降のツアーから使います。</p>`}
        <div class="acts left"><button type="button" class="btn" data-do="rank" data-id="${i}">${stop ? "しばらく頼まない" : q.off ? "はい、取りやめる" : down ? "はい、下げる" : q.type === "back" ? "はい、戻す" : "はい、上げる"}</button>${down ? `<button type="button" class="btn line" data-do="skip" data-id="${i}">${stop ? "今回は何もしない" : q.off ? "予定どおり上げる" : "今回は下げない"}</button>` : ""}</div></li>`; }).join("");
    const checks = r.checks.map(a => `<li><div class="ahead"><h3>${esc(a.name)}</h3><span class="st s0">${a.why === "none" ? "押していない" : CLOCK(a.arrived) + " に押した"}</span></div><p>${at(a)}、${esc(T(a.tour).ja)}</p><div class="acts left"><button type="button" class="btn line" data-do="intime" data-id="${esc(a.id)}">遅れていなかった</button><button type="button" class="btn" data-do="mark" data-id="${esc(a.id)}">記録する</button></div></li>`).join("");
    const tours = r.tours.map(a => `<li><div class="row"><div><p>${at(a)}、${esc(T(a.tour).ja)}</p><p class="meta">${esc(a.name)}${a.arrived ? `<span>${CLOCK(a.arrived)} に着きました</span>` : ""}${a.marks.map(m => `<span>${esc(m)}を記録済み</span>`).join("")}</p></div><button type="button" class="text" data-do="mark" data-id="${esc(a.id)}">記録する</button></div></li>`).join("");
    const marks = r.marks.map(m => `<li><div class="row"><div><p>${esc(m.name)}</p><p class="meta">${esc(m.text)}${m.excuse ? "<span>やむを得ない理由あり</span>" : ""}${m.used ? "<span>ランクなどに反映済み</span>" : ""}</p>${m.memo ? `<p class="meta">${esc(m.memo)}</p>` : ""}</div><button type="button" class="text" data-do="unmark" data-id="${esc(m.id)}">取り消す</button></div></li>`).join("");
    const ul = s => `<ul class="alist">${s}</ul>`;
    return sec("決めること", "", pend ? ul(pend) : none("いま決めることはありません。")) + (checks ? sec("確かめること", "「着きました」が無いか、5分以上遅れて押されたツアーです。押し忘れのこともあるので、本人やお客さまに確かめてから選んでください。", ul(checks)) : "")
      + sec("担当の決まったツアー", "遅刻・欠席・取り消し・苦情があったときだけ記録します。何もなければ、そのままで「問題なし」と数えます。", tours ? ul(tours) : none("担当の決まったツアーはありません。")) + (marks ? `<details class="rsec"><summary>これまでの記録（${r.marks.length}件）</summary>${ul(marks)}</details>` : "");
  }
  // 1回目の返事で届くメールを見せて、同じ中身のまま送る
  async function preview(h, a, p, yes, say, b) { await busy(b, async () => { const r = await ad(a, p); if (!r.ok) { if (r.error !== "admin") toast(errText(r.error)); return; } o.close(); if (!r.data.body) { adm = null; route(true); toast(say(r.data)); return; } ask(h, `<p class="meta">あて先：${esc(r.data.to)}</p><pre>${esc(r.data.subject)}\n\n${esc(r.data.body)}</pre>`, yes, () => ad(a, { ...p, body: r.data.body }).then(x => ({ ...x, say: x.ok ? say(x.data) : "" }))); }); }
  function ask(h, p, yes, fn, extra) { dialog(`<div lang="ja"><h2 id="dlgH">${h}</h2>${p}${extra || ""}<p class="err" id="ae" role="alert"></p><div class="acts"><button type="button" class="btn line" data-x>戻る</button><button type="button" class="btn" id="y">${yes}</button></div></div>`, d => $("#y", d).onclick = e => busy(e.currentTarget, async () => { const r = await fn(d); if (!r) return; if (!r.ok) { const x = $("#ae", d); if (x) x.textContent = errText(r.error); return; } o.close(); adm = null; route(true); if (r.say) toast(r.say); })); }
  const who = id => adm.guides.find(g => g.gid === id);
  // 送られた動画を少しずつ受け取って、この画面の中で再生する。同じ人の動画は、もう一度開いても読み直さない
  let clip = { id: "", url: "" };
  function dropClip() { if (clip.url) URL.revokeObjectURL(clip.url); clip = { id: "", url: "" }; }
  async function playClip(id) {
    const box = $("#avb"), st = s => { const e = $("#avs"); if (box.isConnected && e) e.textContent = s; }, key = id + who(id).video; // 送り直された動画は、読み直す
    if (clip.id !== key) {
      dropClip(); const b = await pull(at => ad("adminVideo", { gid: id, offset: at }), () => box.isConnected, p => st(`動画を読み込んでいます（${p}%）`));
      if (!box.isConnected) return; // 途中で閉じた
      if (!b) return st("動画を読み込めませんでした。少し待って、もう一度開いてください。");
      clip = { id: key, url: URL.createObjectURL(b.type === "video/quicktime" ? new Blob([b], { type: "video/mp4" }) : b) };
    }
    const v = document.createElement("video"); v.className = "clipv"; v.controls = true; v.playsInline = true; v.onerror = () => { v.remove(); st("このブラウザでは再生できない形式です。下のリンクで開いてください。"); };
    st(""); box.prepend(v); v.src = clip.url;
  }
  const DO = {
    video: id => { const g = who(id), d = driveId(g.video), demo = API.demo && d; dialog(`<div lang="ja"><h2 id="dlgH">${esc(g.name)} さんの動画</h2>${demo ? (API.demoVideo ? `<video class="clipv" src="${API.demoVideo}" controls playsinline></video>` : "<p>見本では動画を残さないので、ここでは再生できません。</p>") : g.file ? `<div id="avb"><p id="avs" role="status">動画を読み込んでいます</p></div><p class="fine">下のリンクを押して、アカウントを選ぶ画面が出たら、「ガイド募集」の表を持っているアカウントを選んでください。</p>` : "<p>リンクで届いた動画です。</p>"}${demo ? "" : `<p><a href="${/^https:\/\//.test(g.video) ? esc(pick(g.video)) : "#/admin"}" target="_blank" rel="noopener noreferrer">別の画面で開く</a></p>`}<div class="acts"><button type="button" class="btn line" data-x>閉じる</button></div></div>`); if (g.file && !demo) playClip(id); },
    pass: id => { const g = who(id); ask(`${esc(g.name)} さんを合格にしますか？`, "<p>合格のお知らせがメールで届きます。次は契約書です。</p>", "合格にする", d => ad("adminPass", { gid: id, rank: $("[name=rk]:checked", d).value }).then(r => ({ ...r, say: "合格にしました。次は契約書を出してください。" })), `<fieldset class="field gap"><legend>はじめのランク</legend><div class="opts"><label><input type="radio" name="rk" value="白" checked><span>白（ふつうはこちら）</span></label><label><input type="radio" name="rk" value="緑"><span>緑（有料20回以上か通訳案内士を確かめた人）</span></label></div></fieldset>`); },
    reject: id => ask(`${esc(who(id).name)} さんを見送りにしますか？`, "<p>お見送りのお知らせが、本人にメールで届きます。取り消せません。</p>", "見送りにする", () => ad("adminReject", { gid: id }).then(r => ({ ...r, say: "見送りにして、本人にメールを送りました。" }))),
    contract: id => { const g = who(id); ask(`${esc(g.name)} さんに契約書を出しますか？`, "<p>本人のページに出して、メールで知らせます。</p>", "契約書を出す", async () => { const r = await ad("adminContract", { gid: id }); if (!r.ok) return r; adm = null; if (r.data.signed) { o.close(); route(true); toast("もう署名済みでした。"); return null; }
      o.close(); route(true); dialog(`<div lang="ja"><h2 id="dlgH">契約書を出しました</h2><p>${esc(g.name)} さんの署名を待ちます。期限は ${esc(r.data.until)} です。</p>${r.data.mailOk ? "" : '<p class="err">お知らせのメールを送れませんでした。メールで「契約書のページを開いてください」と伝えてください。</p>'}<div class="acts"><button type="button" class="btn" data-x>閉じる</button></div></div>`); return null; }); },
    grow: id => { const g = who(id); ask(`${esc(g.name)} さんの★5レビュー`, "<p>予約サイトや Google で、担当したツアーについた★5の合計を入れます。本人の「報酬」のページに出ます。</p>", "保存する", d => ad("adminGrow", { gid: id, stars: $("#gs", d).value, before: $("#gb", d).checked }).then(r => ({ ...r, say: "保存しました。" })), `<div class="field gap"><label for="gs">★5の合計（件）</label><input id="gs" type="text" inputmode="numeric" maxlength="4" value="${g.grow.stars}"></div><div class="opts"><label><input type="checkbox" id="gb"><span>先月までに付いた★5だけを入れた</span></label></div><p class="fine">今月付いた★5は、翌月からの昇格に数えます。</p>`); },
    resume: id => ask(`${esc(who(id).name)} さんへの依頼を、また始めますか？`, "<p>本人は、募集中の案件に応募できるようになります。メールは送りません。</p>", "解除する", () => ad("adminResume", { gid: id }).then(r => ({ ...r, say: "解除しました。" }))),
    intime: id => { const a = adm.rank.checks.find(x => x.id === id); ask("遅れていなかったことにしますか？", `<p>${esc(a.name)} さん、${day(a.date)} ${span(a)}。本人やお客さまに確かめてから押してください。</p>`, "遅れていなかった", () => ad("adminCheck", { appId: id }).then(r => ({ ...r, say: "問題なしにしました。" }))); },
    mark: id => { const a = [...adm.rank.checks, ...adm.rank.tours].find(x => x.id === id), had = a.marks.length, ks = [["遅刻", "5分以上の遅刻", a.began && !had], ["欠席", "集合の時刻までに連絡がなく、来なかった", a.began && !had], ["直前の取り消し", "開始の24時間前を過ぎてからの取り消し", a.soon && !had], ["数えない取り消し", "早めの取り消し、またはほかのガイドに代わった（数えません）", !had], ["苦情", "重い苦情（ガイドに原因があると分かったときだけ）", a.began && !a.marks.includes("苦情")]].filter(k => k[2]);
      if (!ks.length) return toast("このツアーは、もう記録してあります。直すときは、先に「これまでの記録」から取り消してください。");
      ask("記録する", `<p>${esc(a.name)} さん、${day(a.date)} ${span(a)}</p>`, "記録する", async d => { const k = $("[name=mk]:checked", d), x = $("[name=ex]:checked", d); if (!k) { $("#ae", d).textContent = "どれにあたるかを選んでください。"; return null; } const need = !["苦情", "数えない取り消し"].includes(k.value); if (need && !x) { $("#ae", d).textContent = "やむを得ない理由があるかを選んでください。"; return null; } const r = await ad("adminMark", { appId: id, kind: k.value, excuse: need && x.value === "y", memo: $("#mm", d).value }); return { ...r, say: "記録しました。" }; },
        `<fieldset class="field gap"><legend>何がありましたか</legend><div class="opts">${ks.map(k => `<label><input type="radio" name="mk" value="${k[0]}"><span>${k[1]}</span></label>`).join("")}</div></fieldset><fieldset class="field gap" id="exf" hidden><legend>やむを得ない理由がありますか</legend><p class="help">急病・けが・家族の不幸・災害・電車の運休などで、すぐに連絡があったとき</p><div class="opts"><label><input type="radio" name="ex" value="n"><span>ない</span></label><label><input type="radio" name="ex" value="y"><span>ある</span></label></div></fieldset><p class="fine" id="mkn" hidden>この人の担当を外し、報酬は付けません。案件が「募集中」なら、もう一度募集に出ます。</p><div class="field gap"><label for="mm">メモ（本人には見えません）</label><textarea id="mm" rows="2" maxlength="300"></textarea></div>`);
      $$("[name=mk]", $("#dlg")).forEach(i => i.onchange = () => { $("#exf").hidden = ["苦情", "数えない取り消し"].includes(i.value); $("#mkn").hidden = ["遅刻", "苦情"].includes(i.value); }); },
    unmark: (id, b) => { const m = adm.rank.marks.find(x => x.id === id), say = d => { if (d.owe) setTimeout(() => dialog(`<div lang="ja"><h2 id="dlgH">差額を足してください</h2><p>支払い済みのツアーで、${esc(d.name)} さんへの報酬が ${money(d.owe)} 足りていません。スプレッドシートの「追加の支払い」に、この金額を入れてください。</p><div class="acts"><button type="button" class="btn" data-x>閉じる</button></div></div>`), 0); return d.taken ? "記録を取り消しました。別の担当が決まっているので、ツアーの担当は戻していません。" : "記録を取り消しました。"; }; if (m.used) return preview("記録を取り消して、このメールを送りますか？", "adminUnmark", { id }, "送って取り消す", say, b); ask("この記録を取り消しますか？", `<p>${esc(m.name)} さん</p><p class="meta">${esc(m.text)}</p>`, "取り消す", () => ad("adminUnmark", { id }).then(r => ({ ...r, say: r.ok ? say(r.data) : "" }))); },
    skip: i => { const q = adm.rank.pend[i]; ask(q.off ? "予定どおり上げますか？" : q.to ? "今回は下げませんか？" : "今回は何もしませんか？", `<p>${esc(q.name)} さんにメールは送りません。記録は残り、「6か月に3回」の回数には入ります。</p>`, q.off ? "予定どおり上げる" : q.to ? "下げない" : "何もしない", () => ad("adminRank", { gid: q.gid, key: q.key, skip: true }).then(r => ({ ...r, say: "今回はそのままにしました。" }))); },
    rank: (i, b) => { const q = adm.rank.pend[i], go = (pause, x) => preview(q.type === "down" ? "このメールを送って決めますか？" : "このメールを送って、ランクを変えますか？", "adminRank", { gid: q.gid, key: q.key, pause }, "送って決める", () => "決めました。本人にメールを送りました。", x);
      if (q.type !== "down" || (q.to && !q.repeat)) return go(0, b);
      dialog(`<div lang="ja"><h2 id="dlgH">しばらく頼まない期間</h2><p>${q.to ? "6か月のあいだに2回以上あったので、" + (q.off ? "取りやめるのと一緒に、" : "ランクを下げるのと一緒に、") + "依頼を止めることもできます。" : "いちばん下のランクなので、ランクは下がりません。"}確定しているツアーは、そのままです。</p><fieldset class="field gap"><legend>いつまで止めますか</legend><div class="opts">${[...(q.to ? [[0, "止めない"]] : []), [1, "1か月"], [3, "3か月"]].map((k, n) => `<label><input type="radio" name="pz" value="${k[0]}"${n ? "" : " checked"}><span>${k[1]}</span></label>`).join("")}</div></fieldset><div class="acts"><button type="button" class="btn line" data-x>戻る</button><button type="button" class="btn" id="y">メールを確かめる</button></div></div>`, d => $("#y", d).onclick = e => { const v = +$("[name=pz]:checked", d).value; go(v, e.currentTarget); }); },
    cardok: (id, _b, ver = who(id).payout.ver) => who(id).payout.nation !== "other" ? ask("本人に確かめましたか？", "<p>国籍などの答えが、前と変わっています。日本国籍か特別永住者であることを、本人に確かめてから押してください。</p>", "確認した", () => ad("adminPayout", { gid: id, ok: true, ver })) : ask("在留カードを確かめましたか？", `<ul class="dots"><li>名前と顔が本人と合っている</li><li>期限が、入力された日付と同じ（${esc(who(id).payout.visaUntil)}）</li><li>この仕事ができる資格か、裏に「資格外活動許可」がある</li></ul><p>押すとカードの写真は消え、期限だけが残ります。</p>`, "確認した", () => ad("adminPayout", { gid: id, ok: true, ver })),
    cardng: (id, _b, ver = who(id).payout.ver) => ask("出し直してもらいますか？", "<p>本人にメールで知らせます。いまの写真は消えます。</p>", "出し直してもらう", () => ad("adminPayout", { gid: id, ok: false, ver })),
    confirm: (id, b) => busy(b, async () => { const r = await ad("adminConfirm", { appId: id }); if (!r.ok) { if (r.error !== "admin") toast(errText(r.error)); return; } ask("このメールを送って、担当に決めますか？", `<p class="meta">あて先：${esc(r.data.to)}</p>${r.data.note ? `<p class="err">${esc(r.data.note)}</p>` : ""}<pre>${esc(r.data.subject)}\n\n${esc(r.data.body)}</pre>`, "送って決める", () => ad("adminConfirm", { appId: id, body: r.data.body }).then(x => ({ ...x, say: "担当が決まりました。" }))); })
  };
  return { step, list, shrink, pageStart, locked, wait, pageVideo, pagePayout, pagePay, pageAdmin, report, clear, leaveAdmin: () => { adm = null; } };
};
