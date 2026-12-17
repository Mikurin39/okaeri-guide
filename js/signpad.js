/* 署名の画面（署名のページとガイド募集サイトの両方で使う）。元は esign/tools/signpad.js。
   直したら esign/tools/build.mjs → 募集サイトの dev/sync.mjs の順に動かす。
   SignPad.open(文言) … 画面いっぱいの署名欄を開く。決定で線の一覧、閉じると null が返る
   SignPad.draw(canvas, 線) … 900×300 の canvas に描く */
window.SignPad = (function () {
  var W = 900, H = 300, PEN = 5, MARGIN = 24;
  var CSS = '.spad{position:fixed;inset:0;width:100%;max-width:none;height:100vh;height:100dvh;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:#f4f3f0;color:#1f1c19;overflow:hidden}' +
    '.spad .sp-in{position:absolute;left:0;top:0;width:100%;height:100%;display:flex;flex-direction:column}.spad .sp-in.turned{left:100%;width:100vh;width:100dvh;height:100vw;transform:rotate(90deg);transform-origin:0 0}.spad::backdrop{background:#1f1c19}' +
    '.spad,.spad *{box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}.spad,.spad *{touch-action:pan-x pan-y pinch-zoom}.spad .sp-area,.spad .sp-area *{touch-action:pinch-zoom}' +
    '.spad .sp-top{flex:none;padding:calc(14px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) 10px calc(16px + env(safe-area-inset-left))}' +
    '.spad .sp-top h2{margin:0;font-size:18px;line-height:1.4}.spad .sp-top p{margin:4px 0 0;font-size:14px;line-height:1.6;color:#54504a}' +
    '.spad .sp-area{position:relative;flex:1;min-height:0;margin:0 calc(12px + env(safe-area-inset-right)) 0 calc(12px + env(safe-area-inset-left));background:#fff;border:1px solid #857d71;border-radius:4px;overflow:hidden}' +
    '.spad canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair}' +
    '.spad .sp-line{position:absolute;left:6%;right:6%;top:68%;border-bottom:1px solid #cfc8bc;pointer-events:none}' +
    '.spad .sp-hint{position:absolute;left:6%;right:6%;top:calc(68% + 8px);font-size:14px;color:#6d675e;pointer-events:none}' +
    '.spad .sp-err{position:absolute;left:6%;right:6%;top:12px;margin:0;font-size:15px;font-weight:700;color:#a5281b;pointer-events:none}' +
    '.spad .sp-bar{flex:none;display:flex;gap:8px;padding:10px calc(12px + env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left))}' +
    '.spad .sp-bar button{appearance:none;min-height:50px;padding:8px 14px;border:1px solid #54504a;border-radius:4px;background:#fff;color:#1f1c19;font:inherit;font-size:15px;line-height:1.3;cursor:pointer;touch-action:manipulation}' +
    '.spad .sp-bar .sp-ok{flex:1;border-color:var(--sp-accent,#14345e);background:var(--sp-accent,#14345e);color:#fff;font-weight:700;font-size:16px}' +
    '.spad button:focus-visible{outline:2px solid var(--sp-accent,#14345e);outline-offset:2px}' +
    '.spad .sp-turn{appearance:none;min-height:44px;margin:8px 0 0;padding:6px 14px;border:1px solid #54504a;border-radius:4px;background:#fff;color:#1f1c19;font:inherit;font-size:15px;cursor:pointer;touch-action:manipulation}' +
    '.spad .sp-in.low .sp-top{display:flex;align-items:center;gap:14px;padding-top:6px;padding-bottom:6px}.spad .sp-in.low .sp-top h2{font-size:15px}.spad .sp-in.low .sp-top p{display:none}.spad .sp-in.low .sp-turn{margin:0 0 0 auto;min-height:40px;font-size:14px}' +
    '.spad .sp-in.low .sp-bar{justify-content:flex-end;padding-top:8px;padding-bottom:calc(8px + env(safe-area-inset-bottom))}.spad .sp-in.low .sp-bar button{min-height:44px}.spad .sp-in.low .sp-bar .sp-ok{flex:0 1 260px}';

  // 点のあいだを丸くつないで描く
  function ink(g, strokes, pen) {
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1f1c19'; g.lineWidth = pen;
    strokes.forEach(function (s) {
      g.beginPath(); g.moveTo(s[0][0], s[0][1]);
      if (s.length < 3) g.lineTo(s[s.length - 1][0] + (s.length === 1 ? .1 : 0), s[s.length - 1][1]);
      else { for (var i = 1; i < s.length - 1; i++) g.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2); g.lineTo(s[i][0], s[i][1]); }
      g.stroke();
    });
  }
  function draw(cv, strokes) { cv.width = W; cv.height = H; ink(cv.getContext('2d'), strokes, PEN); }
  function box(strokes) {
    var b = [1e9, 1e9, -1e9, -1e9];
    strokes.forEach(function (s) { s.forEach(function (p) { b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; }); });
    return { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] };
  }
  // どんな形の画面で書いても、900×300 のまん中に、形をくずさず大きく収める
  function fit(strokes) {
    var b = box(strokes), k = Math.min((W - MARGIN * 2) / Math.max(b.w, 1), (H - MARGIN * 2) / Math.max(b.h, 1), 6);
    return strokes.map(function (s) { return s.map(function (p) { return [Math.round((p[0] - b.x - b.w / 2) * k + W / 2), Math.round((p[1] - b.y - b.h / 2) * k + H / 2)]; }); });
  }
  // 点が多すぎると受け取れないので、形が変わらない範囲で間引く
  function thin(strokes, max) {
    var n = strokes.reduce(function (a, s) { return a + s.length; }, 0), step = Math.ceil(n / max);
    return step < 2 ? strokes : strokes.map(function (s) { return s.filter(function (p, i) { return i % step === 0 || i === s.length - 1; }); });
  }

  function open(t) {
    if (!document.getElementById('spadCss')) { var st = document.createElement('style'); st.id = 'spadCss'; st.textContent = CSS; document.head.appendChild(st); }
    return new Promise(function (done) {
      var d = document.createElement('dialog'), back = document.activeElement, strokes = [], cur = null, pid = null, base = null, view = null, result = null;
      d.className = 'spad'; d.setAttribute('aria-labelledby', 'spH');
      d.innerHTML = '<div class="sp-in"><div class="sp-top"><h2 id="spH"></h2><p></p><button type="button" class="sp-turn"></button></div><div class="sp-area"><div class="sp-line"></div><span class="sp-hint"></span><canvas role="img"></canvas><p class="sp-err" role="alert"></p></div>' +
        '<div class="sp-bar"><button type="button" class="sp-x"></button><button type="button" class="sp-c"></button><button type="button" class="sp-ok"></button></div></div>';
      var q = function (s) { return d.querySelector(s); }, cv = q('canvas'), g = cv.getContext('2d'), hint = q('.sp-hint'), err = q('.sp-err'), box1 = q('.sp-in'), turned = false, wide = window.matchMedia('(orientation:landscape)'), over = document.documentElement.style.overflow;
      q('h2').textContent = t.title; q('.sp-top p').textContent = t.turn; hint.textContent = t.hint; cv.setAttribute('aria-label', t.title);
      q('.sp-x').textContent = t.close; q('.sp-c').textContent = t.clear; q('.sp-ok').textContent = t.ok;
      document.body.appendChild(d); document.documentElement.style.overflow = 'hidden'; d.showModal(); q('.sp-x').focus({ preventScroll: true });

      function dim() { return { width: cv.offsetWidth, height: cv.offsetHeight }; }
      function look() {
        if (wide.matches) turned = false; // 本当に横になったら、回すのをやめる
        box1.classList.toggle('turned', turned); box1.classList.toggle('low', turned || (wide.matches && window.innerHeight <= 500));
        var b = q('.sp-turn'); b.textContent = turned ? t.upright : t.sideways; b.style.display = wide.matches || !matchMedia('(pointer:coarse)').matches ? 'none' : '';
        q('.sp-top p').style.display = b.style.display; size();
      }
      function paint() {
        var r = dim(), dpr = window.devicePixelRatio || 1;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
        g.setTransform(dpr * view.k, 0, 0, dpr * view.k, dpr * (r.width / 2 - base.w / 2 * view.k), dpr * (r.height / 2 - base.h / 2 * view.k));
        ink(g, strokes, 3.5); hint.style.display = strokes.length ? 'none' : '';
      }
      // 途中で縦と横を変えても、書いた線はそのまま残す
      function size() {
        var r = dim(), dpr = window.devicePixelRatio || 1; if (!r.width || !r.height) return;
        cur = pid = null;
        if (!base || !strokes.length) base = { w: r.width, h: r.height };
        view = { k: Math.min(1, r.width / base.w, r.height / base.h) };
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); paint();
      }
      function at(e) {
        var r = cv.getBoundingClientRect(), n = dim(), x = turned ? e.clientY - r.top : e.clientX - r.left, y = turned ? r.right - e.clientX : e.clientY - r.top;
        return [(x - n.width / 2) / view.k + base.w / 2, (y - n.height / 2) / view.k + base.h / 2];
      }
      function add(e) { var p = at(e), l = cur[cur.length - 1]; if (Math.abs(p[0] - l[0]) + Math.abs(p[1] - l[1]) >= 1.5) cur.push(p); }
      cv.addEventListener('pointerdown', function (e) {
        if (pid !== null || e.button > 0) return; // 手のひらなど、2か所目のふれた点は使わない
        e.preventDefault(); pid = e.pointerId; try { cv.setPointerCapture(pid); } catch (x) {}
        err.textContent = ''; cur = [at(e)]; strokes.push(cur); paint();
      });
      cv.addEventListener('pointermove', function (e) {
        if (e.pointerId !== pid || !cur) return; e.preventDefault();
        var all = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (all.length ? all : [e]).forEach(add); paint();
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { cv.addEventListener(n, function (e) {
        if (e.pointerId !== pid) return;
        if (n === 'pointercancel' && cur && cur.length < 6) { strokes.pop(); paint(); } // 2本指で広げ始めたときの、ごみの線は残さない
        cur = pid = null;
      }); });
      // iPhone で、長押しの虫めがね・文字の選択・画面の引っぱりが出ないように止める。
      // 2本指は止めない（ページを拡大したまま開いたときに、元の大きさへ戻せるように）
      ['touchstart', 'touchmove'].forEach(function (n) { q('.sp-area').addEventListener(n, function (e) { if (e.touches.length < 2 && e.cancelable) e.preventDefault(); }, { passive: false }); });
      ['contextmenu', 'selectstart'].forEach(function (n) { d.addEventListener(n, function (e) { e.preventDefault(); }); });

      q('.sp-c').onclick = function () { strokes = []; cur = pid = null; err.textContent = ''; size(); };
      q('.sp-turn').onclick = function () { turned = !turned; look(); };
      q('.sp-x').onclick = function () { d.close(); };
      q('.sp-ok').onclick = function () {
        var n = strokes.reduce(function (a, s) { return a + s.length; }, 0), b = n ? box(strokes) : { w: 0, h: 0 };
        if (n < 12 || Math.max(b.w, b.h) < 40) { err.textContent = t.empty; return; }
        var out = fit(thin(strokes, 4000)), o = box(out);
        if (o.w < 70) { err.textContent = t.across; return; } // 縦に長い署名は、契約書の欄に入らない
        result = out; d.close();
      };
      var ro = window.ResizeObserver ? new ResizeObserver(size) : null;
      if (ro) ro.observe(q('.sp-area')); window.addEventListener('resize', look);
      d.addEventListener('close', function () { if (ro) ro.disconnect(); window.removeEventListener('resize', look); document.documentElement.style.overflow = over; d.remove(); if (back && back.isConnected) back.focus({ preventScroll: true }); done(result); });
      look();
    });
  }
  return { open: open, draw: draw };
})();
