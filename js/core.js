/* 案件・応募の決まりごと（画面・Google・試験で同じものを使う）。
   ここを直したら `node dev/sync.mjs` で site/js/core.js に写す。 */
var Core = (function () {
  var TOURS = {
    izakaya:   { ja: '新宿はしご酒',       en: 'Shinjuku izakaya crawl',     start: '18:00', end: '21:00', minAge: 20,
                 meetJa: '思い出横丁（新宿駅西口の近く）', meetEn: 'Omoide Yokocho, near Shinjuku Station West Exit', endJa: 'ゴールデン街', endEn: 'Golden Gai' },
    shibuya:   { ja: '渋谷はしご酒',       en: 'Shibuya bar hop',            start: '17:30', end: '20:40', minAge: 20, two: 7,
                 meetJa: '壁画「明日の神話」の前（JR渋谷駅とマークシティの間の通路）', meetEn: '"Myth of Tomorrow" mural, between JR Shibuya Station and Mark City', endJa: 'のんべい横丁', endEn: 'Nonbei Yokocho' },
    shimokita: { ja: '下北沢さんぽ',       en: 'Shimokitazawa walk',         start: '16:30', end: '19:30', minAge: 20, two: 7,
                 meetJa: '下北沢駅 中央口', meetEn: 'Shimokitazawa Station, Central Exit', endJa: 'スズナリ横丁', endEn: 'Suzunari Yokocho' },
    shrine:    { ja: '明治神宮と浅草寺',   en: 'Meiji Jingu and Senso-ji',   start: '09:00', end: '13:10', minAge: 18, two: 9,
                 meetJa: 'JR原宿駅 西口', meetEn: 'JR Harajuku Station, West Exit', endJa: '浅草寺の近く', endEn: 'Near Senso-ji' }
  };
  // ガイドの評価制度 第9版（2026-11-30）
  var RATES = { '緑': 1300, '青': 1400, '銀': 1500, '黒': 1600, '金': 1800 };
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
    var base = RATES[rank] || RATES['緑'], plus = slot.guests >= BIG_GROUP ? BIG_PLUS : 0, min = minutes(slot);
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
  function checkProfile(p) {
    p = p || {};
    var o = {
      name: clean(p.name, 80), email: clean(p.email, 120).toLowerCase(), station: clean(p.station, 60),
      age: p.age === '18-19' ? '18-19' : p.age === '20+' ? '20+' : '',
      english: ['daily', 'work', 'native'].indexOf(p.english) >= 0 ? p.english : '',
      languages: clean(p.languages, 120),
      experience: ['none', 'some', 'pro'].indexOf(p.experience) >= 0 ? p.experience : '',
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
  var CLIMB = [['青', 3, 1], ['銀', 10, 3], ['黒', 25, 8], ['金', 50, 15]];
  // その人が、いま何回・何件で、次のランクまであとどれだけか。中止の回と、まだ終わっていない回は数えない
  function grow(g, apps, now) {
    var tours = int(g.toursAdd) + apps.filter(function (a) { var d = normDate(a.date), e = normTime(a.end); return a.token === g.token && on(a) && a.done !== '確認' && d && e && ms(d, e) < now.getTime(); }).length;
    var stars = int(g.stars), rank = RATES[g.rank] ? g.rank : '緑', order = Object.keys(RATES), next = null, reach = rank;
    CLIMB.forEach(function (c) {
      if (order.indexOf(c[0]) <= order.indexOf(rank)) return;
      var left = { tours: Math.max(0, c[1] - tours), stars: Math.max(0, c[2] - stars) };
      if (!next) next = { rank: c[0], rate: RATES[c[0]], tours: c[1], stars: c[2], left: left };
      if (!left.tours && !left.stars) reach = c[0];
    });
    return { tours: tours, stars: stars, rank: rank, rate: RATES[rank], next: next, reach: reach === rank ? '' : reach };
  }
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

  function got(ctx, g, url) {
    if (g.status !== '動画待ち' && g.status !== '審査中') fail('video_closed'); // 送っているあいだに合否が決まった
    ctx.db.updateGuide(g.token, { video: url, status: '審査中' });
    if (ctx.ownerEmail) ctx.mail(ctx.ownerEmail, '【動画が届きました】' + g.name + ' さん', '動画の審査をお願いします。\n\n名前：' + g.name + '\n最寄り駅：' + g.station + '\n動画：' + url + (g.experience === 'pro' ? '\n\n有料ガイド20回以上、または全国通訳案内士と答えています。確かめられたら、合格のときに「青」を選んでください。' : '') + '\n\n運営の画面：' + (ctx.siteUrl || '') + '#/admin');
  }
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
    if (visaOver(po, s.date)) return { ng: g.name + ' さんの在留カードは、この日より前に期限が切れます。新しいカードを出してもらってください。' };
    if (!s.open) return { ng: 'この案件は「募集中」ではありません。' };
    if (ms(s.date, s.start) <= ctx.now.getTime()) return { ng: 'この案件は、もう始まっています。' };
    if (apps.filter(function (x) { return x.slotId === a.slotId && on(x); }).length >= s.need) return { ng: 'この案件は、もう必要な人数が決まっています。' };
    var b = blocked(g, a, s, apps);
    if (b) return { ng: b === 'age' ? '20歳以上の方だけが担当できる案件です。' : g.name + ' さんは、同じ時間に別のツアーの担当が決まっています。' };
    return { a: a, g: g, s: s, m: confirmMail(g, a, s, ctx.now), note: g.signToken ? '' : '【注意】' + signName + 'に署名の記録がありません。表に手で「署名済み」と入れた方です。契約を結んでいることを確かめてください。\n\n' };
  }

  /* ---- 運営の画面。OWNER_EMAIL に届く番号でだけ入れる。口座番号はここには出さない ---- */
  function admin(ctx, p) { var k = clean(p.admin, 80); if (k.length < 20 || ctx.cache.get('adm:' + k) !== '1') fail('admin'); }
  function say(m) { var e = new Error(m); e.code = 'say:' + m; throw e; }
  function pick(ctx, p) { var g = ctx.db.guides().filter(function (x) { return x.gid === String(p.gid) && x.gid; })[0]; return g || say('ガイドの行が見つかりません。'); }
  function mailOr(ctx, to, m, undo) { if (ctx.mail(to, m.subject, m.body) === false) { undo(); say('メールを送れなかったので、元に戻しました。'); } }

  var actions = {
    adminCode: function (ctx) {
      if (!ctx.ownerEmail) fail('busy');
      if (ctx.cache.get('wait:admin') && ctx.cache.get('code:admin')) return { ok: true };
      if (!ctx.allow()) fail('busy');
      var n = ctx.code(); ctx.cache.put('code:admin', n + '|0|' + (ctx.now.getTime() + 900000), 900); ctx.cache.put('wait:admin', '1', 60);
      if (ctx.mail(ctx.ownerEmail, '【Okaeri Trip】運営の画面の番号：' + n, '運営の画面に入る番号は ' + n + ' です。15分以内に入れてください。\n心当たりがなければ、そのままにしてください。だれにも教えないでください。') === false) { ctx.cache.remove('wait:admin'); fail('mail'); }
      return { ok: true };
    },
    adminLogin: function (ctx, p) { checkCode(ctx, 'admin', p.code); var k = ctx.uuid() + ctx.uuid(); ctx.cache.put('adm:' + k, '1', 21600); return { admin: k }; },
    adminList: function (ctx, p) {
      admin(ctx, p);
      var po = ctx.db.payouts(), today = jst(ctx.now).slice(0, 10), slots = slotsOf(ctx), names = {}, apps = ctx.db.apps();
      return {
        guides: ctx.db.guides().map(function (g) { var q = po.filter(function (x) { return x.token === g.token; })[0]; names[g.token] = g.gid;
          return { gid: g.gid, name: g.name, created: g.created, status: g.status, rank: g.rank, contract: g.contract, video: g.video, station: g.station, age: g.age, english: g.english, languages: g.languages, experience: g.experience, note: g.note, step: stepOf(g, q), grow: stepOf(g, q) === 'ok' ? grow(g, apps, ctx.now) : null, payout: q ? { status: q.status, nation: q.nation, visa: q.visa, visaUntil: q.visaUntil, resident: q.resident, front: q.front, back: q.back, ver: q.updated } : null }; }).reverse(),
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
      ctx.db.updateGuide(g.token, { status: '登録済み', rank: p.rank === '青' ? '青' : '緑' });
      mailOr(ctx, g.email, passMail(g, ctx.siteUrl || ''), function () { ctx.db.updateGuide(g.token, old); }); return { ok: true };
    },
    adminReject: function (ctx, p) { admin(ctx, p); var g = pick(ctx, p); if (g.status !== '審査中') say('「審査中」の人だけ見送りにできます。'); ctx.db.updateGuide(g.token, { status: '見送り' }); return { ok: true }; },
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
      ctx.db.updateGuide(g.token, { stars: String(n) }); return { ok: true };
    },
    // 在留カードを確かめた。写真は消して、期限と確かめた日だけ残す
    adminPayout: function (ctx, p) {
      admin(ctx, p); var g = pick(ctx, p), q = payoutOf(ctx, g), yes = p.ok === true, pics = q ? [q.front, q.back].filter(String) : [];
      if (!q || q.status !== '確認中') say('「確認中」の口座だけ決められます。');
      if (String(p.ver || '') !== String(q.updated)) say('画面を開いたあとに、本人が出し直しています。「読み直す」を押して、新しい内容を確かめてください。');
      ctx.db.setPayout({ token: g.token, status: yes ? '確認済み' : '出し直し', checked: jst(ctx.now).slice(0, 10), front: '', back: '' });
      pics.forEach(function (x) { if (x) ctx.files.trash(x); });
      var en = g.lang === 'en', url = (ctx.siteUrl || '') + (yes ? '#/jobs' : '#/payout');
      ctx.mail(g.email, en ? (yes ? 'Okaeri Trip: you can now apply for tours' : 'Okaeri Trip: please send your residence card again') : yes ? '【Okaeri Trip】案件に応募できるようになりました' : '【Okaeri Trip】在留カードをもう一度お送りください', (en ? 'Hi ' + g.name + ',\n\n' + (yes ? 'Your registration is complete. You can now see open tours and apply.' : 'We could not confirm your residence card. Please check the photos and the expiry date, and send them again.') : g.name + ' 様\n\n' + (yes ? '登録がすべて終わりました。募集中のツアーを見て、応募できます。' : '在留カードを確認できませんでした。写真と期限を確かめて、もう一度お送りください。')) + '\n' + url + '\n\nOkaeri Trip');
      return { ok: true };
    },
    // 1回目は中身を見せるだけ。同じ中身のまま2回目が来たら、確定してメールする
    adminConfirm: function (ctx, p) {
      admin(ctx, p); var r = ready(ctx, String(p.appId), '電子契約のしくみ'); if (r.ng) say(r.ng);
      if (!p.body) return { to: r.g.email, subject: r.m.subject, body: r.m.body, note: r.note };
      if (p.body !== r.m.body) say('内容が変わりました。もう一度押して、メールを確かめてください。');
      ctx.db.updateApp(r.a.id, { status: '確定', start: r.s.start, end: r.s.end, guests: r.s.guests || '', total: pay(r.s, r.g.rank).total });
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
      if (c.bad.length) fail('profile:' + c.bad.join(','));
      checkCode(ctx, c.value.email, p.code);
      var same = ctx.db.guides().filter(function (g) { return g.email === c.value.email; })[0];
      if (same) return { token: same.token, exists: true }; // 登録済みの人。メールは確かめたので、そのままログイン
      var g = c.value; g.token = ctx.uuid(); g.gid = ctx.uuid(); g.video = ''; g.status = '動画待ち'; g.rank = '緑'; g.contract = '未'; g.created = ctx.now.toISOString();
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
      var id = ctx.uuid(), url = ctx.files.start({ name: jst(ctx.now).slice(0, 10) + '_' + g.name + (type === 'video/quicktime' ? '.mov' : type === 'video/webm' ? '.webm' : '.mp4'), type: type, size: size });
      ctx.cache.put('up:' + g.token, JSON.stringify({ id: id, url: url, size: size, next: 0 }), 21600);
      return { id: id, chunk: CHUNK };
    },
    videoChunk: function (ctx, p) {
      if (p.id && ctx.cache.get('upok:' + clean(p.token, 80)) === p.id) return { next: Math.floor(+p.offset), done: true }; // 最後の返事だけが途切れて、送り直されたとき
      var g = guideBy(ctx, p.token), u = JSON.parse(ctx.cache.get('up:' + g.token) || 'null'), at = Math.floor(+p.offset), data = String(p.data || '');
      if (!u || u.id !== p.id) fail('video_again');
      var end = function () { got(ctx, g, 'https://drive.google.com/file/d/' + u.file + '/view'); ctx.cache.put('upok:' + g.token, u.id, 21600); ctx.cache.remove('up:' + g.token); return { next: u.size, done: true }; };
      if (u.file) return end(); // ドライブには入ったのに、表に書けなかったとき
      if (at !== u.next) return { next: u.next, done: false }; // 返事が途切れて送り直されたとき。続きの場所を教える
      var len = Math.floor(data.length * 3 / 4) - (data.slice(-2) === '==' ? 2 : data.slice(-1) === '=' ? 1 : 0);
      if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(data) || len !== Math.min(CHUNK, u.size - at)) fail('video_again');
      var r = ctx.files.put(u.url, at, len, u.size, data);
      if (!r.done) { u.next = r.next == null ? at + len : r.next; ctx.cache.put('up:' + g.token, JSON.stringify(u), 21600); return { next: u.next, done: false }; }
      u.file = r.id; ctx.cache.put('up:' + g.token, JSON.stringify(u), 21600); return end();
    },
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
      if (ctx.ownerEmail && (wait || moved)) ctx.mail(ctx.ownerEmail, (wait ? '【確認のお願い】' : '【口座の変更】') + g.name + ' さん', (wait ? (needCard ? '在留カードの写真が届きました。' : '国籍などの答えが変わりました。本人に確かめてください。') + '運営の画面で決めてください。\n' + (ctx.siteUrl || '') + '#/admin\n\n' : '') + (moved ? '口座が変わりました。LINE で本人に確かめるまで、この人は振込ファイルに入りません。確かめたら、「口座」の表の「口座が変わった日」を消してください。' : ''));
      return { status: o.status };
    },
    // ツアーのあとの報告。交通費はここで受け取る
    report: function (ctx, p) {
      var g = guideBy(ctx, p.token), a = ctx.db.apps().filter(function (x) { return x.id === String(p.appId) && x.token === g.token; })[0], n = Number(String(p.travel == null || p.travel === '' ? 0 : p.travel).normalize('NFKC'));
      if (!a || a.status !== '確定' || ms(a.date, a.end) > ctx.now.getTime()) fail('closed');
      if (a.paid) fail('paid');
      if (!(n >= 0 && n <= 1000 && n === Math.floor(n))) fail('travel');
      var note = clean(p.note, 600); ctx.db.updateApp(a.id, { travel: String(n), report: note || '報告あり' });
      if (ctx.ownerEmail) ctx.mail(ctx.ownerEmail, '【ツアーの報告】' + g.name + ' さん ' + a.date + ' ' + TOURS[a.tour].ja, '交通費：' + yen(n) + '円\n\n' + (note || '（ひとことはありません）'));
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
    me: function (ctx, p) {
      var g = guideBy(ctx, p.token), slots = {}, po = payoutOf(ctx, g); welcome(ctx, g);
      slotsOf(ctx).forEach(function (s) { slots[s.id] = s; });
      var profile = checkProfile(g).value; profile.canWork = true; profile.privacy = true;
      return {
        profile: profile, video: g.video ? (/^https:\/\/drive\.google\.com\/file\//.test(g.video) ? 'file' : g.video) : '', status: g.status, step: stepOf(g, po), payout: maskPayout(po), rank: RATES[g.rank] ? g.rank : '緑', grow: stepOf(g, po) === 'ok' ? grow(g, ctx.db.apps(), ctx.now) : null, contract: g.contract === '署名済み' || (g.contract === '署名待ち' && g.signToken) ? g.contract : '未',
        line: member(g) ? (ctx.lineUrl || '') : '',
        apps: ctx.db.apps().filter(function (a) { return a.token === g.token; }).map(function (a) {
          var s = { id: a.slotId, tour: a.tour, date: a.date, start: a.start, end: a.end, guests: parseInt(a.guests, 10) || (slots[a.slotId] || {}).guests || 0 };
          var r = publicSlot(s); r.appId = a.id; r.status = a.status; r.created = a.created; r.total = parseInt(a.total, 10) || 0; r.travel = int(a.travel); r.adjust = int(a.adjust); r.off = a.done === '中止'; r.report = !!a.report; r.paid = /^\d{4}-\d\d$/.test(a.paid) ? a.paid : ''; r.fixed = !!a.paid; r.past = ms(s.date, s.end) < ctx.now.getTime();
          if (r.past && r.status === '確認中') r.status = '見送り'; // 決まらないまま終わった回
          return r;
        })
      };
    },
    update: function (ctx, p) {
      var g = guideBy(ctx, p.token), c = checkProfile(p.profile);
      c.value.email = g.email; // メールは本人確認のかわりなので、ここでは変えない
      c.bad = c.bad.filter(function (k) { return k !== 'email'; });
      if (c.bad.length) fail('profile:' + c.bad.join(','));
      ctx.db.updateGuide(g.token, c.value);
      return { ok: true };
    },
    apply: function (ctx, p) {
      var g = guideBy(ctx, p.token), apps = ctx.db.apps(), all = slotsOf(ctx);
      if (g.status === '見送り') fail('not_allowed');
      var po = payoutOf(ctx, g); if (stepOf(g, po) !== 'ok') fail('locked');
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
      if (ctx.ownerEmail) ctx.mail(ctx.ownerEmail, '【応募】' + g.name + ' さん（' + picked.length + '件）', picked.map(function (s) { return '・' + TOURS[s.tour].ja + ' ' + s.date + ' ' + s.start + '〜' + s.end; }).join('\n') + '\n\nスプレッドシートの「応募」で、確定か見送りを決めてください。');
      return { count: picked.length };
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
    var t = TOURS[a.tour], s = slot, p = pay(s, g.rank);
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
    if (g.lang === 'en') return { subject: 'Okaeri Trip: you passed the video check', body: 'Hi ' + g.name + ',\n\nThank you for your video. You passed our video check.\n\nNext is your freelance agreement. We will email you when it is ready to sign on the site. Once you have signed, we will send you our official LINE link. After that, register your bank details and you can apply for open tours.\nWe have only just started running tours, so there may be few jobs at first. We will give you a script for each tour before the day.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】動画の合格のお知らせ', body: g.name + ' 様\n\n動画をお送りいただき、ありがとうございました。動画は合格です。\n\n次は、業務委託契約書です。サイトの「契約書」のページにお出しします。用意ができたらメールでお知らせしますので、電子でご署名をお願いします。ご署名を確認できたら、公式 LINE の友だち追加リンクをお送りします。そのあと口座を登録すると、募集中のツアーに応募できます。\nツアーは始めたばかりのため、案件が少ない時期があります。担当が決まったら、ツアーごとの台本をお渡しします。\n\nOkaeri Trip' };
  }

  // 署名が確かめられた人に送る。公式 LINE の URL を出すメールは、これだけ
  function welcomeMail(g, url, line) {
    if (g.lang === 'en') return { subject: 'Okaeri Trip: add us on LINE', body: 'Hi ' + g.name + ',\n\nYour agreement is signed. Thank you, and welcome to the team.\n\nPlease add our official LINE account. We use it for day-to-day messages and on tour days.\n' + line + '\n\nThis link is for guides who have signed. Please do not share it.\n\nThe guide manual (in Japanese), with the urgent phone number, is here. Log in with this email address to read it.\n' + url + '#/manual\n\nNext, register your bank details on the site. Then you can apply for open tours.\n' + url + '#/start\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】公式 LINE のご案内', body: g.name + ' 様\n\n契約書のご署名を確認しました。ありがとうございます。これからよろしくお願いします。\n\n下のリンクから、公式 LINE を友だち追加してください。ふだんのご連絡と、ツアー当日のご連絡に使います。\n' + line + '\n\nこのリンクは、署名が終わったガイドの方だけにお送りしています。ほかの方には渡さないでください。\n\n当日のお願いと急ぎの電話番号は、ガイドマニュアルにあります。このメールアドレスでログインすると見られます。\n' + url + '#/manual\n\n次は、口座の登録です。終わると、募集中のツアーに応募できます。\n' + url + '#/start\n\nOkaeri Trip' };
  }

  function contractMail(g, url, until) {
    if (g.lang === 'en') return { subject: 'Okaeri Trip: your agreement is ready to sign', body: 'Hi ' + g.name + ',\n\nYour Tour Guide Service Agreement is ready. Please log in with this email address, read it, and sign if you agree. An English reference translation is included.\n' + url + '#/contract\n\nPlease sign by ' + until + '. If you have a question, you can write to us on the same page.\n\nOkaeri Trip' };
    return { subject: '【Okaeri Trip】業務委託契約書のご確認とご署名のお願い', body: g.name + ' 様\n\nツアーガイド業務委託契約書の用意ができました。\nこのメールアドレスでログインして内容を読み、同意していただける場合はご署名をお願いします。\n' + url + '#/contract\n\n期限：' + until + ' まで\nわからないところは、同じページから質問できます。\n\nOkaeri Trip' };
  }

  return {
    TOURS: TOURS, RATES: RATES, BIG_GROUP: BIG_GROUP, ASK_KINDS: ASK_KINDS, checkAsk: checkAsk, pay: pay, payDate: payDate, overlap: overlap, normSlot: normSlot, videoProblem: videoProblem, checkProfile: checkProfile, confirmMail: confirmMail, passMail: passMail, contractMail: contractMail, syncContract: syncContract, welcome: welcome, blocked: blocked, ready: ready, stepOf: stepOf, checkPayout: checkPayout, bankName: bankName, grow: grow, payments: payments, isOpen: isOpen, total: total, num: num, bankCsv: bankCsv, statementMail: statementMail, VISAS: VISAS, tourKey: tourKey, VIDEO_MAX: VIDEO_MAX, normDate: normDate, normTime: normTime,
    handle: function (ctx, action, p) {
      try {
        if (!Object.prototype.hasOwnProperty.call(actions, action)) fail('busy');
        return { ok: true, data: actions[action](ctx, p || {}) };
      } catch (e) { if (!e.code && ctx.log) ctx.log(e); return { ok: false, error: e.code || 'busy' }; }
    }
  };
})();
