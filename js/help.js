/* 案件ページの下に出る「よくある質問」（#faq）と「その他のお問い合わせ」（#contact）。
   質問と答えは faq.js、お問い合わせの種別と入力の決まりは Core（gas/Core.gs）にある。日本語だけ */
window.makeHelp = function ({ S, esc, call, busy, main }) {
  const DONE = "お問い合わせを受け付けました。内容を確認のうえ、担当者よりご連絡いたします。";
  const BAD = { name: "お名前を入れてください。", email: "メールアドレスの形を確かめてください。", kind: "お問い合わせ種別を選んでください。", message: "お問い合わせ内容を入れてください。" };
  const link = (text, url) => /^(#|https:\/\/)/.test(url) ? `<a href="${url}"${url[0] === "#" ? "" : ' target="_blank" rel="noopener"'}>${text}</a>` : text;
  const answer = a => esc(a).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, x, u) => link(x, u)).replace(/\n/g, "<br>");
  // 1度だけ作り、画面を描き直しても同じものを置き直す。開いた質問や書きかけの文が消えないように
  let el = null, want = "", last = { key: "", id: "" };
  const $ = s => el.querySelector(s);

  function build() {
    el = document.createElement("div"); el.className = "wrap helpbox"; el.lang = "ja";
    const field = (k, label, html) => `<div class="field" data-k="${k}"><label for="h-${k}">${label} <small>必須</small></label>${html}<p class="err" id="h-${k}-e"></p></div>`;
    const at = k => `id="h-${k}" name="${k}" required aria-describedby="h-${k}-e"`;
    el.innerHTML = `<section id="faq" aria-labelledby="faqH"><h2 id="faqH" tabindex="-1">よくある質問</h2>
      ${FAQ.map(g => `<h3>${esc(g.title)}</h3><div class="qa">${g.items.map(i => `<details><summary>${esc(i.q)}</summary><p>${answer(i.a)}</p></details>`).join("")}</div>`).join("")}</section>
      <section id="contact" aria-labelledby="contactH"><h2 id="contactH" tabindex="-1">その他のお問い合わせ</h2>
      <p>お探しの回答が見つかりませんでしたか？<br>よくある質問で解決しなかった場合は、以下のフォームからお問い合わせください。</p>
      <p class="fine">ツアー当日の急ぎの連絡は、フォームではなく、公式 LINE か電話（番号は<a href="#/manual">ガイドマニュアル</a>にあります）でお願いします。</p>
      <form novalidate>${field("name", "お名前", `<input ${at("name")} type="text" autocomplete="name" maxlength="80">`)}${field("email", "メールアドレス", `<input ${at("email")} type="email" autocomplete="email" maxlength="120">`)}
      ${field("kind", "お問い合わせ種別", `<select ${at("kind")}><option value="">選んでください</option>${Core.ASK_KINDS.map(k => `<option>${esc(k)}</option>`).join("")}</select>`)}
      ${field("message", "お問い合わせ内容", `<textarea ${at("message")} rows="6" maxlength="2000"></textarea>`)}
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="sent" role="status"></p><p class="err" id="h-ng" role="alert"></p><button class="btn">送信する</button></form></section>`;
    const f = $("form"), ok = $(".sent"), ng = $("#h-ng"), btn = $("form .btn");
    const show = bad => { el.querySelectorAll("[data-k]").forEach(x => { const k = x.dataset.k, on = bad.includes(k); $(`#h-${k}-e`).textContent = on ? BAD[k] : ""; f.elements[k].setAttribute("aria-invalid", on); }); const b = ["name", "email", "kind", "message"].find(k => bad.includes(k)); if (b) f.elements[b].focus(); };
    f.oninput = e => { ok.textContent = ""; const k = e.target.name; if (BAD[k]) { $(`#h-${k}-e`).textContent = ""; e.target.setAttribute("aria-invalid", false); } };
    f.onsubmit = e => {
      e.preventDefault(); ok.textContent = ng.textContent = "";
      const o = { name: f.elements.name.value, email: f.email.value, kind: f.kind.value, message: f.message.value }, bad = Core.checkAsk(o).bad; show(bad); if (bad.length) return;
      // 同じ中身を送り直したときは同じ番号にする。返事だけが途切れたときに、2通届かないように
      const key = JSON.stringify(o); if (last.key !== key) last = { key, id: crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2, 12) };
      busy(btn, async () => {
        const lock = v => [...f.elements].forEach(x => x.disabled = v);
        btn.textContent = "送信しています"; lock(true);
        const r = await call("contact", { ...o, id: last.id, website: f.website.value }).catch(() => ({ ok: false, error: "busy" }));
        lock(false); btn.textContent = "送信する";
        if (r.ok) { f.kind.value = ""; f.message.value = ""; last = { key: "", id: "" }; ok.textContent = DONE; ok.scrollIntoView({ block: "center" }); return; }
        if (String(r.error).startsWith("ask:")) return show(r.error.slice(4).split(","));
        ng.innerHTML = (r.error === "many" ? "短い時間に送れる数をこえました。1時間ほど待ってから、もう一度お試しください。" : "送信できませんでした。入力した内容は残っています。少し待ってから、もう一度お試しください。") + `続くときは <a href="mailto:${esc(CONFIG.CONTACT_EMAIL)}">${esc(CONFIG.CONTACT_EMAIL)}</a> へお願いします。`;
      });
    };
  }
  const go = () => { const s = want && document.getElementById(want); if (s) s.scrollIntoView(); };
  // 文字や写真の読み込みで位置がずれたら合わせ直す。本人が画面を動かしたら、もう動かさない
  ["pointerdown", "wheel", "touchstart", "keydown"].forEach(n => addEventListener(n, () => { want = ""; }, { passive: true }));
  addEventListener("load", go); if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);

  return {
    add() {
      if (!el) build();
      if (S.me) { const f = $("form"); if (!f.elements.name.value) f.elements.name.value = S.me.profile.name; if (!f.email.value) f.email.value = S.me.profile.email; }
      main.append(el);
    },
    // 描き直す前の位置と入力中の欄を覚えて、あとで戻す
    hold() {
      if (!el || !el.isConnected) return () => {};
      const a = el.contains(document.activeElement) ? document.activeElement : null, y = el.getBoundingClientRect().top, keep = !!a || (scrollY > 0 && y < innerHeight / 2); // 一番上にいる人は、一番上のまま（読み込み中の短い画面から描き直すと、途中まで下がってしまうため）
      return () => { if (!el || !el.isConnected) return; if (a) a.focus({ preventScroll: true }); if (want) go(); else if (keep) scrollBy(0, el.getBoundingClientRect().top - y); };
    },
    jump(id) { want = id; go(); const h = document.getElementById(id + "H"); if (h) h.focus({ preventScroll: true }); },
    leave() { want = ""; },
    clear() { el = null; last = { key: "", id: "" }; }
  };
};
