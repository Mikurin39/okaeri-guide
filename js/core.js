/* 案件・応募の決まりごと（画面・Google・試験で同じものを使う）。
   ここを直したら `node dev/sync.mjs` で site/js/core.js に写す。 */
var Core = (function () {
  var TOURS = {
    izakaya:   { ja: '新宿はしご酒',       en: 'Shinjuku izakaya crawl',     start: '18:00', end: '21:00', minAge: 20,
                 meetJa: '思い出横丁（新宿駅西口の近く）', meetEn: 'Omoide Yokocho, near Shinjuku Station West Exit', endJa: 'ゴールデン街', endEn: 'Golden Gai' },
    shibuya:   { ja: '渋谷はしご酒',       en: 'Shibuya bar hop',            start: '17:30', end: '20:40', minAge: 20, two: 7,
                 meetJa: '壁画「明日の神話」の前（JR渋谷駅とマークシティの間の通路）', meetEn: '"Myth of Tomorrow" mural, between JR Shibuya Station and Mark City', endJa: 'のんべい横丁', endEn: 'Nonbei Yokocho' },
    shimokita: { ja: '下北沢さんぽ',       en: 'Shimokitazawa walk',         start: '11:00', end: '13:40', minAge: 18, two: 7,
                 meetJa: '下北沢駅 小田急線 東口改札', meetEn: 'Shimokitazawa Station, Odakyu Line East Gate', endJa: 'シュークリームのお店（世田谷代田駅まで歩いて4分）', endEn: 'The cream puff shop (4 min walk to Setagaya-Daita Station)' },
    shrine:    { ja: '明治神宮と浅草寺',   en: 'Meiji Jingu and Senso-ji',   start: '09:00', end: '13:10', minAge: 18, two: 9,
                 meetJa: 'JR原宿駅 西口', meetEn: 'JR Harajuku Station, West Exit', endJa: '浅草寺の近く', endEn: 'Near Senso-ji' }
  };
  // ガイドの評価制度 第9版（2026-11-30）
  var RATES = { '白': 1300, '緑': 1400, 'ゴールド': 1500, 'プラチナ': 1600, 'ブラック': 1800 };
  // 12/22 に名前を変えた。前の名前 → 今の名前（表の古い値を一度だけ置きかえるのに使う。「緑」は前と今で意味がちがうので注意）
  var OLD_RANK = { '緑': '白', '青': '緑', '銀': 'ゴールド', '黒': 'プラチナ', '金': 'ブラック' };
  var BIG_GROUP = 6, BIG_PLUS = 700;
  var ACTIVE = ['確認中', '確定'];
  // 期限が切れる・あとで見られなくなるリンク
  var EXPIRING = /(^|\.)(gigafile\.nu|samsungcloud\.com|firestorage\.(jp|com)|wetransfer\.com|we\.tl|transfer\.sh|datadeliver\.net|filestorage\.ai)$/i;

  var VIDEO_MAX = 300 * 1024 * 1024, CHUNK = 6 * 1024 * 1024; // 分ける大きさは、Google の決まりで 256KB の倍数にする

  var EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

  // サイトの「その他のお問い合わせ」。種別を変えるときは、ここだけ直す
  var ASK_KINDS = ['ツアー案件・応募について', '報酬・振込について', 'ツアー当日の対応について', 'キャンセルについて', 'アカウント・登録情報について', 'サイトの不具合について', 'その他'];
  function checkAsk(o) {
    o = o || {};
    var v = { name: clean(o.name, 80).replace(/\s+/g, ' '), email: clean(o.email, 120), kind: clean(o.kind, 40), message: clean(o.message, 2000) }, bad = [];
    if (!v.name) bad.push('name'); if (!EMAIL.test(v.email)) bad.push('email'); if (ASK_KINDS.indexOf(v.kind) < 0) bad.push('kind'); if (!v.message) bad.push('message');
    return { value: v, bad: bad };
  }

  function fail(code) { var e = new Error(code); e.code = code; throw e; }
  function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max || 200); }
  function pad(n) { return ('0' + n).slice(-2); }
  function normDate(v) { var m = String(v).match(/^\s*(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/); return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) : ''; }
  function normTime(v) { var m = String(v).match(/^\s*(\d{1,2}):(\d{2})/); return m ? pad(m[1]) + ':' + m[2] : ''; }
  function ms(date, time) { return Date.parse(date + 'T' + time + ':00+09:00'); }
  function minutes(s) { return (ms(s.date, s.end) - ms(s.date, s.start)) / 60000; }
  function tourKey(v) {
    v = clean(v, 60);
    if (Object.prototype.hasOwnProperty.call(TOURS, v)) return v;
    for (var k in TOURS) if (TOURS[k].ja === v) return k;
    return '';
  }
  // シートの1行 → 案件。日付かツアー名が読めない行は無視する
  function normSlot(r) {
    var t = tourKey(r.tour), d = normDate(r.date);
    if (!t || !d) return null;
    var s = { tour: t, date: d, start: normTime(r.start) || TOURS[t].start, end: normTime(r.end) || TOURS[t].end,
      guests: parseInt(r.guests, 10) || 0, need: parseInt(r.need, 10) || 1, open: clean(r.status) === '募集中' };
    s.id = t + '_' + d + '_' + s.start;
    return s;
  }
  function pay(slot, rank) {
    var base = RATES[rank] || RATES['白'], plus = slot.guests >= BIG_GROUP ? BIG_PLUS : 0, min = minutes(slot);
    return { base: base, plus: plus, minutes: min, total: Math.round((base + plus) * min / 60) };
  }
  function overlap(a, b) { return a.date === b.date && ms(a.date, a.start) < ms(b.date, b.end) && ms(b.date, b.start) < ms(a.date, a.end); }

  // 翌月25日。土日なら、その前の平日（契約書 第7条の「翌月末日までに」の中におさまる）。
  // 25日が日曜だと23日（金）になる。2月・9月・11月の23日は祝日なので、さらに前の日にする
  function payDate(date) {
    var d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 25)), back = function () { d = new Date(d.getTime() - 86400000); };
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) back();
    if (d.getUTCDate() === 23 && [2, 9, 11].indexOf(d.getUTCMonth() + 1) >= 0) back();
    return d.toISOString().slice(0, 10);
  }

  function videoProblem(url) {
    url = clean(url, 500);
    var m = url.match(/^https:\/\/([^\/?#\s]+)([^\s]*)$/i);
    if (!m || !/\./.test(m[1]) || /@/.test(m[1])) return 'video_url';
    if (EXPIRING.test(m[1].split(':')[0])) return 'video_expires';
    return '';
  }
  // 写真について付けたチェック（任意）。slr＝一眼レフを持っている、photo＝フォトツアーのガイドにも興味がある
  function cams(v) { return (Array.isArray(v) ? v : String(v || '').split(',')).filter(function (k, i, a) { return ['slr', 'photo'].indexOf(k) >= 0 && a.indexOf(k) === i; }); }
  function checkProfile(p) {
    p = p || {};
    var o = {
      name: clean(p.name, 80), email: clean(p.email, 120).toLowerCase(), station: clean(p.station, 60),
      age: p.age === '18-19' ? '18-19' : p.age === '20+' ? '20+' : '',
      english: ['basic', 'daily', 'work', 'native'].indexOf(p.english) >= 0 ? p.english : '',
      languages: clean(p.languages, 120),
      experience: ['none', 'some', 'pro'].indexOf(p.experience) >= 0 ? p.experience : '',
      camera: cams(p.camera),
      tours: (Array.isArray(p.tours) ? p.tours : []).filter(function (t) { return Object.prototype.hasOwnProperty.call(TOURS, t); }),
      times: (Array.isArray(p.times) ? p.times : []).filter(function (t) { return ['wd_day', 'wd_night', 'we_day', 'we_night'].indexOf(t) >= 0; }),
      note: clean(p.note, 600), canWork: p.canWork === true, privacy: p.privacy === true, lang: p.lang === 'en' ? 'en' : 'ja'
    };
    var bad = [];
    ['name', 'station', 'age', 'english', 'experience'].forEach(function (k) { if (!o[k]) bad.push(k); });
    if (!EMAIL.test(o.email)) bad.push('email');
    if (!o.canWork) bad.push('canWork');
    if (!o.privacy) bad.push('privacy');
    return { value: o, bad: bad };
  }

  // 「有料で20回以上・全国通訳案内士」と答えた人は、緑から始められるので、証明の写真を出してもらう
  var PROOF = /^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/;
  function proofOk(v) { return typeof v === 'string' && v.length < 1400000 && PROOF.test(v); }
  // 紹介コード。登録のときに表へ書いたものを使う（まだない人は、番号から同じ作り方で出す）
  function refCode(g) { return g.refCode || 'OT' + String(g.gid || '').replace(/[^0-9a-f]/gi, '').slice(0, 8).toUpperCase(); }

  /* ---- 口座と在留カード ---- */
  var KANA = { 'ガ':'ｶﾞ','ギ':'ｷﾞ','グ':'ｸﾞ','ゲ':'ｹﾞ','ゴ':'ｺﾞ','ザ':'ｻﾞ','ジ':'ｼﾞ','ズ':'ｽﾞ','ゼ':'ｾﾞ','ゾ':'ｿﾞ','ダ':'ﾀﾞ','ヂ':'ﾁﾞ','ヅ':'ﾂﾞ','デ':'ﾃﾞ','ド':'ﾄﾞ','バ':'ﾊﾞ','ビ':'ﾋﾞ','ブ':'ﾌﾞ','ベ':'ﾍﾞ','ボ':'ﾎﾞ','パ':'ﾊﾟ','ピ':'ﾋﾟ','プ':'ﾌﾟ','ペ':'ﾍﾟ','ポ':'ﾎﾟ','ヴ':'ｳﾞ' };
  (function () { var z = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン', h = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ'; for (var i = 0; i < z.length; i++) KANA[z[i]] = h[i];
    var sm = 'ァィゥェォッャュョヮヵヶ', bg = 'ｱｲｳｴｵﾂﾔﾕﾖﾜｶｹ'; for (i = 0; i < sm.length; i++) KANA[sm[i]] = bg[i]; KANA['ヲ'] = 'ｵ'; KANA['ヰ'] = 'ｲ'; KANA['ヱ'] = 'ｴ'; })();
  // 銀行の振込ファイルで使える半角の文字にそろえる。使えない文字があれば空を返す
  function bankName(v) {
    v = clean(v, 80).normalize('NFKC').toUpperCase().replace(/[\u3041-\u3096]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 96); });
    var o = ''; for (var i = 0; i < v.length; i++) { var c = v[i]; o += KANA[c] || (/[ー‐−–—]/.test(c) ? '-' : /[・.]/.test(c) ? '.' : /\s/.test(c) ? ' ' : c); }
    o = o.replace(/ +/g, ' ').trim();
    return /^[ｱ-ﾝﾞﾟA-Z0-9 ()\/.\-]{1,48}$/.test(o) ? o : '';
  }
  var VISAS = ['permanent', 'spouse', 'student', 'dependent', 'working', 'holiday', 'other'];
  function checkPayout(p, today) {
    p = p || {};
    var num = function (v, n) { v = clean(v, 20).normalize('NFKC').replace(/[^0-9]/g, ''); return v.length === n ? v : ''; }, raw = clean(p.number, 20).normalize('NFKC').replace(/[\s-]/g, '');
    var o = { bank: clean(p.bank, 40), bankCode: num(p.bankCode, 4), branch: clean(p.branch, 40), branchCode: num(p.branchCode, 3), type: ['1', '2', '4'].indexOf(String(p.type)) >= 0 ? String(p.type) : '',
      number: /^\d{4,7}$/.test(raw) ? ('0000000' + raw).slice(-7) : '', holder: bankName(p.holder),
      nation: ['jp', 'special', 'other'].indexOf(p.nation) >= 0 ? p.nation : '', resident: p.resident === 'yes' || p.resident === 'no' ? p.resident : '', visa: '', visaUntil: '' };
    if (o.nation === 'other') { o.visa = VISAS.indexOf(p.visa) >= 0 ? p.visa : ''; o.visaUntil = normDate(p.visaUntil); }
    var bad = ['bank', 'bankCode', 'branch', 'branchCode', 'type', 'number', 'holder', 'nation', 'resident'].filter(function (k) { return !o[k]; });
    if (o.nation === 'other') { if (!o.visa) bad.push('visa'); if (!o.visaUntil || o.visaUntil < today) bad.push('visaUntil'); }
    return { value: o, bad: bad };
  }
  function jst(now) { return new Date(now.getTime() + 9 * 3600000).toISOString(); }
  function payoutOf(ctx, g) { return ctx.db.payouts().filter(function (x) { return x.token === g.token; })[0] || null; }
  // いまどこまで進んだか。この順に開く：動画 → 審査 → 契約書 → 口座 → 口座の確認 → 案件
  function stepOf(g, po) {
    if (g.status === '見送り') return 'no';
    if (g.status === '動画待ち') return 'video';
    if (g.status !== '登録済み') return 'review';
    if (g.contract !== '署名済み') return 'contract';
    if (!po || po.status === '出し直し') return 'payout';
    return po.status === '確認済み' ? 'ok' : 'check';
  }
  function visaOver(po, date) { return !!po && po.nation === 'other' && (!po.visaUntil || po.visaUntil < date); }

  /* ---- 毎月の支払い ---- */
  // ランクが上がる条件（契約書の別紙と同じ）
  var CLIMB = [['緑', 3, 1], ['ゴールド', 10, 3], ['プラチナ', 25, 8], ['ブラック', 50, 15]];
  // その人が、いま何回・何件で、次のランクまであとどれだけか。中止の回と、まだ終わっていない回は数えない
  function grow(g, apps, now) {
    var tours = int(g.toursAdd) + apps.filter(function (a) { var d = normDate(a.date), e = normTime(a.end); return a.token === g.token && on(a) && a.done !== '確認' && d && e && ms(d, e) < now.getTime(); }).length;
    var stars = int(g.stars), rank = RATES[g.rank] ? g.rank : '白', order = Object.keys(RATES), next = null, reach = rank;
    CLIMB.forEach(function (c) {
      if (order.indexOf(c[0]) <= order.indexOf(rank)) return;
      var left = { tours: Math.max(0, c[1] - tours), stars: Math.max(0, c[2] - stars) };
      if (!next) next = { rank: c[0], rate: RATES[c[0]], tours: c[1], stars: c[2], left: left };
      if (!left.tours && !left.stars) reach = c[0];
    });
    return { tours: tours, stars: stars, rank: rank, rate: RATES[rank], next: next, reach: reach === rank ? '' : reach };
  }
  /* ---- 遅刻・取り消しの記録と、ランクの上げ下げ（契約書 第15条） ---- */
  // LATE・ABSENT・GONE・CLAIM は契約書 第15条1。FREE は、早めの取り消しと、ほかのガイドに代わった回（数えない）
  var LATE = '遅刻', ABSENT = '欠席', GONE = '直前の取り消し', CLAIM = '苦情', FREE = '数えない取り消し', KINDS = [LATE, ABSENT, GONE, CLAIM, FREE];
  var LATE_MIN = 5, BACK_TOURS = 3, EXCUSE_MAX = 3, EXCUSE_MONTHS = 6, CHECK_DAYS = 30;
  var ATTEND = [LATE, ABSENT, GONE], NOT_DONE = [ABSENT, GONE, FREE]; // NOT_DONE は、その人が案内していない回
  function stamp(v) { var m = String(v == null ? '' : v).match(/^\s*(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})[ T](\d{1,2}):(\d{2})/); return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) + 'T' + pad(m[4]) + ':' + m[5] : ''; }
  function at(v) { v = stamp(v); return v ? ms(v.slice(0, 10), v.slice(11)) : 0; }
  function nowStamp(now) { return jst(now).slice(0, 16); }
  function month1(date) { var y = +date.slice(0, 4), m = +date.slice(5, 7); return (m === 12 ? y + 1 : y) + '-' + pad(m === 12 ? 1 : m + 1) + '-01'; }
  function monthsBefore(date, n) { var d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1 - n, 1)), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); return d.toISOString().slice(0, 8) + pad(Math.min(last, +date.slice(8, 10))); }
  // その日のツアーに使うランク。上がる日（nextFrom）が決まっていれば、その日からのツアーは新しいランク
  function rankOn(g, date) { var n = normDate(g.nextFrom); return RATES[g.nextRank] && n && normDate(date) >= n ? g.nextRank : RATES[g.rank] ? g.rank : '白'; }
  function paused(g, now) { var d = normDate(g.pause); return d && d >= jst(now).slice(0, 10) ? d : ''; }
  function startMs(a) { return ms(normDate(a.date), normTime(a.start)); }
  function endMs(a) { return ms(normDate(a.date), normTime(a.end)); }
  // 「着きました」が無いか、5分以上遅れて押した回。運営が確かめるまで残る
  function unsure(a, marks, now) {
    var b = startMs(a) + LATE_MIN * 60000, t = now.getTime();
    if (!on(a) || a.checked || !(b <= t) || t - b > CHECK_DAYS * 86400000) return '';
    if (marks.some(function (m) { return m.appId === a.id && m.state !== '取り消し' && ATTEND.indexOf(m.kind) >= 0; })) return '';
    return !a.arrived ? 'none' : at(a.arrived) >= b ? 'late' : '';
  }
  // ひとりの、いまの状態と、次に決めること（下げる・戻す・上げる）。決めるのは運営で、ここは数えるだけ
  function standing(g, apps, marks, hist, now) {
    var order = Object.keys(RATES), cur = rankOn(g, '9999-12-31'), has = function (a, b) { return a.indexOf(b) >= 0; }, ids = function (x) { return String(x.marks || '').split(',').filter(String); };
    var mine = marks.filter(function (m) { return m.token === g.token && m.state !== '取り消し'; }).sort(function (a, b) { return (normDate(a.date) + a.created).localeCompare(normDate(b.date) + b.created); });
    var h = hist.filter(function (x) { return x.token === g.token && x.type !== '無効'; }), used = [], skipA = [], skipB = [], orig = '', top = '', base = 0, day0 = jst(now).slice(0, 10), real = rankOn(g, day0), plan = cur !== real; // plan は、上がる予定が決まっている人
    h.forEach(function (x) {
      if (x.type === '下げた' || x.type === '依頼停止') used = used.concat(ids(x));
      if (x.type === '下げなかった') { if (x.rule === 'b') skipB = skipB.concat(ids(x)); else skipA = skipA.concat(ids(x)); }
      if (x.type === '下げた') { if (!orig) orig = x.from; if (!top) top = x.from; base = Math.max(base, at(x.upto)); }
      if (x.type === '戻した') { base = Math.max(base, at(x.upto)); if (order.indexOf(x.to) >= order.indexOf(orig)) orig = ''; if (normDate(x.start) <= day0 && order.indexOf(x.to) >= order.indexOf(top)) top = ''; }
      if (x.type === '上げた') { orig = ''; top = ''; } // 上がるのは、元のランクに戻ったあとだけ
    });
    if (top && order.indexOf(real) >= order.indexOf(top)) top = '';
    if (orig && order.indexOf(cur) >= order.indexOf(orig)) orig = ''; // 表で手で直したとき
    var bad = mine.filter(function (m) { return m.kind !== FREE && !m.excuse; });
    // 同じツアーのことは、いくつあっても1回と数える
    var usedApp = mine.filter(function (m) { return has(used, m.id); }).map(function (m) { return m.appId; }), wait = bad.filter(function (m) { return !has(usedApp, m.appId) && !has(skipA, m.id); });
    var times = function (date) { var from = monthsBefore(date, EXCUSE_MONTHS), s = {}; bad.forEach(function (m) { var d = normDate(m.date); if (d > from && d <= date) s[m.appId] = 1; }); return Object.keys(s).length; };
    var pool = mine.filter(function (m) { return has(ATTEND, m.kind) && !has(used, m.id) && !has(wait, m); }), many = [];
    pool.forEach(function (m) { var from = monthsBefore(normDate(m.date), EXCUSE_MONTHS), w = pool.filter(function (x) { var d = normDate(x.date); return d > from && d <= normDate(m.date); }); if (w.length >= EXCUSE_MAX && w.some(function (x) { return !has(skipB, x.id); })) many = w; });
    var o = { rank: RATES[g.rank] ? g.rank : '白', orig: orig, top: top, left: 0, wait: 0, pending: null }, low = plan ? real : order[order.indexOf(cur) - 1] || '';
    // 取り消しは、ツアーの日より前に記録されることがある。早いほうの時刻から数え直す
    bad.forEach(function (m) { base = Math.max(base, Math.min(at(m.date + 'T' + (normTime(m.end) || '23:59')) || Infinity, at(m.created) || Infinity)); });
    if (wait.length) o.pending = { type: 'down', rule: 'a', marks: wait.filter(function (m) { return m.appId === wait[0].appId; }), from: cur, to: low };
    else if (many.length) o.pending = { type: 'down', rule: 'b', marks: many, from: cur, to: low };
    if (orig) {
      var done = apps.filter(function (a) { return a.token === g.token && on(a) && a.done !== '確認' && endMs(a) > base && endMs(a) < now.getTime(); }).sort(function (a, b) { return endMs(a) - endMs(b); }), three = done.slice(0, BACK_TOURS);
      o.left = Math.max(0, BACK_TOURS - done.length); o.wait = three.filter(function (a) { return unsure(a, marks, now); }).length;
      if (!o.pending && !o.left && !o.wait && !g.nextRank) { var l = three[BACK_TOURS - 1]; o.pending = { type: 'back', marks: [], from: cur, to: order[order.indexOf(cur) + 1], start: month1(normDate(l.date)), upto: normDate(l.date) + 'T' + normTime(l.end), tours: three.map(function (a) { return a.id; }) }; }
    } else if (!o.pending && !g.nextRank) {
      var today = jst(now).slice(0, 10), was = grow(Object.assign({}, g, normDate(g.starsAt).slice(0, 7) === today.slice(0, 7) ? { stars: String(Math.min(int(g.starsWas), int(g.stars))) } : {}), apps, new Date(ms(today.slice(0, 7) + '-01', '00:00') - 1000)), is = grow(g, apps, now);
      if (was.reach) o.pending = { type: 'up', marks: [], from: cur, to: was.reach, start: today.slice(0, 7) + '-01', grow: was };
      else if (is.reach) o.pending = { type: 'up', marks: [], from: cur, to: is.reach, start: month1(today), grow: is };
    }
    var q = o.pending; if (q) { q.off = q.type === 'down' && plan; q.repeat = q.type === 'down' && times(normDate(q.marks[q.marks.length - 1].date)) >= 2; q.key = [q.type, q.rule || '', q.from, q.to, q.start || '', q.marks.map(function (m) { return m.id; }).join('.'), (q.tours || []).join('.')].join('|'); }
    return o;
  }
  function markText(m, en) {
    var T = TOURS[m.tour], n = { '遅刻': 'late arrival (5 minutes or more)', '欠席': 'absence without contacting us by the meeting time', '直前の取り消し': 'cancellation less than 24 hours before the start', '苦情': 'serious complaint' }, j = { '遅刻': '5分以上の遅刻', '欠席': '集合時刻までに連絡のない欠席', '直前の取り消し': '開始の24時間前を過ぎてからの取り消し', '苦情': 'お客さまやお店からの重い苦情' }; n[FREE] = 'cancellation (not counted)'; j[FREE] = '数えない取り消し（早めの取り消し・ほかのガイドに交代）';
    if (m.excuse && m.kind === ABSENT) { n[ABSENT] = 'absence'; j[ABSENT] = '欠席'; }
    return en ? normDate(m.date) + ' ' + (T ? T.en : '') + ': ' + n[m.kind] : normDate(m.date) + ' ' + (T ? T.ja : '') + '：' + j[m.kind];
  }
  var EN_RANK = { '白': 'White', '緑': 'Green', 'ゴールド': 'Gold', 'プラチナ': 'Platinum', 'ブラック': 'Black' };
  // ランクが変わるとき・しばらく頼まないときに、本人へ送るメール
  function rankMail(g, q, pause, url) {
    var en = g.lang === 'en', low = q.type === 'down' && q.to, list = q.marks.map(function (m) { return (en ? '- ' : '・') + markText(m, en); }).join('\n'), rk = function (r) { return en ? EN_RANK[r] + ' (JPY ' + yen(RATES[r]) + ' per hour)' : r + 'ランク（1時間 ' + yen(RATES[r]) + '円）'; };
    if (q.type !== 'down') {
      var back = q.type === 'back';
      return en ? { subject: 'Okaeri Trip: your rank is going up', body: 'Hi ' + g.name + ',\n\n' + (back ? 'You completed 3 paid tours in a row without any issues. Thank you. Your rank will be restored by one.' : 'You have met the conditions for the next rank. Thank you for your work.') + '\n\n' + rk(q.from) + '\n-> ' + rk(q.to) + '\n\nThis applies to tours held on or after ' + q.start + '. Tours whose fee we have already told you keep that fee.\n\nOkaeri Trip' }
        : { subject: '【Okaeri Trip】ランクが上がるお知らせ', body: g.name + ' 様\n\n' + (back ? '有料ツアーを3回続けて、問題なく担当していただきました。ありがとうございます。ランクを1つ戻します。' : 'ランクが上がる条件を満たしました。いつもありがとうございます。') + '\n\n' + rk(q.from) + '\n→ ' + rk(q.to) + '\n\n' + q.start + ' 以降に行うツアーから使います。すでに報酬の額をお知らせしたツアーは、その額のままです。\n\nOkaeri Trip' };
    }
    var why = q.rule === 'b' ? (en ? 'The following happened 3 or more times within 6 months.' : '6か月のあいだに、次のことが合わせて3回以上ありました。') : (en ? 'The following happened.' : '次のことがありました。');
    if (en) return { subject: 'Okaeri Trip: about your ' + (low ? 'rank' : 'tour requests'), body: 'Hi ' + g.name + ',\n\n' + why + '\n' + list + '\n\n' + (low ? (q.off ? 'Under Article 15 of the agreement, we are calling off the rank change we told you about. Your rank stays at ' + rk(q.to) + '.\n\nTours already confirmed keep their fee.' : 'Under Article 15 of the agreement, your rank goes down by one.\n' + rk(q.from) + '\n-> ' + rk(q.to) + '\n\nThe new rate applies to tours assigned after this message. Tours already confirmed keep their fee.') + '\nAfter 3 paid tours in a row without any issues, your rank goes up by one from the following month. You can see how many are left on the Pay page.\n' + url + '#/pay\n' : '') + (pause ? (low ? '\n' : '') + 'Under Article 15, we will not ask you to take new tours until ' + pause + '. Tours already confirmed stay as they are.\n' : '') + '\nIf anything here is not correct, please reply to this email.\n\nOkaeri Trip' };
    return { subject: low && q.off ? '【Okaeri Trip】ランクの変更を取りやめるお知らせ' : low ? '【Okaeri Trip】ランクが下がるお知らせ' : '【Okaeri Trip】ツアーの依頼をしばらくお休みするお知らせ', body: g.name + ' 様\n\n' + why + '\n' + list + '\n\n' + (low ? (q.off ? '契約書の第15条により、お知らせしていたランクの変更を取りやめます。ランクは、いまの' + rk(q.to) + 'のままです。\n\nすでに確定しているツアーの報酬は変わりません。' : '契約書の第15条により、ランクを1つ下げます。\n' + rk(q.from) + '\n→ ' + rk(q.to) + '\n\n新しい時給は、このお知らせのあとに担当が決まったツアーから使います。すでに確定しているツアーの報酬は変わりません。') + '\n有料ツアーを3回続けて問題なく終えると、翌月から1つ上がります。あと何回かは、「報酬」のページで見られます。\n' + url + '#/pay\n' : '') + (pause ? (low ? '\n' : '') + '契約書の第15条により、' + pause + ' まで、新しいツアーの担当をお願いしません。すでに確定しているツアーは、そのままお願いします。\n' : '') + '\n事実とちがうところがあれば、このメールに返信してください。\n\nOkaeri Trip' };
  }
  // 取り消すと元に戻すべき、ランクの決定。ほかの記録だけでも成り立つ決定は、そのまま残す
  function decided(m, marks, hist) {
    var live = function (id) { return marks.some(function (x) { return x.id === id && x.id !== m.id && x.state !== '取り消し'; }); };
    return hist.filter(function (x) { var l = String(x.marks || '').split(','); return x.token === m.token && (x.type === '下げた' || x.type === '依頼停止') && l.indexOf(m.id) >= 0 && l.filter(live).length < (x.rule === 'b' ? EXCUSE_MAX : 1); })[0] || null;
  }
  // 取り消す降格（h）のあとに何があったか。over＝元のランクに戻った記録、later＝戻る前にまた下がった記録、owing＝戻ったあとも残っていた元のランク、plan＝取りやめた予定の日
  function after(g, h, hist) {
    var order = Object.keys(RATES), ix = function (r) { return order.indexOf(r); }, v = { h: h, down: !!h && h.type === '下げた', over: null, later: null, owing: '', plan: '' }; if (!v.down) return v;
    var l = hist.filter(function (x) { return x.token === g.token && x.type !== '無効'; }), i = l.indexOf(h), t = ''; v.plan = normDate(h.start);
    l.forEach(function (x, n) {
      if (n <= i || v.over) return; if (x.type === '下げた' && !v.later) v.later = x;
      if ((x.type === '戻した' || x.type === '上げた') && ix(x.to) >= ix(h.from) && !l.some(function (y, k) { return k > n && y.type === '下げた' && normDate(y.start) && normDate(y.start) === normDate(x.start); })) v.over = x;
    });
    if (v.over) { l.slice(0, l.indexOf(v.over) + 1).forEach(function (x) { if (x.type === '下げた') t = t || x.from; if (x.type === '上げた' || (x.type === '戻した' && ix(x.to) >= ix(t))) t = ''; }); v.owing = t; }
    return v;
  }
  // まちがって下げていたあいだに確定した回と、本当の額
  function shorted(g, v, apps) {
    var order = Object.keys(RATES), h = v.h, later = v.later;
    return !v.down ? [] : apps.filter(function (a) {
      var d = normDate(a.date), c = at(a.confirmedAt); if (a.token !== g.token || !on(a) || !RATES[a.rankUsed] || !(c >= at(h.created))) return false;
      if (v.plan && d < v.plan && !(later && c >= at(later.created))) return false; // 上がる予定の日より前は、もとから前のランクの額
      return order.indexOf(a.rankUsed) < order.indexOf(v.over && d >= normDate(v.over.start) ? v.owing : h.from);
    }).map(function (a) {
      var r = v.plan && !later ? h.from : order[order.indexOf(a.rankUsed) + 1];
      return { a: a, was: int(a.total), rank: r, now: pay({ date: normDate(a.date), start: normTime(a.start), end: normTime(a.end), guests: int(a.guests) }, r).total };
    }).filter(function (x) { return x.now > x.was; });
  }
  function fixMail(g, marks, rank, less, from) {
    var fee = (less || []).map(function (x) { var T = TOURS[x.a.tour]; return g.lang === 'en' ? '- ' + normDate(x.a.date) + ' ' + T.en + ': JPY ' + yen(x.was) + ' -> JPY ' + yen(x.now) + (x.a.paid ? ' (already paid; we will add the difference to your next payment)' : '') : '・' + normDate(x.a.date) + ' ' + T.ja + '：' + yen(x.was) + '円 → ' + yen(x.now) + '円' + (x.a.paid ? '（支払い済みのため、差額を次の支払いに足します）' : ''); }).join('\n');
    var en = g.lang === 'en', list = marks.map(function (m) { return (en ? '- ' : '・') + markText(m, en); }).join('\n');
    var back = !rank ? '' : from ? (en ? '\n\nThe rank change we called off is back on. Tours on or after ' + from + ' use ' + EN_RANK[rank] + ' (JPY ' + yen(RATES[rank]) + ' per hour).' : '\n\n取りやめたランクの変更を、元の予定に戻します。' + from + ' 以降のツアーから、' + rank + 'ランク（1時間 ' + yen(RATES[rank]) + '円）です。')
      : en ? '\n\nYour rank goes back up to ' + EN_RANK[rank] + ' (JPY ' + yen(RATES[rank]) + ' per hour).' : '\n\nランクを戻し、' + rank + 'ランク（1時間 ' + yen(RATES[rank]) + '円）にします。';
    return en ? { subject: 'Okaeri Trip: we corrected your record', body: 'Hi ' + g.name + ',\n\nWe removed the following from your record.\n' + list + back + (fee ? '\n\nWe also correct the fee for these tours.\n' + fee : '') + '\n\nWe are sorry for the mistake.\n\nOkaeri Trip' }
      : { subject: '【Okaeri Trip】記録を直したお知らせ', body: g.name + ' 様\n\n次の記録を取り消しました。\n' + list + back + (fee ? '\n\n次のツアーの報酬も直します。\n' + fee : '') + '\n\nまちがった記録をしてしまい、申し訳ありませんでした。\n\nOkaeri Trip' };
  }
  function pendings(db, now) {
    var apps = db.apps(), marks = db.marks(), hist = db.hist();
    return db.guides().filter(function (g) { return g.status === '登録済み'; }).map(function (g) { return { g: g, s: standing(g, apps, marks, hist, now) }; }).filter(function (x) { return x.s.pending; });
  }
  function pendText(x) {
    var q = x.s.pending, r = q.from + (q.to ? ' → ' + q.to : ''); if (q.type === 'up') return x.g.name + '：' + r + '（上がる条件を満たしました。有料ツアー' + q.grow.tours + '回・★5が' + q.grow.stars + '件）';
    if (q.type === 'back') return x.g.name + '：' + r + '（有料ツアーを3回続けて、問題なく終えました）';
    return x.g.name + '：' + (q.to ? r : 'いちばん下のランクなので、しばらく頼まないかを決める') + '（' + q.marks.map(function (m) { return markText(m); }).join('、') + '）';
  }
  // 5分ごとに呼ぶ。開始から5分たっても「着きました」が無い回を、1回だけ知らせる
  function late(db, now) {
    var marks = null; return db.apps().filter(function (a) { if (!on(a) || a.arrived || a.nudged || a.checked) return false; var b = startMs(a) + LATE_MIN * 60000, t = now.getTime(); if (!(b <= t && t < endMs(a))) return false; marks = marks || db.marks(); return unsure(a, marks, now) === 'none'; });
  }
  // 上がる日が来た人の「ランク」を、新しいランクに書きかえる
  function settle(db, now) { var today = jst(now).slice(0, 10); db.guides().forEach(function (g) { var d = normDate(g.nextFrom); if (RATES[g.nextRank] && d && d <= today) db.updateGuide(g.token, { rank: g.nextRank, nextRank: '', nextFrom: '' }); }); }
  function yen(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); }
  function num(v) { v = String(v == null ? '' : v).normalize('NFKC').replace(/[,円\s]/g, '').replace(/^[−‐–ー]/, '-'); return v === '' ? 0 : /^-?\d+$/.test(v) ? +v : NaN; }
  function int(v) { return num(v) || 0; }
  // ひとりの、まだ払っていない回と「追加の支払い」を足す。読めない数字は0円にせず、notes に出す
  function total(list, extras) {
    var o = { pay: 0, travel: 0, adjust: 0, other: 0, notes: [] }, add = function (k, v, l) { var n = num(v); if (isNaN(n)) o.notes.push(l + 'を数字だけで入れる（いまは「' + v + '」）'); else o[k] += n; };
    list.forEach(function (a) {
      var d = normDate(a.date) || '日付のない回';
      if (a.done !== '中止') { if (!num(a.total)) o.notes.push(d + 'の報酬の額を入れる'); else add('pay', a.total, d + 'の報酬'); }
      if (a.done === '確認') o.notes.push(d + 'の回は予約が変わった。「応募」で「行った」か「中止」を選び、人数と報酬を確かめる');
      add('travel', a.travel, d + 'の交通費'); add('adjust', a.adjust, d + 'の調整');
      if (num(a.travel) > 1000 || num(a.travel) < 0) o.notes.push(d + 'の交通費は1回1,000円まで');
    });
    extras.forEach(function (x) { add('other', x.amount, '「' + x.what + '」の金額'); if (x.amount === '') o.notes.push('「' + x.what + '」の金額が空'); });
    o.amount = o.pay + o.travel + o.adjust + o.other; return o;
  }
  // その月までに終わって、まだ払っていないものを、ガイドごとにまとめる。paid に何か入っている回は、もう準備したか払った回
  function payments(month, apps, guides, payouts, extras) {
    var by = {}, order = [], lost = [], at = function (k) { if (!by[k]) { by[k] = { a: [], x: [] }; order.push(k); } return by[k]; };
    apps.forEach(function (a) { var d = normDate(a.date); if (a.status === '確定' && !a.paid && (!d || d.slice(0, 7) <= month)) at(a.token).a.push(a); });
    (extras || []).forEach(function (x) {
      var m = normDate(String(x.month).normalize('NFKC') + '-01').slice(0, 7), who = guides.filter(function (g) { return x.token ? g.token === x.token : g.name === clean(x.name, 80); });
      if (x.paid || (m && m > month)) return; if (who.length === 1) at(who[0].token).x.push(x); else lost.push(x);
    });
    return order.map(function (tk) {
      var list = by[tk].a, xs = by[tk].x, g = guides.filter(function (x) { return x.token === tk; })[0], po = payouts.filter(function (x) { return x.token === tk; })[0], o = total(list, xs), notes = o.notes;
      o.month = month; o.name = g ? g.name : list[0].name; o.tours = list.length; o.payDate = payDate(month + '-01'); o.token = tk;
      o.appIds = list.concat(xs).map(function (a) { return a.id; }).join(',');
      if (list.some(function (a) { return !normDate(a.date); })) notes.push('「応募」の日付が読めない');
      if (!g) notes.push('ガイドの行がない');
      // 名前はガイドが自分で変えられる。途中で変わったら、ほかの人に払わないよう止める
      if (g) xs.forEach(function (x) { if (clean(x.name, 80) !== g.name) notes.push('「追加の支払い」の名前（' + x.name + '）が、いまのガイドの名前とちがう。同じ人なら名前を直し、ちがう人ならその行の「鍵」を消す'); });
      if (!po || po.status !== '確認済み') notes.push('口座がまだ確認できていない');
      else {
        if (po.changed) notes.push('口座が ' + po.changed + ' に変わった。LINE で本人に確かめたら、「口座」の「口座が変わった日」を消す');
        if (po.resident !== 'yes' && !xs.some(function (x) { return /税/.test(x.what); })) notes.push('日本に住んで1年未満。税金（20.42%）がいるかを確かめ、「追加の支払い」に「税金」の行を入れる（引かないときは0）');
        if (checkPayout(po, '0000-00-00').bad.length) notes.push('口座の内容がこわれている');
      }
      if (o.amount < 0) notes.push('金額がマイナス');
      o.note = notes.join('／'); o.status = notes.length ? '要確認' : o.amount ? '未払い' : '0円'; delete o.notes;
      return o;
    }).concat(lost.map(function (x) { return { month: month, name: x.name, status: '要確認', amount: 0, pay: 0, travel: 0, adjust: 0, other: 0, tours: 0, payDate: payDate(month + '-01'), appIds: '', token: '', note: '「追加の支払い」の名前を「ガイド」の表と同じにする（同じ名前の人が2人いるときは、別に振り込む）' }; }));
  }
  // GMOあおぞらネット銀行「一括振込」の CSV（銀行,支店,種目,口座番号,受取人名,金額,手数料1=当方,依頼人名,EDI）
  function bankCsv(rows, payouts) {
    return rows.filter(function (r) { return r.status === '未払い' && int(r.amount) > 0; }).map(function (r) {
      var c = checkPayout(payouts.filter(function (x) { return x.token === r.token && x.status === '確認済み'; })[0], '0000-00-00');
      if (c.bad.length) throw new Error(r.name + ' さんの口座を確かめてください');
      var p = c.value; return [p.bankCode, p.branchCode, p.type, p.number, p.holder, int(r.amount), 1, '', ''].join(',');
    }).join('\r\n');
  }
  function statementMail(g, row, apps, extras) {
    var en = g.lang === 'en', list = apps.map(function (a) { var t = TOURS[a.tour], off = a.done === '中止'; return '・' + a.date + ' ' + (en ? t.en : t.ja) + '  ' + (off ? (en ? 'cancelled' : '中止') : (en ? 'JPY ' + yen(int(a.total)) : yen(int(a.total)) + '円')) + (int(a.travel) ? (en ? ' + travel JPY ' + yen(int(a.travel)) : '＋交通費 ' + yen(int(a.travel)) + '円') : '') + (int(a.adjust) ? (en ? ', adjustment JPY ' : '、調整 ') + yen(int(a.adjust)) + (en ? '' : '円') : ''); }).concat((extras || []).map(function (x) { return '・' + x.what + '  ' + (en ? 'JPY ' + yen(int(x.amount)) : yen(int(x.amount)) + '円'); })).join('\n');
    if (en) return { subject: 'Okaeri Trip: payment statement for ' + row.month, body: 'Hi ' + g.name + ',\n\nHere is your statement.\n\n' + list + '\n\nTotal: JPY ' + yen(int(row.amount)) + ' (tax included)\nPayment date: ' + row.payDate + ' (bank transfer, we cover the fee)\n\nIf anything looks wrong, please reply before the payment date.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】報酬の明細（' + (+row.month.slice(5)) + '月分）', body: g.name + ' 様\n\n報酬の明細をお送りします。\n\n' + list + '\n\n合計：' + yen(int(row.amount)) + '円（税込み）\n支払日：' + row.payDate + '（銀行振込・手数料はこちらが払います）\n\nちがうところがあれば、支払日より前にこのメールへ返信してください。\n\nOkaeri Trip' };
  }

  function slotsOf(ctx) {
    var seen = {};
    return ctx.db.slots().map(normSlot).filter(function (s) { if (!s || seen[s.id]) return false; seen[s.id] = 1; return true; });
  }
  // 担当が決まっている人。中止にした回は数えない（同じ日時にまた予約が入ったら、もう一度募集するため）
  function on(a) { return a.status === '確定' && a.done !== '中止'; }
  function isOpen(s, apps, now) {
    var taken = apps.filter(function (a) { return a.slotId === s.id && on(a); }).length;
    return s.open && taken < s.need && ms(s.date, s.start) > now.getTime();
  }
  function guideBy(ctx, token) {
    token = clean(token, 80);
    var g = token.length >= 20 && ctx.db.guides().filter(function (x) { return x.token === token; })[0];
    return g || fail('login');
  }
  function publicSlot(s) { return { id: s.id, tour: s.tour, date: s.date, start: s.start, end: s.end, guests: s.guests }; }
  // メールの持ち主か、6けたの番号で確かめる。15分・5回まで
  function checkCode(ctx, email, code) {
    var key = 'code:' + email, v = String(ctx.cache.get(key) || '').split('|');
    var left = Math.floor((+v[2] - ctx.now.getTime()) / 1000);
    if (v.length !== 3 || left <= 0) fail('code');
    if (clean(code, 10) !== v[0]) {
      if (+v[1] >= 4) ctx.cache.remove(key); else ctx.cache.put(key, v[0] + '|' + (+v[1] + 1) + '|' + v[2], left);
      fail('code');
    }
    ctx.cache.remove(key);
  }

  /* ---- 契約書（電子契約）。状態は 未 → 署名待ち → 署名済み ---- */
  // 署名する人の情報は電子契約のしくみへ渡すだけで、このサイトの表には残さない
  function sign(ctx, action, p) {
    var r = ctx.esign(action, p);
    if (!r || !r.ok) fail(r && /^cs_[a-z]+$/.test(r.error) ? r.error : 'busy');
    return r.data;
  }
  function signed(ctx, g) { if (g.contract !== '署名済み') { ctx.db.updateGuide(g.token, { contract: '署名済み' }); g.contract = '署名済み'; } welcome(ctx, g); }
  // 合格して、契約書の署名も確かめられた人。公式 LINE の URL とガイドマニュアルは、この人だけに出す
  function member(g) { return g.status === '登録済み' && g.contract === '署名済み'; }
  // 署名が確かめられたら、公式 LINE の案内を1回だけ送り、送った日を表に残す。送れなかったとき・手で「署名済み」にした人は、次にサイトを開いたときに送る
  function welcome(ctx, g) {
    var k = 'welcome:' + g.token; if (!member(g) || g.welcomed || !ctx.lineUrl || ctx.cache.get(k)) return; ctx.cache.put(k, '1', 600);
    try { var m = welcomeMail(g, ctx.siteUrl || '', ctx.lineUrl); if (ctx.mail(g.email, m.subject, m.body) === false) return; g.welcomed = jst(ctx.now).slice(0, 10); ctx.db.updateGuide(g.token, { welcomed: g.welcomed }); } catch (e) { ctx.log(e); }
  }
  // その人専用のシフトのページ。口座の確認まで終わった人だけに出す。読めないときも、ほかの画面は止めない
  function shiftOf(ctx, g) {
    try { return (ctx.shift && ctx.shift(g.email)) || { url: '', days: 0 }; } catch (e) { ctx.log(e); return { url: '', days: 0 }; }
  }
  // どのガイドの契約書か。電子契約のしくみの側で毎回照らし合わせる（鍵が別の人の行に入っても、開けないように）
  function ref(g) { return g.gid; }
  // 表の「契約書」は手で変えられるので、確定の前に 電子契約のしくみの記録と合わせる。つながらないときは「不明」
  function syncContract(ctx, g) {
    if (!g.signToken || g.contract === '未') { welcome(ctx, g); return g.contract; }
    var r = ctx.esign('status', { token: g.signToken, guide: ref(g) });
    if (!r || (!r.ok && r.error !== 'cs_none')) return '不明';
    if (r.ok && r.data.status === 'signed') { signed(ctx, g); g.signedLabel = r.data.label; g.signedLabelEn = r.data.label_en; }
    else g.contract = '署名待ち'; // 表には書き戻さない（ちょうど本人が署名し終えたところかもしれない）
    return g.contract;
  }
  function waiting(g) { if (g.contract !== '署名待ち' || !g.signToken) fail('cs_none'); }

  // file は、このサイトから送られてドライブに入れた動画の番号。リンクで受け取ったときは空にする（本人が見られるのは、送った動画だけ）
  function got(ctx, g, url, file) {
    // 送っているあいだに合否が決まっていることがある。書く直前に、ひとりずつ順番に、表を読み直して確かめる
    (ctx.alone || function (f) { f(); })(function () {
      var n = guideBy(ctx, g.token); if (n.status !== '動画待ち' && n.status !== '審査中') fail('video_closed');
      ctx.db.updateGuide(g.token, { video: url, videoFile: file || '', status: '審査中' });
    });
    if (ops(ctx)) ctx.mail(ops(ctx), '【動画が届きました】' + g.name + ' さん', '動画の審査をお願いします。\n\n名前：' + g.name + '\n最寄り駅：' + g.station + '\n動画：' + url + (g.experience === 'pro' ? '\n\n有料ガイド20回以上、または全国通訳案内士と答えています。確かめられたら、合格のときに「緑」を選んでください。' : '') + '\n\n運営の画面：' + (ctx.siteUrl || '') + '#/admin');
  }
  // 運営あてのお知らせと、運営の画面の番号の送り先。ガイドのアドレスには送らない
  function ops(ctx) { return ctx.adminEmail || ctx.ownerEmail; }
  // ドライブに全部入ったあとの仕上げ。表に書いて、運営に知らせる
  function videoEnd(ctx, g, u) { got(ctx, g, 'https://drive.google.com/file/d/' + u.file + '/view', u.file); ctx.cache.put('upok:' + g.token, u.id, 21600); ctx.cache.remove('up:' + g.token); return { next: u.size, done: true }; }
  function maskPayout(po) { return po ? { status: po.status, text: po.bank + ' ' + po.branch, type: po.type, last: String(po.number).slice(-3), holder: po.holder, nation: po.nation, resident: po.resident, visa: po.visa, visaUntil: po.visaUntil } : null; }

  // 確定してよいかを、いまの表の内容で確かめる。だめなら ng に理由
  function ready(ctx, appId, signName) {
    var apps = ctx.db.apps(), a = apps.filter(function (x) { return x.id === appId; })[0];
    if (!a || a.status !== '確認中') return { ng: '「確認中」の応募だけ確定できます。本人が取り消したか、もう決まっています。' };
    var g = ctx.db.guides().filter(function (x) { return x.token === a.token; })[0];
    var s = ctx.db.slots().map(normSlot).filter(function (x) { return x && x.id === a.slotId; })[0];
    if (!g || !s) return { ng: 'ガイドか案件の行が見つかりません。案件の日付や開始時間を、応募のあとに変えていませんか。' };
    if (g.status !== '登録済み') return { ng: g.name + ' さんは、まだ動画の審査に合格していません（いまは「' + g.status + '」）。' };
    var ct = syncContract(ctx, g);
    if (ct === '不明') return { ng: signName + 'につながらず、' + g.name + ' さんの署名を確かめられませんでした。少し待って、もう一度押してください。' };
    if (ct !== '署名済み') return { ng: g.name + ' さんの契約書が「署名済み」になっていません（いまは「' + g.contract + '」）。' + (g.contract === '署名待ち' ? '本人の署名を待ってください。' : '先に契約書を出してください。') };
    var po = payoutOf(ctx, g);
    if (!po || po.status !== '確認済み') return { ng: g.name + ' さんの口座が、まだ「確認済み」になっていません。' };
    if (paused(g, ctx.now)) return { ng: g.name + ' さんには、' + paused(g, ctx.now) + ' まで依頼を止めています。頼むときは、運営の画面の「ガイド」で、先に解除してください。' };
    if (visaOver(po, s.date)) return { ng: g.name + ' さんの在留カードは、この日より前に期限が切れます。新しいカードを出してもらってください。' };
    if (!s.open) return { ng: 'この案件は「募集中」ではありません。' };
    if (ms(s.date, s.start) <= ctx.now.getTime()) return { ng: 'この案件は、もう始まっています。' };
    if (apps.filter(function (x) { return x.slotId === a.slotId && on(x); }).length >= s.need) return { ng: 'この案件は、もう必要な人数が決まっています。' };
    var b = blocked(g, a, s, apps);
    if (b) return { ng: b === 'age' ? '20歳以上の方だけが担当できる案件です。' : g.name + ' さんは、同じ時間に別のツアーの担当が決まっています。' };
    return { a: a, g: g, s: s, m: confirmMail(g, a, s, ctx.now), note: g.signToken ? '' : '【注意】' + signName + 'に署名の記録がありません。表に手で「署名済み」と入れた方です。契約を結んでいることを確かめてください。\n\n' };
  }

  /* ---- 運営の画面。ADMIN_EMAIL（なければ MAIL_FROM、OWNER_EMAIL）に届く番号でだけ入れる。口座番号はここには出さない ---- */
  // 番号で入った端末は、30日のあいだ覚えておく（ctx.adm）。見本では、開いているあいだだけ
  var ADMIN_DAYS = 30;
  function admin(ctx, p) { var k = clean(p.admin, 80); if (k.length < 20 || !(ctx.adm ? ctx.adm.has(k) : ctx.cache.get('adm:' + k) === '1')) fail('admin'); }
  // このサイトから送られた動画の番号。リンクで届いた動画は空（ほかの人のファイルの番号を入れても読めないように）
  function sentVideo(g) { var id = String(g.videoFile || ''); return /^[\w-]{10,}$/.test(id) && String(g.video).indexOf('/file/d/' + id + '/') >= 0 ? id : ''; }
  // 動画をドライブから少しずつ読む。電波の弱いスマホでも1回の返事が時間内に届くよう、送るときより小さく分ける
  function videoPart(ctx, g, offset, limit) {
    var id = sentVideo(g), at = Math.max(0, Math.floor(+offset) || 0); if (!id) fail('no_video');
    var k = limit + ':' + g.token + ':' + Math.floor(ctx.now.getTime() / 3600000), n = +(ctx.cache.get(k) || 0); if (n >= 400) fail('busy'); ctx.cache.put(k, String(n + 1), 3600);
    var r = ctx.files.read(id, at, 3 * 1024 * 1024); if (!r) fail('no_video');
    return { size: r.size, type: r.type, next: at + r.len, data: r.data };
  }
  function say(m) { var e = new Error(m); e.code = 'say:' + m; throw e; }
  function pick(ctx, p) { var g = ctx.db.guides().filter(function (x) { return x.gid === String(p.gid) && x.gid; })[0]; return g || say('ガイドの行が見つかりません。'); }
  function mailOr(ctx, to, m, undo) { if (ctx.mail(to, m.subject, m.body) === false) { undo(); say('メールを送れなかったので、元に戻しました。'); } }

  var actions = {
    adminCode: function (ctx) {
      if (!ops(ctx)) fail('busy');
      if (ctx.cache.get('wait:admin') && ctx.cache.get('code:admin')) return { ok: true };
      if (!ctx.allow()) fail('busy');
      var n = ctx.code(); ctx.cache.put('code:admin', n + '|0|' + (ctx.now.getTime() + 900000), 900); ctx.cache.put('wait:admin', '1', 60);
      if (ctx.mail(ops(ctx), '【Okaeri Trip】運営の画面の番号：' + n, '運営の画面に入る番号は ' + n + ' です。15分以内に入れてください。\n心当たりがなければ、そのままにしてください。だれにも教えないでください。') === false) { ctx.cache.remove('wait:admin'); fail('mail'); }
      return { ok: true };
    },
    adminLogin: function (ctx, p) { checkCode(ctx, 'admin', p.code); var k = ctx.uuid() + ctx.uuid(); if (ctx.adm) ctx.adm.add(k, ctx.now.getTime() + ADMIN_DAYS * 86400000); else ctx.cache.put('adm:' + k, '1', 21600); return { admin: k }; },
    adminLogout: function (ctx, p) { admin(ctx, p); var k = clean(p.admin, 80); if (ctx.adm) ctx.adm.remove(k); else ctx.cache.remove('adm:' + k); return { ok: true }; },
    // 送られた動画を、運営の画面で見る。どの Google アカウントで開いていても見られるように、ここから渡す
    adminVideo: function (ctx, p) { admin(ctx, p); return videoPart(ctx, pick(ctx, p), p.offset, 'va'); },
    adminList: function (ctx, p) {
      admin(ctx, p);
      var po = ctx.db.payouts(), today = jst(ctx.now).slice(0, 10), slots = slotsOf(ctx), names = {}, apps = ctx.db.apps(), marks = ctx.db.marks(), hist = ctx.db.hist(), all = ctx.db.guides(), since = jst(new Date(ctx.now.getTime() - 60 * 86400000)).slice(0, 10), until = jst(new Date(ctx.now.getTime() + 14 * 86400000)).slice(0, 10), st = {}; all.forEach(function (g) { names[g.token] = g.gid; if (g.status === '登録済み') st[g.token] = standing(g, apps, marks, hist, ctx.now); });
      var pub = function (a) { return { id: a.id, gid: names[a.token], name: a.name, tour: a.tour, date: normDate(a.date), start: normTime(a.start), end: normTime(a.end), arrived: stamp(a.arrived), why: unsure(a, marks, ctx.now), began: startMs(a) <= ctx.now.getTime(), soon: startMs(a) - ctx.now.getTime() < 86400000, marks: marks.filter(function (m) { return m.appId === a.id && m.state !== '取り消し'; }).map(function (m) { return m.kind; }) }; };
      var byDate = function (a, b) { return (b.date + b.start).localeCompare(a.date + a.start); }, sure = apps.filter(on).map(pub);
      return {
        rank: {
          pend: all.filter(function (g) { return st[g.token] && st[g.token].pending; }).map(function (g) { var q = st[g.token].pending; return { gid: g.gid, name: g.name, type: q.type, rule: q.rule || '', from: q.from, to: q.to || '', start: q.start || '', repeat: !!q.repeat, off: !!q.off, key: q.key, marks: q.marks.map(function (m) { return markText(m); }) }; }),
          checks: sure.filter(function (a) { return a.why; }).sort(byDate), tours: sure.filter(function (a) { return a.date >= since && a.date <= until && !a.why; }).sort(byDate),
          marks: marks.filter(function (m) { return m.state !== '取り消し'; }).map(function (m) { return { id: m.id, name: m.name, text: markText(m), kind: m.kind, excuse: !!m.excuse, memo: m.memo, date: normDate(m.date), used: !!decided(m, marks, hist) }; }).sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 60)
        },
        guides: all.map(function (g) { var q = po.filter(function (x) { return x.token === g.token; })[0];
          return { gid: g.gid, name: g.name, created: g.created, status: g.status, rank: g.rank, contract: g.contract, video: g.video, file: !!sentVideo(g), station: g.station, age: g.age, english: g.english, languages: g.languages, experience: g.experience, camera: cams(g.camera), proof: g.proof || '', refCode: refCode(g), note: g.note, step: stepOf(g, q), grow: stepOf(g, q) === 'ok' ? grow(g, apps, ctx.now) : null, pause: paused(g, ctx.now), nextRank: g.nextRank || '', nextFrom: normDate(g.nextFrom), back: st[g.token] && st[g.token].orig ? { to: st[g.token].orig, left: st[g.token].left } : null, payout: q ? { status: q.status, nation: q.nation, visa: q.visa, visaUntil: q.visaUntil, resident: q.resident, front: q.front, back: q.back, ver: q.updated } : null }; }).reverse(),
        apps: apps.filter(function (a) { return a.date >= today && ACTIVE.indexOf(a.status) >= 0; }).map(function (a) { return { id: a.id, gid: names[a.token], name: a.name, tour: a.tour, date: a.date, start: a.start, end: a.end, status: a.status, off: a.done === '中止' }; }).sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); }),
        bookings: ctx.db.bookings().map(function (b) { b.tour = tourKey(b.tour); b.date = normDate(b.date); b.start = normTime(b.start); return b; }).filter(function (b) { return !b.date || b.date >= today || b.status === '要確認'; }).map(function (b) {
          var id = b.tour && b.date ? normSlot({ tour: b.tour, date: b.date, start: b.start }) : null, sl = id && slots.filter(function (s) { return s.id === id.id; })[0];
          return { source: b.source, status: b.status, tour: b.tour, date: b.date, start: b.start, guests: int(b.guests), name: b.name, ref: b.ref, memo: b.memo, need: sl ? sl.need : 0, guides: id ? apps.filter(function (a) { return a.slotId === id.id && on(a); }).map(function (a) { return a.name; }) : [] };
        }).sort(function (a, b) { return String(a.date + a.start).localeCompare(b.date + b.start); })
      };
    },
    adminPass: function (ctx, p) {
      admin(ctx, p); var g = pick(ctx, p), old = { status: g.status, rank: g.rank };
      if (g.status !== '審査中') say('「審査中」の人だけ合格にできます（いまは「' + g.status + '」）。');
      ctx.db.updateGuide(g.token, { status: '登録済み', rank: p.rank === '緑' ? '緑' : '白' });
      mailOr(ctx, g.email, passMail(g, ctx.siteUrl || ''), function () { ctx.db.updateGuide(g.token, old); }); return { ok: true };
    },
    adminReject: function (ctx, p) { admin(ctx, p); var g = pick(ctx, p); if (g.status !== '審査中') say('「審査中」の人だけ見送りにできます。'); ctx.db.updateGuide(g.token, { status: '見送り' }); mailOr(ctx, g.email, rejectMail(g), function () { ctx.db.updateGuide(g.token, { status: '審査中' }); }); return { ok: true }; },
    adminContract: function (ctx, p) {
      admin(ctx, p); var g = pick(ctx, p);
      if (g.status !== '登録済み') say('先に動画を合格にしてください。');
      var st = syncContract(ctx, g); if (st === '署名済み') say('もう署名済みです。'); if (st === '不明') say('電子契約のしくみにつながりませんでした。少し待って、もう一度押してください。');
      var r = ctx.esign('create', { guide: ref(g), name: g.name, email: g.email, rank: g.rank });
      if (!r || !r.ok) say('契約書を出せませんでした。少し待って、もう一度押してください。');
      ctx.db.updateGuide(g.token, { contract: r.data.signed ? '署名済み' : '署名待ち', signToken: r.data.token }); if (r.data.signed) { g.contract = '署名済み'; welcome(ctx, g); }
      if (r.data.signed) return { signed: true };
      var until = jst(new Date(r.data.expiresAt)).slice(0, 10), m = contractMail(g, ctx.siteUrl || '', until);
      return { until: until, mailOk: ctx.mail(g.email, m.subject, m.body) !== false };
    },
    // ★5の数。ランクそのものは変えない（上げるのは翌月1日以降のツアーから。表で変える）
    adminGrow: function (ctx, p) {
      admin(ctx, p); var g = pick(ctx, p), n = num(p.stars); if (String(p.stars == null ? '' : p.stars).trim() === '' || !(n >= 0 && n <= 9999)) say('★5の件数を、数字で入れてください。');
      // 今月増えた分は、翌月1日からの昇格に数える。先月までに付いた分だと分かっているときは、そのまま先月末の数にする
      var day = jst(ctx.now).slice(0, 10), same = normDate(g.starsAt).slice(0, 7) === day.slice(0, 7);
      ctx.db.updateGuide(g.token, { stars: String(n), starsAt: day, starsWas: String(p.before === true ? n : same ? int(g.starsWas) : int(g.stars)) }); return { ok: true };
    },
    // 遅刻・欠席・取り消し・苦情を記録する。ランクは、ここでは変えない
    adminMark: function (ctx, p) {
      admin(ctx, p); var a = ctx.db.apps().filter(function (x) { return x.id === String(p.appId); })[0], k = String(p.kind), t = ctx.now.getTime(), marks = ctx.db.marks();
      if (!a || a.status !== '確定') say('確定した担当が見つかりません。'); if (KINDS.indexOf(k) < 0) say('どれにあたるかを選んでください。');
      var mine = marks.filter(function (m) { return m.appId === a.id && m.state !== '取り消し'; });
      if (mine.some(function (m) { return m.kind === k || (k !== CLAIM && m.kind !== CLAIM); })) say('このツアーは、もう記録してあります。直すときは、先にその記録を取り消してください。');
      if (a.done === '中止') say('このツアーは「中止」になっています。');
      if ((k === LATE || k === ABSENT || k === CLAIM) && startMs(a) > t) say('まだ始まっていないツアーです。');
      if (k === GONE && startMs(a) - t >= 86400000) say('まだ開始の24時間前を過ぎていません。「数えない取り消し」を選んでください。');
      if (NOT_DONE.indexOf(k) >= 0 && a.paid) say('このツアーは、もう支払いに入っています。先に「支払い」の表を確かめてください。');
      ctx.db.addMark({ id: ctx.uuid().slice(0, 8), created: nowStamp(ctx.now), name: a.name, tour: a.tour, date: normDate(a.date), end: normTime(a.end), kind: k, excuse: p.excuse === true && ATTEND.indexOf(k) >= 0 ? 'やむを得ない' : '', memo: clean(p.memo, 300), state: '', was: a.done || '', appId: a.id, token: a.token });
      // その人は案内していないので、報酬も回数も付けず、募集をもう一度開く
      if (NOT_DONE.indexOf(k) >= 0) ctx.db.updateApp(a.id, { done: '中止' }); return { ok: true };
    },
    // 「着きました」が無い・遅い回を、遅れていなかったことにする
    adminCheck: function (ctx, p) { admin(ctx, p); var a = ctx.db.apps().filter(function (x) { return x.id === String(p.appId); })[0]; if (!a) say('ツアーが見つかりません。'); ctx.db.updateApp(a.id, { checked: nowStamp(ctx.now) }); return { ok: true }; },
    // 記録を取り消す。もうランクを下げていたら、1つ戻して本人に知らせる。1回目は中身を見せるだけ
    adminUnmark: function (ctx, p) {
      admin(ctx, p); var all = ctx.db.marks(), m = all.filter(function (x) { return x.id === String(p.id) && x.state !== '取り消し'; })[0]; if (!m) say('記録が見つかりません。');
      var g = ctx.db.guides().filter(function (x) { return x.token === m.token; })[0] || say('ガイドの行が見つかりません。'), hist = ctx.db.hist(), apps = ctx.db.apps(), a = apps.filter(function (x) { return x.id === m.appId; })[0];
      var h = decided(m, all, hist), st = standing(g, apps, all, hist, ctx.now), order = Object.keys(RATES), today = jst(ctx.now).slice(0, 10), cur = rankOn(g, today), step = function (r) { return order[order.indexOf(r) + 1] || ''; }, v = after(g, h, hist);
      // もう元のランクに戻り終わった降格なら、いまのランクは動かさない（戻ったあとも、もっと上のランクが残っていたときは別）
      var ended = v.over && normDate(v.over.start) <= today, plan = v.plan && !v.later && !ended, up = v.down && st.top && (!ended || v.owing) ? (plan ? h.from : step(cur)) : '', wait = up && plan && v.plan > today ? v.plan : '';
      var less = shorted(g, v, apps), mail = h ? fixMail(g, [m], up, less, wait) : null, next = up && g.nextRank ? step(g.nextRank) : '', stop = h && h.pause && normDate(h.pause) === normDate(g.pause);
      if (h && !p.body) return { to: g.email, subject: mail.subject, body: mail.body }; if (h && p.body !== mail.body) say('内容が変わりました。もう一度押して、メールを確かめてください。');
      var taken = false, undo = [];
      if (h) {
        var was = h.type, later = v.later, from = later && later.from;
        ctx.db.updateHist(h.id, { type: '無効' }); undo.push(function () { ctx.db.updateHist(h.id, { type: was }); });
        if (later) { ctx.db.updateHist(later.id, { from: h.from }); undo.push(function () { ctx.db.updateHist(later.id, { from: from }); }); } // 2回下がったうちの1回目を取り消しても、元のランクを見失わない
      }
      if (up || stop) { var old = { rank: g.rank, nextRank: g.nextRank || '', nextFrom: g.nextFrom || '', pause: g.pause || '' }, np = {}; if (up && wait) { np.nextRank = next && order.indexOf(next) <= order.indexOf(st.top) ? next : up; np.nextFrom = wait; } else if (up) { np.rank = up; np.nextRank = next && order.indexOf(next) <= order.indexOf(st.top) ? next : ''; if (!np.nextRank) np.nextFrom = ''; } if (stop) np.pause = ''; ctx.db.updateGuide(g.token, np); undo.push(function () { ctx.db.updateGuide(g.token, old); }); }
      less.filter(function (x) { return !x.a.paid; }).forEach(function (x) { var t = { total: x.a.total, rankUsed: x.a.rankUsed }; ctx.db.updateApp(x.a.id, { total: x.now, rankUsed: x.rank }); undo.push(function () { ctx.db.updateApp(x.a.id, t); }); });
      var owe = less.filter(function (x) { return x.a.paid; }).reduce(function (n, x) { return n + x.now - x.was; }, 0);
      ctx.db.updateMark(m.id, { state: '取り消し' }); undo.push(function () { ctx.db.updateMark(m.id, { state: '' }); });
      if (a && NOT_DONE.indexOf(m.kind) >= 0 && a.done === '中止') {
        var sl = slotsOf(ctx).filter(function (s) { return s.id === a.slotId; })[0], n = apps.filter(function (x) { return x.slotId === a.slotId && on(x); }).length;
        taken = n >= (sl ? sl.need : 1) || apps.some(function (x) { return x.id !== a.id && x.token === a.token && on(x) && overlap(x, a); });
        if (!taken) { ctx.db.updateApp(a.id, { done: m.was || '' }); undo.push(function () { ctx.db.updateApp(a.id, { done: '中止' }); }); }
      }
      if (h) mailOr(ctx, g.email, mail, function () { undo.forEach(function (f) { f(); }); }); return { ok: true, taken: taken, owe: owe, name: g.name };
    },
    // ランクを変える・今回は下げない。1回目は中身を見せるだけ。同じ中身のまま2回目が来たら、変えてメールする
    adminRank: function (ctx, p) {
      admin(ctx, p); settle(ctx.db, ctx.now); var g = pick(ctx, p), q = standing(g, ctx.db.apps(), ctx.db.marks(), ctx.db.hist(), ctx.now).pending, now = nowStamp(ctx.now), today = now.slice(0, 10);
      if (!q || q.key !== String(p.key)) say('状況が変わりました。「読み直す」を押して、もう一度確かめてください。');
      var row = { id: ctx.uuid().slice(0, 8), created: now, name: g.name, from: q.from, to: q.to || q.from, rule: q.rule || '', marks: q.marks.map(function (m) { return m.id; }).join(','), start: '', upto: now, pause: '', token: g.token };
      if (p.skip === true) { if (q.type !== 'down') say('これは飛ばせません。'); row.type = '下げなかった'; row.to = q.from; ctx.db.addHist(row); return { ok: true }; }
      var mo = [1, 3].indexOf(+p.pause) >= 0 ? +p.pause : 0, pause = '';
      if (mo) { if (q.type !== 'down' || (q.to && !q.repeat)) say('依頼を止められるのは、いちばん下のランクの人か、6か月に2回以上あった人だけです。'); pause = monthsBefore(today, -mo); if (paused(g, ctx.now) > pause) pause = normDate(g.pause); }
      if (q.type === 'down' && !q.to && !mo) say('いつまで頼まないかを選んでください。頼み続けるときは「今回は何もしない」を押してください。');
      var m = rankMail(g, q, pause, ctx.siteUrl || ''); if (!p.body) return { to: g.email, subject: m.subject, body: m.body }; if (p.body !== m.body) say('内容が変わりました。もう一度押して、メールを確かめてください。');
      var old = { rank: g.rank, nextRank: g.nextRank || '', nextFrom: g.nextFrom || '', pause: g.pause || '' }, n = {};
      if (q.type === 'down') { row.type = q.to ? '下げた' : '依頼停止'; row.pause = pause; if (q.off) row.start = normDate(g.nextFrom); if (q.to) { n.rank = q.to; n.nextRank = ''; n.nextFrom = ''; } if (pause) n.pause = pause; }
      else { row.type = q.type === 'back' ? '戻した' : '上げた'; row.start = q.start; row.upto = q.upto || now; if (q.start <= today) n.rank = q.to; else { n.nextRank = q.to; n.nextFrom = q.start; } }
      ctx.db.addHist(row); ctx.db.updateGuide(g.token, n);
      mailOr(ctx, g.email, m, function () { ctx.db.updateHist(row.id, { type: '無効' }); ctx.db.updateGuide(g.token, old); }); return { ok: true };
    },
    adminResume: function (ctx, p) { admin(ctx, p); var g = pick(ctx, p); ctx.db.updateGuide(g.token, { pause: '' }); return { ok: true }; },
    // 在留カードを確かめた。写真は消して、期限と確かめた日だけ残す
    adminPayout: function (ctx, p) {
      admin(ctx, p); var g = pick(ctx, p), q = payoutOf(ctx, g), yes = p.ok === true, pics = q ? [q.front, q.back].filter(String) : [];
      if (!q || q.status !== '確認中') say('「確認中」の口座だけ決められます。');
      if (String(p.ver || '') !== String(q.updated)) say('画面を開いたあとに、本人が出し直しています。「読み直す」を押して、新しい内容を確かめてください。');
      ctx.db.setPayout({ token: g.token, status: yes ? '確認済み' : '出し直し', checked: jst(ctx.now).slice(0, 10), front: '', back: '' });
      pics.forEach(function (x) { if (x) ctx.files.trash(x); });
      var en = g.lang === 'en', url = (ctx.siteUrl || '') + (yes ? '#/start' : '#/payout');
      ctx.mail(g.email, en ? (yes ? 'Okaeri Trip: please add your shifts' : 'Okaeri Trip: please send your residence card again') : yes ? '【Okaeri Trip】シフトを登録してください' : '【Okaeri Trip】在留カードをもう一度お送りください', (en ? 'Hi ' + g.name + ',\n\n' + (yes ? 'Your registration is complete. Next, please add your shifts from the page below. The button can take about 10 minutes to appear.' : 'We could not confirm your residence card. Please check the photos and the expiry date, and send them again.') : g.name + ' 様\n\n' + (yes ? '登録がすべて終わりました。次は、下のページからシフトを登録してください。ボタンが出るまで、10分ほどかかることがあります。' : '在留カードを確認できませんでした。写真と期限を確かめて、もう一度お送りください。')) + '\n' + url + '\n\nOkaeri Trip');
      return { ok: true };
    },
    // 1回目は中身を見せるだけ。同じ中身のまま2回目が来たら、確定してメールする
    adminConfirm: function (ctx, p) {
      admin(ctx, p); var r = ready(ctx, String(p.appId), '電子契約のしくみ'); if (r.ng) say(r.ng);
      if (!p.body) return { to: r.g.email, subject: r.m.subject, body: r.m.body, note: r.note };
      if (p.body !== r.m.body) say('内容が変わりました。もう一度押して、メールを確かめてください。');
      ctx.db.updateApp(r.a.id, { status: '確定', start: r.s.start, end: r.s.end, guests: r.s.guests || '', total: pay(r.s, rankOn(r.g, r.s.date)).total, confirmedAt: nowStamp(ctx.now), rankUsed: rankOn(r.g, r.s.date) });
      mailOr(ctx, r.g.email, r.m, function () { ctx.db.updateApp(r.a.id, { status: '確認中', total: '', guests: '' }); }); return { ok: true };
    },
    contract: function (ctx, p) {
      var g = guideBy(ctx, p.token);
      if (g.contract === '署名済み' && !g.signToken) return { status: 'signed' };
      if (!g.signToken) return { status: 'none' };
      var d = sign(ctx, 'get', { guide: ref(g), token: g.signToken, ua: clean(p.ua, 300) });
      if (d.status === 'signed') signed(ctx, g);
      return d;
    },
    sign: function (ctx, p) {
      var g = guideBy(ctx, p.token); waiting(g);
      try { var d = sign(ctx, 'submit', { guide: ref(g), token: g.signToken, form: p.form, signature: String(p.signature || ''), shownHash: clean(p.shownHash, 64), ua: clean(p.ua, 300) }); }
      catch (e) { if (e.code === 'cs_signed') signed(ctx, g); throw e; }
      signed(ctx, g);
      return { id: d.id, signedAt: d.signedAt, mailOk: d.mailOk };
    },
    // ログインなしでも送れる。届いたメールに返信すると、本人に届く
    contact: function (ctx, p) {
      if (p.website) fail('busy'); // 人には見えない欄。自動送信よけ
      var c = checkAsk(p), v = c.value; if (c.bad.length) fail('ask:' + c.bad.join(','));
      var id = /^[\w-]{10,60}$/.test(p.id) ? 'asked:' + p.id : ''; if (id && ctx.cache.get(id)) return { ok: true }; // 返事が途切れて送り直されたとき
      // 送れる数の上限。同じ人は1時間に5通、全体で1時間に20通・1日に60通。確認の番号のメールを送れなくされないように
      var h = Math.floor(ctx.now.getTime() / 3600000), lim = [['ask:' + h + ':' + v.email.toLowerCase(), 5, 3600], ['ask:' + h, 20, 3600], ['askd:' + Math.floor((h + 9) / 24), 60, 21600]];
      if (lim.some(function (l) { return +(ctx.cache.get(l[0]) || 0) >= l[1]; })) fail('many');
      var g = p.token && ctx.db.guides().filter(function (x) { return x.token === clean(p.token, 80); })[0], at = new Date(ctx.now.getTime() + 32400000).toISOString().slice(0, 16).replace('T', ' ');
      if (ctx.mail(ctx.contactEmail || ctx.ownerEmail, '【Okaeri Trip】ガイドからのお問い合わせ｜' + v.kind, 'お名前：' + v.name + '\nメールアドレス：' + v.email + '\nお問い合わせ種別：' + v.kind + '\n\nお問い合わせ内容：\n' + v.message + '\n\n送信日時：' + at + '\nログイン：' + (g ? g.name + ' さん' + (g.email.toLowerCase() === v.email.toLowerCase() ? '' : '（登録のアドレスは ' + g.email + '）') : 'なし（本人かどうかは確かめていません）'), v.email) === false) fail('mail');
      lim.forEach(function (l) { ctx.cache.put(l[0], String(+(ctx.cache.get(l[0]) || 0) + 1), l[2]); });
      if (id) ctx.cache.put(id, '1', 21600);
      return { ok: true };
    },
    // ガイドマニュアル。電話番号があるので、契約書の署名が終わったガイドだけに渡す
    manual: function (ctx, p) {
      var g = guideBy(ctx, p.token); if (!member(g)) fail('locked');
      return { html: ctx.manual() };
    },
    askContract: function (ctx, p) {
      var g = guideBy(ctx, p.token); waiting(g);
      sign(ctx, 'question', { guide: ref(g), token: g.signToken, message: clean(p.message, 1000), ua: clean(p.ua, 300) });
      return { ok: true };
    },
    jobs: function (ctx, p) {
      // 口座の確認まで終わったガイドだけに、日程を見せる
      var g = p.token ? guideBy(ctx, p.token) : null, step = g ? stepOf(g, payoutOf(ctx, g)) : 'new';
      if (step !== 'ok') return { slots: [], locked: true };
      var apps = ctx.db.apps();
      return { slots: slotsOf(ctx).filter(function (s) { return isOpen(s, apps, ctx.now); }).map(publicSlot)
        .sort(function (a, b) { return ms(a.date, a.start) - ms(b.date, b.start); }) };
    },
    register: function (ctx, p) {
      if (p.website) fail('busy'); // 人には見えない欄。自動送信よけ
      var c = checkProfile(p.profile);
      if (c.value.experience === 'pro' && !proofOk(p.proof)) c.bad.push('proof');
      if (c.bad.length) fail('profile:' + c.bad.join(','));
      checkCode(ctx, c.value.email, p.code);
      var same = ctx.db.guides().filter(function (g) { return g.email === c.value.email; })[0];
      if (same) return { token: same.token, exists: true }; // 登録済みの人。メールは確かめたので、そのままログイン
      var g = c.value; g.token = ctx.uuid(); g.gid = ctx.uuid(); g.video = ''; g.status = '動画待ち'; g.rank = '白'; g.contract = '未'; g.created = ctx.now.toISOString();
      g.proof = g.experience === 'pro' ? ctx.files.image('経験の証明_' + g.name, p.proof) : '';
      var codes = ctx.db.guides().map(refCode), hex = String(g.gid).replace(/[^0-9a-f]/gi, '').toUpperCase(), n = 8; while (codes.indexOf('OT' + hex.slice(0, n)) >= 0 && n < hex.length) n += 2; g.refCode = 'OT' + hex.slice(0, n);
      ctx.db.addGuide(g);
      return { token: g.token };
    },
    // 動画は小さく分けて受け取り、そのまま Google ドライブへ流す
    videoStart: function (ctx, p) {
      var g = guideBy(ctx, p.token), size = Math.floor(+p.size), type = clean(p.type, 60).toLowerCase();
      if (g.status !== '動画待ち' && g.status !== '審査中') fail('video_closed');
      if (!/^video\/[a-z0-9.+-]+$/.test(type)) fail('video_type');
      if (!(size > 0)) fail('video_type'); if (size > VIDEO_MAX) fail('video_big');
      var k = 'upn:' + g.token, n = +(ctx.cache.get(k) || 0); if (n >= 10) fail('busy'); ctx.cache.put(k, String(n + 1), 21600);
      var id = ctx.uuid(), st = ctx.files.start({ name: jst(ctx.now).slice(0, 10) + '_' + g.name + (type === 'video/quicktime' ? '.mov' : type === 'video/webm' ? '.webm' : '.mp4'), type: type, size: size }, (String(ctx.siteUrl).match(/^https:\/\/[^\/]+/) || [''])[0]), url = st.url || st;
      ctx.cache.put('up:' + g.token, JSON.stringify({ id: id, url: url, size: size, next: 0 }), 21600);
      return { id: id, chunk: CHUNK, url: st.direct && !p.plain ? url : '' }; // url は、この1本の動画を入れるためだけの送り先。端末からドライブへ直接送れるので速い
    },
    // 直接送り終わったとき・途切れたとき。どこまで入ったかは、端末の言うことではなくドライブに聞く
    videoDone: function (ctx, p) {
      if (p.id && ctx.cache.get('upok:' + clean(p.token, 80)) === p.id) return { done: true };
      var g = guideBy(ctx, p.token), u = JSON.parse(ctx.cache.get('up:' + g.token) || 'null'); if (!u || u.id !== p.id) fail('video_again');
      if (!u.file) { var r = ctx.files.check(u.url, u.size); if (!r) fail('video_again'); if (!r.done) return { next: r.next, done: false }; u.file = r.id; ctx.cache.put('up:' + g.token, JSON.stringify(u), 21600); }
      return videoEnd(ctx, g, u);
    },
    videoChunk: function (ctx, p) {
      if (p.id && ctx.cache.get('upok:' + clean(p.token, 80)) === p.id) return { next: Math.floor(+p.offset), done: true }; // 最後の返事だけが途切れて、送り直されたとき
      var g = guideBy(ctx, p.token), u = JSON.parse(ctx.cache.get('up:' + g.token) || 'null'), at = Math.floor(+p.offset), data = String(p.data || '');
      if (!u || u.id !== p.id) fail('video_again');
      if (u.file) return videoEnd(ctx, g, u); // ドライブには入ったのに、表に書けなかったとき
      if (at !== u.next) return { next: u.next, done: false }; // 返事が途切れて送り直されたとき。続きの場所を教える
      var len = Math.floor(data.length * 3 / 4) - (data.slice(-2) === '==' ? 2 : data.slice(-1) === '=' ? 1 : 0);
      if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(data) || len !== Math.min(CHUNK, u.size - at)) fail('video_again');
      var r = ctx.files.put(u.url, at, len, u.size, data);
      if (!r.done) { u.next = r.next == null ? at + len : r.next; ctx.cache.put('up:' + g.token, JSON.stringify(u), 21600); return { next: u.next, done: false }; }
      u.file = r.id; ctx.cache.put('up:' + g.token, JSON.stringify(u), 21600); return videoEnd(ctx, g, u);
    },
    // 送った動画を、本人が見る。ドライブから少しずつ受け取る
    videoGet: function (ctx, p) { return videoPart(ctx, guideBy(ctx, p.token), p.offset, 'vg'); },
    // うまく送れない人のために、リンクでも受け取る
    videoLink: function (ctx, p) {
      var g = guideBy(ctx, p.token), v = videoProblem(p.video);
      if (g.status !== '動画待ち' && g.status !== '審査中') fail('video_closed');
      if (v) fail(v);
      got(ctx, g, clean(p.video, 500)); return { ok: true };
    },
    payout: function (ctx, p) {
      var g = guideBy(ctx, p.token), old = payoutOf(ctx, g), today = jst(ctx.now).slice(0, 10), st = stepOf(g, old);
      if (['payout', 'check', 'ok'].indexOf(st) < 0) fail('locked');
      var c = checkPayout(p.form, today), o = c.value, img = /^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/, f = p.files || {}, okImg = function (v) { return typeof v === 'string' && v.length < 1400000 && img.test(v); };
      if (c.bad.length) fail('payout:' + c.bad.join(','));
      var same = old && old.nation === o.nation && (o.nation !== 'other' || (old.visa === o.visa && old.visaUntil === o.visaUntil)), needCard = o.nation === 'other' && !(same && old.status === '確認済み'),
        // 国籍などを選び直して、在留カードの確認を飛ばせないようにする
        wait = needCard || (!!old && !(old.status === '確認済み' && old.nation === o.nation)),
        moved = !!old && ['bankCode', 'branchCode', 'type', 'number', 'holder'].some(function (x) { return String(old[x]) !== String(o[x]); });
      if (needCard && (!okImg(f.front) || !okImg(f.back))) fail('payout:card');
      var k = 'pon:' + g.token, n = +(ctx.cache.get(k) || 0); if (n >= 10) fail('busy'); ctx.cache.put(k, String(n + 1), 21600);
      if (old) ['front', 'back'].forEach(function (x) { if (old[x]) ctx.files.trash(old[x]); });
      o.front = needCard ? ctx.files.image('在留カード_表_' + g.name, f.front) : ''; o.back = needCard ? ctx.files.image('在留カード_裏_' + g.name, f.back) : '';
      o.name = g.name; o.token = g.token; o.updated = ctx.now.toISOString(); o.status = wait ? '確認中' : '確認済み'; o.checked = wait ? '' : (old && old.checked) || ''; o.changed = moved ? today : (old && old.changed) || '';
      ctx.db.setPayout(o);
      // 本人のふりをして口座を変えられたときに気づけるように、両方に知らせる（番号は書かない）
      var en = g.lang === 'en';
      ctx.mail(g.email, en ? 'Okaeri Trip: your bank details were ' + (old ? 'changed' : 'registered') : '【Okaeri Trip】口座を' + (old ? '変更' : '登録') + 'しました', en ? 'Hi ' + g.name + ',\n\nYour bank details were ' + (old ? 'changed' : 'registered') + '.\nIf this was not you, please reply to this email right away.\n\nOkaeri Trip' : g.name + ' 様\n\n報酬を受け取る口座を' + (old ? '変更' : '登録') + 'しました。\n心当たりがないときは、すぐにこのメールへ返信してください。\n\nOkaeri Trip');
      if (ops(ctx) && (wait || moved)) ctx.mail(ops(ctx), (wait ? '【確認のお願い】' : '【口座の変更】') + g.name + ' さん', (wait ? (needCard ? '在留カードの写真が届きました。' : '国籍などの答えが変わりました。本人に確かめてください。') + '運営の画面で決めてください。\n' + (ctx.siteUrl || '') + '#/admin\n\n' : '') + (moved ? '口座が変わりました。LINE で本人に確かめるまで、この人は振込ファイルに入りません。確かめたら、「口座」の表の「口座が変わった日」を消してください。' : ''));
      return { status: o.status };
    },
    // ツアーのあとの報告。交通費はここで受け取る
    report: function (ctx, p) {
      var g = guideBy(ctx, p.token), a = ctx.db.apps().filter(function (x) { return x.id === String(p.appId) && x.token === g.token; })[0], n = Number(String(p.travel == null || p.travel === '' ? 0 : p.travel).normalize('NFKC'));
      if (!a || a.status !== '確定' || ms(a.date, a.end) > ctx.now.getTime()) fail('closed');
      if (a.paid) fail('paid');
      if (!(n >= 0 && n <= 1000 && n === Math.floor(n))) fail('travel');
      var note = clean(p.note, 600); ctx.db.updateApp(a.id, { travel: String(n), report: note || '報告あり' });
      if (ops(ctx)) ctx.mail(ops(ctx), '【ツアーの報告】' + g.name + ' さん ' + a.date + ' ' + TOURS[a.tour].ja, '交通費：' + yen(n) + '円\n\n' + (note || '（ひとことはありません）'));
      return { ok: true };
    },
    code: function (ctx, p) {
      var mail = clean(p.email, 120).toLowerCase();
      if (!EMAIL.test(mail)) fail('email');
      var known = ctx.db.guides().some(function (x) { return x.email === mail; });
      if (p.login === true && !known) return { ok: true }; // 登録があるかどうかは教えない
      if (ctx.cache.get('wait:' + mail) && ctx.cache.get('code:' + mail)) return { ok: true }; // 1分以内は送り直さない（前の番号が使える）
      if (!ctx.allow()) fail('busy'); // サイト全体で送れる数の上限
      var n = ctx.code();
      ctx.cache.put('code:' + mail, n + '|0|' + (ctx.now.getTime() + 900000), 900); ctx.cache.put('wait:' + mail, '1', 60);
      var sent = p.lang === 'en' ? ctx.mail(mail, 'Okaeri Trip: your code is ' + n, 'Your code is ' + n + '\nEnter it on the page within 15 minutes.\n\nIf you did not ask for this, please ignore this email.\n\nOkaeri Trip')
        : ctx.mail(mail, '【Okaeri Trip】確認の番号：' + n, '確認の番号は ' + n + ' です。\n15分以内に、画面に入れてください。\n\n心当たりのない方は、このメールを無視してください。\n\nOkaeri Trip');
      if (sent === false) { ctx.cache.remove('wait:' + mail); if (p.login !== true) fail('mail'); }
      return { ok: true };
    },
    login: function (ctx, p) {
      var mail = clean(p.email, 120).toLowerCase();
      checkCode(ctx, mail, p.code);
      var g = ctx.db.guides().filter(function (x) { return x.email === mail; })[0];
      return g ? { token: g.token } : fail('code');
    },
    // video は、このサイトから送った動画なら 'file'、ドライブの番号が分からない前の分は 'sent'、本人がリンクで送ったならそのリンク
    me: function (ctx, p) {
      var g = guideBy(ctx, p.token), slots = {}, po = payoutOf(ctx, g); welcome(ctx, g);
      if (!g.refCode) { g.refCode = refCode(g); ctx.db.updateGuide(g.token, { refCode: g.refCode }); } // 前から登録している人も、表で紹介コードを探せるように書いておく（同じ作り方なので、何度書いても同じ）
      var live = g.status === '登録済み'; if (live) slotsOf(ctx).forEach(function (s) { slots[s.id] = s; }); // 合格の前は、案件も応募もまだないので読まない（そのぶん速い）
      var profile = checkProfile(g).value; profile.canWork = true; profile.privacy = true;
      var apps = live ? ctx.db.apps() : [], marks = live ? ctx.db.marks() : [], st = standing(g, apps, marks, live ? ctx.db.hist() : [], ctx.now), today = jst(ctx.now).slice(0, 10);
      return {
        profile: profile, proof: !!g.proof, refCode: refCode(g), video: g.video ? (g.videoFile ? 'file' : /^https:\/\/drive\.google\.com\/file\//.test(g.video) ? 'sent' : g.video) : '', status: g.status, step: stepOf(g, po), payout: maskPayout(po), rank: rankOn(g, today), nextRank: g.nextRank || '', nextFrom: normDate(g.nextFrom), pause: paused(g, ctx.now), grow: stepOf(g, po) === 'ok' ? grow(Object.assign({}, g, { rank: rankOn(g, today) }), apps, ctx.now) : null, back: st.orig ? { to: st.orig, left: st.left } : null, contract: g.contract === '署名済み' || (g.contract === '署名待ち' && g.signToken) ? g.contract : '未',
        line: member(g) ? (ctx.lineUrl || '') : '',
        shift: stepOf(g, po) === 'ok' ? shiftOf(ctx, g) : null,
        apps: apps.filter(function (a) { return a.token === g.token; }).map(function (a) {
          var s = { id: a.slotId, tour: a.tour, date: a.date, start: a.start, end: a.end, guests: parseInt(a.guests, 10) || (slots[a.slotId] || {}).guests || 0 };
          var r = publicSlot(s); r.appId = a.id; r.status = a.status; r.created = a.created; r.total = parseInt(a.total, 10) || 0; r.travel = int(a.travel); r.adjust = int(a.adjust); r.off = a.done === '中止'; r.report = !!a.report; r.paid = /^\d{4}-\d\d$/.test(a.paid) ? a.paid : ''; r.fixed = !!a.paid; r.past = ms(s.date, s.end) < ctx.now.getTime();
          r.gone = r.off && marks.some(function (m) { return m.appId === a.id && m.state !== '取り消し' && NOT_DONE.indexOf(m.kind) >= 0; }); // ツアーの中止ではなく、担当を外れた回
          r.arrived = stamp(a.arrived).slice(11); r.canArrive = on(a) && !a.arrived && startMs(a) - 7200000 <= ctx.now.getTime() && !r.past;
          if (r.past && r.status === '確認中') r.status = '見送り'; // 決まらないまま終わった回
          return r;
        })
      };
    },
    update: function (ctx, p) {
      var g = guideBy(ctx, p.token), c = checkProfile(p.profile);
      c.value.email = g.email; // メールは本人確認のかわりなので、ここでは変えない
      c.bad = c.bad.filter(function (k) { return k !== 'email'; });
      if (c.value.experience === 'pro' && !g.proof && !proofOk(p.proof)) c.bad.push('proof');
      if (p.proof != null && p.proof !== '' && !proofOk(p.proof)) c.bad.push('proof');
      if (c.bad.length) fail('profile:' + c.bad.join(','));
      // 出し直した写真は新しいファイルにする。前の写真は消さずにドライブに残す（書き込みに失敗しても、どちらかは必ず残る）
      if (c.value.experience === 'pro' && proofOk(p.proof)) c.value.proof = ctx.files.image('経験の証明_' + g.name, p.proof);
      ctx.db.updateGuide(g.token, c.value);
      return { ok: true };
    },
    apply: function (ctx, p) {
      var g = guideBy(ctx, p.token), apps = ctx.db.apps(), all = slotsOf(ctx);
      if (g.status === '見送り') fail('not_allowed');
      var po = payoutOf(ctx, g); if (stepOf(g, po) !== 'ok') fail('locked'); if (paused(g, ctx.now)) fail('paused');
      var ids = (Array.isArray(p.slotIds) ? p.slotIds : []).map(String).filter(function (x, i, a) { return a.indexOf(x) === i; });
      if (!ids.length || ids.length > 20) fail('no_slot');
      var mine = apps.filter(function (a) { return a.token === g.token && ACTIVE.indexOf(a.status) >= 0 && a.done !== '中止'; });
      var picked = ids.map(function (id) {
        var s = all.filter(function (x) { return x.id === id; })[0];
        if (!s || !isOpen(s, apps, ctx.now)) fail('closed');
        if (g.age !== '20+' && TOURS[s.tour].minAge >= 20) fail('age');
        if (visaOver(po, s.date)) fail('visa');
        return s;
      });
      picked.forEach(function (s, i) {
        if (mine.some(function (m) { return overlap(m, s); }) || picked.some(function (q, j) { return j < i && overlap(q, s); })) fail('overlap');
      });
      picked.forEach(function (s) {
        ctx.db.addApp({ id: ctx.uuid().slice(0, 8), created: ctx.now.toISOString(), name: g.name, email: g.email, slotId: s.id, tour: s.tour, date: s.date, start: s.start, end: s.end, status: '確認中', token: g.token });
      });
      if (ops(ctx)) ctx.mail(ops(ctx), '【応募】' + g.name + ' さん（' + picked.length + '件）', picked.map(function (s) { return '・' + TOURS[s.tour].ja + ' ' + s.date + ' ' + s.start + '〜' + s.end; }).join('\n') + '\n\nスプレッドシートの「応募」で、確定か見送りを決めてください。');
      return { count: picked.length };
    },
    // 集合場所に着いた。開始の2時間前から、終わるまで押せる
    arrive: function (ctx, p) {
      var g = guideBy(ctx, p.token), a = ctx.db.apps().filter(function (x) { return x.id === String(p.appId) && x.token === g.token; })[0], t = ctx.now.getTime();
      if (!a || !on(a) || endMs(a) <= t) fail('closed'); if (a.arrived) return { at: stamp(a.arrived).slice(11) }; if (startMs(a) - 7200000 > t) fail('early');
      var v = nowStamp(ctx.now); ctx.db.updateApp(a.id, { arrived: v }); return { at: v.slice(11) };
    },
    cancel: function (ctx, p) {
      var g = guideBy(ctx, p.token);
      var a = ctx.db.apps().filter(function (x) { return x.id === String(p.appId) && x.token === g.token; })[0];
      if (!a) fail('closed');
      if (a.status !== '確認中') fail('confirmed');
      ctx.db.updateApp(a.id, { status: '取り消し' });
      return { ok: true };
    }
  };

  // 契約書 第2条の「担当が決まったら知らせること」をすべて入れたメール
  function confirmMail(g, a, slot, now) {
    var t = TOURS[a.tour], s = slot, p = pay(s, rankOn(g, s.date));
    var h = Math.floor(p.minutes / 60), m = p.minutes % 60, rate = p.base + p.plus, asked = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    if (g.lang === 'en') return { subject: 'Okaeri Trip: confirmed, ' + t.en + ' on ' + a.date, body:
      'Hi ' + g.name + ',\n\nYou are confirmed as the guide for this tour.\n\nClient: Okaeri Trip\nGuide: ' + g.name + '\nDate of request: ' + asked + '\nTour: ' + t.en + '\nDate and time: ' + a.date + ', ' + s.start + ' to ' + s.end + ' (' + h + ' h' + (m ? ' ' + m + ' min' : '') + ')\nMeeting point: ' + t.meetEn + '\nTour ends at: ' + t.endEn + '\nGuests: ' + (s.guests || 'to be confirmed') +
      '\nPay: JPY ' + yen(rate) + ' per hour' + (p.plus ? ' (' + yen(p.base) + ' + ' + p.plus + ' for 6 or more guests)' : '') + ' x ' + h + ' h' + (m ? ' ' + m + ' min' : '') + ' = JPY ' + yen(p.total) + ', tax included\nTravel cost: actual cost, up to JPY 1,000\nPayment date: ' + payDate(a.date) + ' (bank transfer)\n\nEverything else follows the Tour Guide Service Agreement' + (g.signedLabelEn ? ' (' + g.signedLabelEn + ')' : '') + ' you signed.\nIf you cannot make it, please tell us as soon as you know.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】確定のお知らせ：' + t.ja + '（' + a.date + '）', body:
      g.name + ' 様\n\n下のツアーの担当が決まりました。\n\n発注者：Okaeri Trip\nガイド：' + g.name + '\nお願いした日：' + asked + '\nツアー：' + t.ja + '\n日時：' + a.date + ' ' + s.start + '〜' + s.end + '（' + h + '時間' + (m ? m + '分' : '') + '）\n集合場所：' + t.meetJa + '\n解散場所：' + t.endJa + '\nお客さまの人数：' + (s.guests ? s.guests + '名' : '決まりしだいお知らせします') +
      '\n報酬：1時間 ' + yen(rate) + '円' + (p.plus ? '（' + yen(p.base) + '円＋6名以上の回 ' + p.plus + '円）' : '') + ' × ' + h + '時間' + (m ? m + '分' : '') + ' ＝ ' + yen(p.total) + '円（税込み）\n交通費：実費（1回1,000円まで）\n支払日：' + payDate(a.date) + '（銀行振込）\n\nそのほかは、署名していただいたツアーガイド業務委託契約書' + (g.signedLabel ? '（' + g.signedLabel + '）' : '') + 'のとおりです。\n行けなくなったときは、分かった時点ですぐにご連絡ください。\n\nOkaeri Trip' };
  }
  // 確定の直前に、最新の内容でもう一度確かめる
  function blocked(g, a, slot, apps) {
    if (g.age !== '20+' && TOURS[slot.tour].minAge >= 20) return 'age';
    return apps.some(function (x) { return x.id !== a.id && x.token === a.token && on(x) && overlap(x, slot); }) ? 'overlap' : '';
  }
  function passMail(g, url) {
    if (g.lang === 'en') return { subject: 'Okaeri Trip: you passed the video check', body: 'Hi ' + g.name + ',\n\nThank you for your video. You passed our video check.\n\nNext is your freelance agreement. We will email you when it is ready to sign on the site. Once you have signed, we will send you our official LINE link. After that, register your bank details and you can add your shifts.\nWe have only just started running tours, so there may be few jobs at first. We will give you a script for each tour before the day.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】動画の合格のお知らせ', body: g.name + ' 様\n\n動画をお送りいただき、ありがとうございました。動画は合格です。\n\n次は、業務委託契約書です。サイトの「契約書」のページにお出しします。用意ができたらメールでお知らせしますので、電子でご署名をお願いします。ご署名を確認できたら、公式 LINE の友だち追加リンクをお送りします。そのあと口座を登録すると、シフトを登録できます。\nツアーは始めたばかりのため、案件が少ない時期があります。担当が決まったら、ツアーごとの台本をお渡しします。\n\nOkaeri Trip' };
  }

  // 署名が確かめられた人に送る。公式 LINE の URL を出すメールは、これだけ
  function welcomeMail(g, url, line) {
    if (g.lang === 'en') return { subject: 'Okaeri Trip: add us on LINE and register your bank details', body: 'Hi ' + g.name + ',\n\nYour agreement is signed. Thank you, and welcome to the team.\n\nThere are two things to do next.\n\n1. Add our official LINE account\nWe use it for job news and for messages on tour days.\n' + line + '\nThis link is for guides who have signed. Please do not share it.\n\n2. Register your bank details\nPlease use the link below. Once this is done, you can add your shifts.\n' + url + '#/start\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】公式 LINE の追加と口座登録のお願い', body: g.name + ' 様\n\n契約書のご署名を確認しました。ありがとうございます。これからよろしくお願いします。\n\nお願いしたいことが2つあります。\n\n1. 公式 LINE を友だち追加してください\n案件のお知らせや、ツアー当日のご連絡に使います。\n' + line + '\nこのリンクは、署名が終わったガイドの方だけにお送りしています。ほかの方には渡さないでください。\n\n2. 口座を登録してください\n下のリンクからお願いします。終わると、シフトを登録できます。\n' + url + '#/start\n\nOkaeri Trip' };
  }

  function rejectMail(g) {
    if (g.lang === 'en') return { subject: 'Okaeri Trip: about your application', body: 'Hi ' + g.name + ',\n\nThank you for applying to guide with Okaeri Trip, and for sending us your video. We watched it carefully.\n\nWe are sorry to say that we will not be moving forward with your application this time.\n\nThank you again for your time and interest.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】選考結果のお知らせ', body: g.name + ' 様\n\nこのたびは、Okaeri Trip のガイドにご応募いただき、ありがとうございました。お送りいただいた動画を拝見しました。\n\n選考の結果、誠に残念ですが、今回はお見送りとさせていただきます。ご希望に沿えず、申し訳ありません。\n\nお忙しいなか、動画の撮影やご登録にお時間をいただき、ありがとうございました。\n\nOkaeri Trip' };
  }
  function contractMail(g, url, until) {
    if (g.lang === 'en') return { subject: 'Okaeri Trip: your agreement is ready to sign', body: 'Hi ' + g.name + ',\n\nYour Tour Guide Service Agreement is ready. Please log in with this email address, read it, and sign if you agree. An English reference translation is included.\n' + url + '#/contract\n\nPlease sign by ' + until + '. If you have a question, you can write to us on the same page.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】業務委託契約書のご確認とご署名のお願い', body: g.name + ' 様\n\nツアーガイド業務委託契約書の用意ができました。\nこのメールアドレスでログインして内容を読み、同意していただける場合はご署名をお願いします。\n' + url + '#/contract\n\n期限：' + until + ' まで\nわからないところは、同じページから質問できます。\n\nOkaeri Trip' };
  }

  return {
    TOURS: TOURS, RATES: RATES, OLD_RANK: OLD_RANK, BIG_GROUP: BIG_GROUP, ASK_KINDS: ASK_KINDS, checkAsk: checkAsk, pay: pay, payDate: payDate, overlap: overlap, normSlot: normSlot, videoProblem: videoProblem, checkProfile: checkProfile, confirmMail: confirmMail, passMail: passMail, contractMail: contractMail, syncContract: syncContract, welcome: welcome, blocked: blocked, ready: ready, stepOf: stepOf, checkPayout: checkPayout, bankName: bankName, grow: grow, rankOn: rankOn, nowStamp: nowStamp, standing: standing, pendings: pendings, pendText: pendText, late: late, settle: settle, paused: paused, payments: payments, isOpen: isOpen, total: total, num: num, bankCsv: bankCsv, statementMail: statementMail, VISAS: VISAS, tourKey: tourKey, VIDEO_MAX: VIDEO_MAX, normDate: normDate, normTime: normTime,
    handle: function (ctx, action, p) {
      try {
        if (!Object.prototype.hasOwnProperty.call(actions, action)) fail('busy');
        var d = actions[action](ctx, p || {}), out = { ok: true, data: d };
        // 送ったあとの自分の情報も、同じ返事で渡す（もう1回聞きに行くぶんの待ち時間をなくす）
        if (p && p.withMe && ['register', 'login', 'update', 'videoDone', 'videoChunk', 'videoLink', 'payout', 'sign'].indexOf(action) >= 0 && !(d && d.done === false)) try { out.me = actions.me(ctx, { token: (d && d.token) || p.token }); } catch (x) { if (ctx.log) ctx.log(x); }
        return out;
      } catch (e) { if (!e.code && ctx.log) ctx.log(e); return { ok: false, error: e.code || 'busy' }; }
    }
  };
})();
