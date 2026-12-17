/* ガイドマニュアル（#/manual）。本文はサイトには置かず、契約書の署名が終わった人だけ受け口からもらう（gas/Manual.gs）。
   当日に電波が悪くても開けるように、1度見た本文はこの端末に残す。ログアウトか、見られなくなったときに消す */
window.makeManual = function ({ S, store, t, esc, call, main, errText }) {
  let el = null, src = "", state = "", asking = 0;
  const frame = html => { main.innerHTML = `<div class="wrap narrow"><h1>${t("mn.h")}</h1>${html}</div>`; };
  function draw() {
    const kept = store.get("manual"), html = kept && kept.k === S.token ? kept.html : ""; // 控えは、見た本人のログインのあいだだけ使う
    if (!html) {
      if (state === "locked") return frame(`<p class="lead">${t("mn.locked")}</p><p class="acts left"><a class="btn" href="#/start">${t("s.see")}</a></p>`);
      if (!state) return frame(`<div class="empty"><p>${t("load")}</p></div>`);
      frame(`<div class="empty"><p>${esc(errText(state))}</p><button type="button" class="btn line" id="mnAgain">${t("retry")}</button></div>`);
      main.querySelector("#mnAgain").onclick = () => { state = ""; draw(); load(); }; return;
    }
    // 読み直しても中身が同じなら、開いた項目や読んでいる場所を変えない
    if (el && src === html + S.lang && el.isConnected) return;
    if (!el || src !== html + S.lang) {
      el = document.createElement("div"); el.className = "wrap narrow man"; src = html + S.lang;
      el.innerHTML = `<h1>${t("mn.h")}</h1>${S.lang === "ja" ? "" : `<p class="fine">${t("mn.ja")}</p>`}<div lang="ja">${html}</div>`;
      el.querySelectorAll("[data-to]").forEach(b => b.onclick = () => { const h = el.querySelector("#m-" + b.dataset.to); if (h) { h.scrollIntoView(); h.focus({ preventScroll: true }); } });
    }
    main.replaceChildren(el);
  }
  async function load() {
    const at = ++asking, r = await call("manual"); if (at !== asking || r.error === "stale") return;
    if (r.ok) { state = ""; store.set("manual", { k: S.token, html: r.data.html }); } else { state = r.error; if (r.error === "locked") store.set("manual", null); }
    if (/^#\/?manual$/.test(location.hash)) draw();
  }
  return {
    page(stay) {
      if (!S.token) return frame(`<p class="lead">${t("mn.login")}</p><p class="acts left"><a class="btn" href="#/login">${t("login.h")}</a></p>`);
      if (stay !== true) { state = ""; draw(); load(); } else draw();
    },
    clear() { el = null; src = ""; state = ""; asking++; }
  };
};
