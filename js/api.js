/* サーバーとのやりとり。API_URL が空なら、この端末の中だけで動く見本になる */
window.API = (function () {
  const url = CONFIG.API_URL, KEY = "okaeri_guide_demo";
  if (url) return { demo: false, call: async (action, p) => {
    try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), ({ sign: 120000, videoChunk: 240000, videoDone: 60000, contract: 45000, register: 60000, payout: 90000 })[action] || 30000);
      const r = await fetch(url, { method: "POST", body: JSON.stringify({ action, ...p }), signal: c.signal }); // 種類を付けないのは、Google 側で止められないようにするため
      const j = await r.json(); clearTimeout(t); return j;
    } catch (e) { return { ok: false, error: "busy" }; }
  } };

  // 見本の契約。住所などの入力は、どこにも保存しない
  let doc = null;
  const loadDoc = () => doc || (doc = new Promise((ok, ng) => { const s = document.createElement("script"); s.src = "js/contract-sample.js"; s.onload = () => ok(window.CONTRACT_SAMPLE); s.onerror = () => { doc = null; ng(); }; document.head.append(s); }));
  const esign = (a, p) => {
    const m = load(), g = m.guides.find(x => x.signToken === p.token), c = window.CONTRACT_SAMPLE;
    if (a === "get") return { ok: true, data: g.contract === "署名済み" ? { status: "signed", id: "OT-SAMPLE", signedAt: g.signedAt } : { status: "viewed", id: "OT-SAMPLE", email: g.email, startRank: g.rank, title: c.title, label: c.label, label_en: c.label_en, ja_html: c.ja_html, en_html: c.en_html, contractHash: "sample" } };
    if (a === "submit") { g.signedAt = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " "); return { ok: true, data: { id: "OT-SAMPLE", signedAt: g.signedAt, mailOk: true } }; }
    if (a === "create") return { ok: true, data: { token: "sample-" + p.guide, expiresAt: new Date(Date.now() + 14 * 864e5).toISOString() } };
    if (a === "status") return g ? { ok: true, data: { status: g.contract === "署名済み" ? "signed" : "viewed" } } : { ok: false, error: "cs_none" };
    return { ok: true, data: {} };
  };
  let mem = null; const codes = {}, pics = {};
  const day = n => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const sample = () => {
    const out = [], plan = { izakaya: [[5, 4], [6, 7], [0, 0], [5, 0]], shibuya: [[5, 2], [6, 0], [3, 0]], shimokita: [[6, 0], [0, 3]], shrine: [[6, 8], [0, 0], [3, 0]] };
    for (const t in plan) { let from = 3; for (const [wd, guests] of plan[t]) { let n = from; while (new Date(day(n)).getUTCDay() !== wd) n++; out.push({ tour: t, date: day(n), guests, need: 1, status: "募集中" }); from = n + 1; } }
    return out;
  };
  const load = () => { if (!mem) { try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} if (!mem || mem.day !== day(0)) mem = { day: day(0), slots: sample(), guides: (mem && mem.guides) || [], apps: (mem && mem.apps) || [], payouts: (mem && mem.payouts) || [], marks: (mem && mem.marks) || [], hist: (mem && mem.hist) || [] }; ["payouts", "marks", "hist"].forEach(k => { if (!mem[k]) mem[k] = []; }); } return mem; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} };
  const ctx = () => { const m = load(); return { now: new Date(), uuid: () => crypto.randomUUID ? crypto.randomUUID() : "demo-" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2), siteUrl: "", lineUrl: "https://line.me/", shift: () => ({ url: "https://okaeritrip.com/staff/", days: 0 }), ownerEmail: "demo", code: () => "000000", allow: () => true, cache: { get: k => codes[k], put: (k, v) => { codes[k] = v; }, remove: k => { delete codes[k]; } }, mail() { return true; }, esign, manual: () => "<p>見本では、マニュアルの中身は出ません。契約書の署名が終わったガイドには、ここに当日のお願いと急ぎの電話番号が出ます。</p>", log: console.error,
    // 見本では、動画もカードの写真も口座番号も残さない
    files: { start: () => "sample", put: (u, at, len, size) => at + len >= size ? { done: true, id: "SAMPLEVIDEO" } : { done: false }, read: () => null, image: (n, v) => { const id = "data:," + Math.random(); pics[id] = v; return id; }, trash() {} },
    db: { bookings: () => [[4, "Viator", "izakaya", "18:00", 4, "Anna S.", "BR-SAMPLE1", "確定"], [9, "自社サイト", "shrine", "09:00", 2, "Chris M.", "OT-SAMPLE2", "確定"], [11, "GetYourGuide", "", "", 0, "", "GYGSAMPLE3", "要確認"]].map(b => ({ date: b[2] ? day(b[0]) : "", source: b[1], tour: b[2], start: b[3], guests: b[4], name: b[5], ref: b[6], status: b[7], memo: b[2] ? "" : "読み取れなかったもの：ツアー・日付・人数" })),
      marks: () => m.marks, addMark: x => m.marks.push(x), updateMark: (i, p) => Object.assign(m.marks.find(x => x.id === i), p), hist: () => m.hist, addHist: x => m.hist.push(x), updateHist: (i, p) => Object.assign(m.hist.find(x => x.id === i), p),
      payouts: () => m.payouts, setPayout: o => { const v = { ...o }; if (v.number) v.number = "0000" + String(v.number).slice(-3); const x = m.payouts.find(q => q.token === v.token); x ? Object.assign(x, v) : m.payouts.push(v); },
      slots: () => m.slots, guides: () => m.guides, apps: () => m.apps, addGuide: g => m.guides.push(g), addApp: a => m.apps.push(a), updateGuide: (t, p) => Object.assign(m.guides.find(g => g.token === t), p), updateApp: (i, p) => Object.assign(m.apps.find(a => a.id === i), p) } }; };
  return { demo: true,
    call: async (action, p) => { if (action === "contract") try { await loadDoc(); } catch (e) { return { ok: false, error: "busy" }; } const r = JSON.parse(JSON.stringify(Core.handle(ctx(), action, p))); save(); return r; },
    advance: token => { const m = load(), g = m.guides.find(x => x.token === token); if (!g) return;
      const po = m.payouts.find(x => x.token === token), st = Core.stepOf(g, po);
      if (st === "video") { g.status = "審査中"; g.video = "https://drive.google.com/file/d/SAMPLEVIDEO/view"; return save(); }
      if (st === "review") { g.status = "登録済み"; g.contract = "署名待ち"; g.signToken = "sample-" + token; return save(); }
      if (st === "contract") { g.signToken = "sample-" + token; g.contract = "署名済み"; g.signedAt = day(0); return save(); }
      if (st === "payout") { const v = { token, name: g.name, status: "確認済み", bank: "見本銀行", bankCode: "0000", branch: "東京支店", branchCode: "001", type: "1", number: "0000123", holder: "ﾐﾎﾝ", nation: "jp", resident: "yes", visa: "", visaUntil: "" }; po ? Object.assign(po, v) : m.payouts.push(v); return save(); }
      if (st === "check") { po.status = "確認済み"; return save(); }
      if (st !== "ok") return;
      m.apps.forEach(a => { if (a.token === token && a.status === "確認中") { const s = m.slots.map(Core.normSlot).find(x => x.id === a.slotId); a.status = "確定"; a.guests = s ? s.guests : 0; a.total = Core.pay({ ...a, guests: a.guests }, g.rank).total; } });
      if (!m.apps.some(a => a.id === "past-" + token.slice(0, 6))) m.apps.push({ id: "past-" + token.slice(0, 6), created: new Date(Date.now() - 12 * 864e5).toISOString(), name: g.name, slotId: "", tour: "shrine", date: day(-6), start: "09:00", end: "13:10", status: "確定", token });
      save(); },
    reset: () => { localStorage.removeItem(KEY); mem = null; } };
})();
