// 골라줘 구슬 레이스 화면: 이름마다 공 하나, 동시에 굴려 결승선 순서로 뽑기
(function () {
  var el = document.querySelector('[data-tool="race"]');
  if (!el) return;
  var SRC = (document.currentScript && document.currentScript.src) || "";
  // 예전 첫 화면(룰렛) 공유 주소로 들어오면 룰렛으로 보냄
  if (/^#i=/.test(location.hash)) { location.replace("roulette/" + location.hash); return; }
  if (!window.Matter || !window.GollaRace || !window.Golla) return;
  var M = window.Matter, RC = window.GollaRace, G = window.Golla;
  var $ = function (s) { return el.querySelector(s); };
  var PAL = ["#3182f6", "#f04452", "#15c47e", "#fe9800", "#a234c7", "#18a5a5", "#ff6b9a", "#8a5a44", "#2fb4e0", "#e8b10b",
    "#5b5bd6", "#6b7684", "#0ca678", "#ff7a45", "#c2255c", "#2b8a3e", "#7048e8", "#1c7ed6", "#f59f00", "#e64980",
    "#20c997", "#4263eb", "#a9711d", "#9c36b5", "#fd7e14", "#495057", "#74b816", "#d6336c", "#15aabf", "#862e9c"];
  var SAMPLE = ["민준", "서연", "도윤", "하은", "지호", "수아", "예준", "지유", "시우", "서윤", "주원", "하린", "지훈", "채원", "건우",
    "지아", "우진", "윤서", "선우", "다은", "연우", "수빈", "유준", "예린", "정우", "소율", "승현", "가은", "준서", "나윤"];
  var MAX = 30, KEY = "golla-race";
  var STEP = RC.STEP, FIN = RC.FINISH, WW = RC.W;

  var stage = $(".rstage"), cv = $(".rcv"), ctx = cv.getContext("2d");
  var ta = $("textarea"), chipsEl = $(".rchips"), goBtn = $(".rgo"), rankEl = $(".rrank"), cntEl = $(".rcount");
  var toastEl = $(".rtoast"), hintEl = $(".rhint"), resEl = $(".rres"), actEl = $(".ract"), msgEl = $(".rmsg");

  function rand() {
    var c = window.crypto;
    if (c && c.getRandomValues) { var a = new Uint32Array(1); c.getRandomValues(a); return a[0] / 4294967296; }
    return Math.random();
  }
  function store(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(KEY) || "null"); localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { return null; } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function buzz(p) { if (navigator.vibrate) try { navigator.vibrate(p || 30); } catch (e) {} }

  // ---------------------------------------------------------------- 이름과 색
  var colors = {}, names = [], cols = [];
  var saved = store();
  var fromHash = (location.hash.match(/^#r=(.*)$/) || [])[1];
  if (fromHash) { try { ta.value = decodeURIComponent(fromHash); } catch (e) {} }
  else if (saved && saved.t) ta.value = saved.t;
  if (saved && saved.c) colors = saved.c;

  function readNames() {
    var list = G.parseItems(ta.value).slice(0, MAX), seen = {};
    // 같은 이름은 뒤에 번호를 붙여 구분
    return list.map(function (n) { seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? n + seen[n] : n; });
  }
  function assign() {
    names = readNames();
    var used = {};
    cols = names.map(function (n) {
      var c = colors[n];
      if (c && !used[c]) { used[c] = 1; return c; }
      return null;
    });
    cols = cols.map(function (c, i) {
      if (c) return c;
      for (var k = 0; k < PAL.length; k++) { var p = PAL[(i + k) % PAL.length]; if (!used[p]) { used[p] = 1; colors[names[i]] = p; return p; } }
      return PAL[i % PAL.length];
    });
  }
  function save() {
    var keep = {};
    names.forEach(function (n, i) { keep[n] = cols[i]; });
    colors = Object.assign(colors, keep);
    store({ t: ta.value, c: keep });
    var v = names.join("\n");
    if (window.history.replaceState) window.history.replaceState(null, "", v ? "#r=" + encodeURIComponent(v) : location.pathname);
  }
  function renderChips() {
    chipsEl.innerHTML = names.map(function (n, i) {
      return '<button type="button" class="rchip" data-i="' + i + '" aria-label="' + esc(n) + ' 공 색 바꾸기"><i style="background:' + cols[i] + '"></i>' + esc(n) + "</button>";
    }).join("") + (G.parseItems(ta.value).length > MAX ? '<span class="small">최대 30명까지만 달려요</span>' : "");
  }
  chipsEl.addEventListener("click", function (ev) {
    var b = ev.target.closest(".rchip");
    if (!b || busy()) return;
    var i = +b.getAttribute("data-i"), cur = PAL.indexOf(cols[i]);
    for (var k = 1; k <= PAL.length; k++) {
      var p = PAL[(cur + k) % PAL.length];
      if (cols.indexOf(p) < 0) { cols[i] = p; colors[names[i]] = p; break; }
    }
    b.querySelector("i").style.background = cols[i];
    if (race && phase === "idle" && r3) { race.balls.forEach(function (B) { B.col = cols[B.who]; }); r3build(); wake(300); }
    b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump");
    save();
    if (race && phase === "idle") race.balls.forEach(function (B) { B.col = cols[B.who]; });
  });

  // ---------------------------------------------------------------- 화면 크기와 색
  var cssW = 360, cssH = 480, dpr = 1, scale = 1, viewH = 480, theme = {};
  function readTheme() {
    var s = getComputedStyle(el);
    var g = function (k, d) { return (s.getPropertyValue(k) || "").trim() || d; };
    theme = { card: g("--card", "#fff"), fill: g("--fill", "#f2f4f6"), fill2: g("--fill2", "#e5e8eb"), text: g("--text", "#191f28"), mute: g("--mute", "#8b95a1"), brand: g("--brand", "#3182f6") };
    theme.dark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
    theme.course = theme.dark ? "#4a4a55" : "#c9cfd6";
    theme.peg = theme.dark ? "#5c5c68" : "#b0b8c1";
  }
  function fit() {
    var w = stage.clientWidth || 360, h = stage.clientHeight || 480;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cssW = w; cssH = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    scale = w / WW; viewH = h / scale;
    if (r3) { r3.resize(w, h, dpr); viewH = r3.viewHeight(); }
    if (!running && race) { if (r3) draw3d(performance.now()); else draw(performance.now()); }
  }

  // ---------------------------------------------------------------- 레이스 상태
  var race = null, phase = "idle", mode = "first", decided = null, finCount = 0, resultAt = 0;
  var IDLE = 40, camY = 40, camV = 0, camX = 180, camXV = 0, lookX = 180, lookXV = 0, zoom = 1, shake = 0;
  var slow = 1, acc = 0, last = 0, running = false, quietUntil = 0;
  var r3 = null, glc = null;
  var trails = [], confetti = [], sparks = [], toastTimer = 0, lastToast = 0, rankStr = "", rankAt = 0;
  function busy() { return phase === "count" || phase === "run"; }

  function build() {
    assign();
    var order = G.shuffle(names.map(function (_, i) { return i; }));
    race = RC.create(M, { names: names, rand: rand, order: order });
    race.balls.forEach(function (B) { B.col = cols[B.who]; B.name = names[B.who]; });
    trails = race.balls.map(function () { return []; });
    snap(); lerpState(0);
    if (r3) r3build();
    decided = null; finCount = 0; slow = 1; acc = 0; confetti = []; sparks = [];
  }
  function preview() {
    if (busy()) return;
    phase = "idle";
    build();
    camY = IDLE;
    wake(2600);
  }

  var cdTimer = [];
  function start() {
    if (busy()) return;
    assign();
    if (names.length < 2) { resEl.innerHTML = '<p class="warn">이름을 2개 이상 넣어 주세요.</p>'; return; }
    save(); renderChips();
    build();
    for (var i = 0; i < 160; i++) race.step(); // 공을 출발 상자에 미리 가라앉힘
    snap(); lerpState(0);
    mode = (el.querySelector('input[name="rmode"]:checked') || {}).value || "first";
    phase = "count"; camY = IDLE;
    el.classList.add("racing"); el.classList.remove("finished");
    goBtn.disabled = true; goBtn.textContent = "달리는 중…";
    resEl.innerHTML = ""; actEl.hidden = true; hintEl.hidden = true; rankEl.innerHTML = ""; rankStr = "";
    var top = stage.getBoundingClientRect().top;
    if (top < 90 || top > window.innerHeight * 0.35) stage.scrollIntoView({ behavior: "smooth", block: "start" });
    wake(1e9);
    ["3", "2", "1", "GO!"].forEach(function (s, k) {
      cdTimer.push(setTimeout(function () {
        cntEl.textContent = s; cntEl.className = "rcount on" + (s === "GO!" ? " go" : "");
        buzz(s === "GO!" ? 60 : 15);
        if (s === "GO!") { race.open(); phase = "run"; }
      }, 200 + k * 720));
    });
    cdTimer.push(setTimeout(function () { cntEl.className = "rcount"; }, 200 + 3 * 720 + 650));
  }
  goBtn.addEventListener("click", start);

  function standings() { return race.standings(); }
  function decide() {
    var n = names.length, f = race.finished;
    if (decided === null) {
      if (mode === "first" && f.length >= 1) decided = f[0];
      if (mode === "last" && f.length >= n - 1) decided = f.length === n ? f[n - 1] : standings()[n - 1];
      if (decided !== null) {
        resultAt = performance.now();
        buzz([60, 40, 120]);
        burst();
        showResult();
        cntEl.textContent = (mode === "first" ? "🏆 " : "💥 ") + names[decided];
        cntEl.className = "rcount champ";
        void cntEl.offsetWidth; cntEl.className = "rcount champ on";
      }
    }
    if (f.length !== finCount) {
      finCount = f.length;
      if (decided !== null) showResult();
      if (f.length === n) finish();
    }
  }
  function finish() {
    phase = "done";
    el.classList.remove("racing"); el.classList.add("finished");
    goBtn.disabled = false; goBtn.textContent = "다시 레이스";
    actEl.hidden = false; msgEl.textContent = "";
    wake(3500);
  }
  function showResult() {
    var n = names.length, f = race.finished;
    var order = f.concat(standings().slice(f.length));
    var lab = mode === "first" ? "1등 당첨" : "꼴등 당첨";
    var html = '<div class="rwin' + (resEl.firstChild ? "" : " pop") + '"><small>' + lab + '</small><b><i style="background:' + cols[decided] + '"></i>' + esc(names[decided]) + "</b></div>";
    html += '<ol class="rlist">' + order.map(function (w, k) {
      var B = race.balls.filter(function (x) { return x.who === w; })[0];
      var t = B && B.done ? (B.time / 1000).toFixed(1) + "초" : "달리는 중";
      return '<li class="' + (w === decided ? "hit" : "") + (B && B.done ? "" : " run") + '"><em>' + (k + 1) + '</em><i style="background:' + cols[w] + '"></i><span>' + esc(names[w]) + "</span><small>" + t + "</small></li>";
    }).join("") + "</ol>";
    resEl.innerHTML = html;
    lastText = "🏁 구슬 레이스 결과 (" + lab + ")\n당첨: " + names[decided] + "\n\n" + order.map(function (w, k) { return (k + 1) + "등 " + names[w]; }).join("\n");
  }
  var lastText = "";
  $(".rcopy").addEventListener("click", function () {
    if (!lastText) return;
    var t = lastText + "\n\n" + location.href.split("#")[0];
    var done = function () { msgEl.textContent = "복사했어요. 카톡에 붙여 넣으세요."; };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () { msgEl.textContent = "복사가 안 되면 길게 눌러 직접 복사하세요."; });
    else msgEl.textContent = "복사가 안 되면 길게 눌러 직접 복사하세요.";
  });
  $(".ragain").addEventListener("click", start);

  // ---------------------------------------------------------------- 실시간 순위와 알림
  function updateRank(now) {
    if (now - rankAt < 150 || phase !== "run") return;
    rankAt = now;
    var s = standings(), n = s.length, items = [];
    for (var k = 0; k < Math.min(3, n); k++) items.push([k + 1 + "", s[k]]);
    if (mode === "last" && n > 3) items.push(["꼴찌", s[n - 1]]);
    var str = items.map(function (x) { return x[0] + ":" + x[1]; }).join("|");
    if (str === rankStr) return;
    rankStr = str;
    rankEl.innerHTML = items.map(function (x) {
      return '<span class="' + (x[0] === "꼴찌" ? "last" : "") + '"><em>' + x[0] + '</em><i style="background:' + cols[x[1]] + '"></i>' + esc(names[x[1]]) + "</span>";
    }).join("");
  }
  function toast(text) {
    var now = performance.now();
    if (now - lastToast < 900) return;
    lastToast = now;
    toastEl.textContent = text;
    toastEl.classList.remove("on"); void toastEl.offsetWidth; toastEl.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("on"); }, 1500);
  }
  function handleHits() {
    race.takeHits().forEach(function (h) {
      if (h.k === "warp") {
        toast((h.kind === "back" ? "↩️ " + names[h.who] + " 되돌아가기!" : "🌀 " + names[h.who] + " 지름길!"));
        puff(h.x, h.y, h.kind === "back" ? "#f04452" : "#7048e8");
        puff(h.tx, h.ty, h.kind === "back" ? "#f04452" : "#7048e8");
      } else if (h.k === "smash") {
        toast("🔨 " + names[h.who] + " 날아감!");
        puff(h.x, h.y, "#7048e8", 14);
        shake = Math.max(shake, 7); buzz(25);
      } else if (h.k === "bump") puff(h.x, h.y, "#ff6b9a", 5);
      else if (h.k === "jump") puff(h.x, h.y, "#fe9800", 5);
    });
  }
  function puff(x, y, c, n) {
    n = n || 12;
    for (var i = 0; i < n; i++) {
      var a = rand() * Math.PI * 2, v = 0.6 + rand() * 1.6;
      sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: c });
    }
    if (sparks.length > 160) sparks.splice(0, sparks.length - 160);
  }
  function burst() {
    for (var i = 0; i < 90; i++) {
      confetti.push({ x: cssW * (0.15 + rand() * 0.7), y: cssH * 0.55, vx: (rand() - 0.5) * 9, vy: -5 - rand() * 7, r: rand() * 6, vr: (rand() - 0.5) * 0.4,
        w: 5 + rand() * 5, h: 3 + rand() * 4, c: PAL[Math.floor(rand() * 12)], life: 1 });
    }
  }

  // ---------------------------------------------------------------- 카메라와 슬로 모션
  // 부드럽게 따라가기 (스프링처럼 속도까지 이어지게)
  function damp(cur, target, vel, st, dt) {
    var w = 2 / st, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    var ch = cur - target, tmp = (vel + w * ch) * dt;
    return [target + (ch + tmp) * e, (vel - w * tmp) * e];
  }
  function camera(dt) {
    var live = race.balls.filter(function (B) { return !B.done; });
    var target = IDLE, fx = WW / 2;
    if (phase === "run" || phase === "done") {
      if (!live.length) target = FIN + 110 - viewH;
      else {
        var lead = live.reduce(function (a, b) { return b.ry > a.ry ? b : a; });
        var tail = live.reduce(function (a, b) { return b.ry < a.ry ? b : a; });
        var focus = (mode === "last" && race.finished.length > 0) ? tail : lead;
        target = focus.ry - viewH * 0.42;
        fx = focus.rx;
      }
    }
    target = Math.max(IDLE, Math.min(FIN + 110 - viewH, target));
    var s = dt / 1000, r;
    r = damp(camY, target, camV, 0.42, s); camY = r[0]; camV = r[1];
    r = damp(camX, WW / 2 + (fx - WW / 2) * 0.32, camXV, 0.8, s); camX = r[0]; camXV = r[1];
    r = damp(lookX, WW / 2 + (fx - WW / 2) * 0.12, lookXV, 0.8, s); lookX = r[0]; lookXV = r[1];
    // 승부가 갈리는 순간 느리게
    var want = 1;
    if (phase === "run" && decided === null) {
      var y = live.map(function (B) { return B.ry; }).sort(function (a, b) { return b - a; });
      if (mode === "first" && y.length > 1 && y[0] > FIN - 150 && y[0] - y[1] < 70) want = 0.35;
      if (mode === "last" && live.length === 2 && y[1] > FIN - 220) want = 0.35;
    }
    slow += (want - slow) * Math.min(1, dt / 160);
    var wz = 1 + 0.25 * (1 - slow) / 0.65;
    zoom += (wz - zoom) * Math.min(1, dt / 300);
    shake *= Math.exp(-dt / 140);
  }

  // ---------------------------------------------------------------- 그리기
  var CAPS = [[180, 270, "핀볼 숲"], [180, 740, "풍차"], [300, 960, "점프대"], [180, 1440, "갈림길"], [44, 1724, "지름길"], [180, 2085, "시소"], [318, 2505, "진자 망치"]];
  function line(x1, y1, x2, y2, w, c) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
  function rodAt(x, y, ang, len, w, c) { var dx = Math.cos(ang) * len / 2, dy = Math.sin(ang) * len / 2; line(x - dx, y - dy, x + dx, y + dy, w, c); }
  function vis(y, pad) { return y > camY - (pad || 40) && y < camY + viewH + (pad || 40); }

  function draw(now) {
    if (!race) return;
    var t = race.time();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.card; ctx.fillRect(0, 0, cssW, cssH);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, -camY * dpr * scale);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    // 결승선
    if (vis(FIN, 60)) {
      var sq = 12;
      for (var cx = 8, k = 0; cx < WW - 8; cx += sq, k++) {
        ctx.fillStyle = k % 2 ? theme.text : theme.card; ctx.fillRect(cx, FIN - sq, sq, sq);
        ctx.fillStyle = k % 2 ? theme.card : theme.text; ctx.fillRect(cx, FIN, sq, sq);
      }
      ctx.fillStyle = theme.mute; ctx.font = "700 12px Pretendard Variable,Pretendard,sans-serif"; ctx.textAlign = "center";
      ctx.fillText("FINISH", WW / 2, FIN + 28);
    }
    // 구역 이름
    ctx.font = "700 11px Pretendard Variable,Pretendard,sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = theme.mute;
    ctx.globalAlpha = 0.7;
    CAPS.forEach(function (c) { if (vis(c[1])) ctx.fillText(c[2], c[0], c[1]); });
    ctx.globalAlpha = 1;
    // 고정 장애물
    race.shapes.forEach(function (s) {
      if (s.k === "wall") return;
      if (s.k === "seg" || s.k === "lip") { if (vis(Math.min(s.y1, s.y2), 60) || vis(Math.max(s.y1, s.y2), 60)) line(s.x1, s.y1, s.x2, s.y2, s.th, theme.course); }
      else if (s.k === "peg") { if (vis(s.y)) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fillStyle = theme.peg; ctx.fill(); } }
      else if (s.k === "bumper") {
        if (!vis(s.y)) return;
        var age = t - s.hit, sc = age < 220 ? 1 + 0.28 * (1 - age / 220) : 1;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * sc, 0, 6.2832); ctx.fillStyle = "#ff6b9a"; ctx.fill();
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * sc * 0.55, 0, 6.2832); ctx.fillStyle = age < 220 ? "#fff" : "rgba(255,255,255,.55)"; ctx.fill();
      } else if (s.k === "gate") { ctx.setLineDash([6, 8]); line(12, s.y, WW - 12, s.y, 4, theme.mute); ctx.setLineDash([]); }
      else if (s.k === "wedge") { if (vis(s.pts[0][1])) { ctx.beginPath(); ctx.moveTo(s.pts[0][0], s.pts[0][1]); ctx.lineTo(s.pts[1][0], s.pts[1][1]); ctx.lineTo(s.pts[2][0], s.pts[2][1]); ctx.closePath(); ctx.fillStyle = theme.course; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = theme.course; ctx.stroke(); } }
    });
    // 벽
    ctx.fillStyle = theme.fill2; ctx.fillRect(0, camY - 50, 7, viewH + 100); ctx.fillRect(WW - 7, camY - 50, 7, viewH + 100);
    // 부스터·점프대·구멍
    race.sensors.forEach(function (s) {
      if (s.k === "boost") {
        if (!vis(s.y1, 60)) return;
        var nx = s.uy, ny = -s.ux; if (ny > 0) { nx = -nx; ny = -ny; }
        var n = Math.floor(s.len / 20), ph = (t / 300) % 1;
        ctx.lineWidth = 3; ctx.strokeStyle = "#15c47e";
        for (var i = 0; i < n; i++) {
          var d = ((i + ph) / n) * s.len, px = s.x1 + s.ux * d + nx * 9, py = s.y1 + s.uy * d + ny * 9;
          ctx.globalAlpha = 0.25 + 0.6 * Math.sin(Math.PI * (i + ph) / n);
          ctx.beginPath(); ctx.moveTo(px - s.ux * 4 + nx * 4, py - s.uy * 4 + ny * 4); ctx.lineTo(px, py); ctx.lineTo(px - s.ux * 4 - nx * 4, py - s.uy * 4 - ny * 4); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (s.k === "jump") {
        if (!vis(s.y)) return;
        var hot = t - (s.hit || -1e9) < 200;
        ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.dir, 1);
        ctx.beginPath(); ctx.moveTo(-12, 8); ctx.quadraticCurveTo(6, 6, 12, -6); ctx.lineTo(12, 8); ctx.closePath();
        ctx.fillStyle = hot ? "#ffc14d" : "#fe9800"; ctx.fill();
        ctx.restore();
      } else if (s.k === "portal") {
        var col = s.kind === "back" ? "#f04452" : "#7048e8";
        [[s.x, s.y, 1], [s.tx, s.ty, 0.35]].forEach(function (p) {
          if (!vis(p[1])) return;
          ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(t / 260 * (s.kind === "back" ? -1 : 1)); ctx.globalAlpha = p[2];
          for (var r = 0; r < 3; r++) { ctx.beginPath(); ctx.arc(0, 0, s.r + 3 - r * 4, r, r + 4.2); ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.stroke(); }
          ctx.restore();
        });
      }
    });
    // 움직이는 장애물
    race.movers.forEach(function (m) {
      if (m.k === "mill") {
        if (!vis(m.y, m.r + 20)) return;
        for (var i = 0; i < m.arms; i++) rodAt(m.x, m.y, m.rang + Math.PI * i / m.arms, m.r * 2, 10, theme.brand);
        ctx.beginPath(); ctx.arc(m.x, m.y, 7, 0, 6.2832); ctx.fillStyle = theme.card; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = theme.brand; ctx.stroke();
      } else if (m.k === "paddle") { if (vis(m.y)) rodAt(m.rpx, m.y, 0, m.len, 10, "#fe9800"); }
      else if (m.k === "seesaw") {
        if (!vis(m.y)) return;
        rodAt(m.x, m.y, m.rang, m.len, 10, "#18a5a5");
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - 10, m.y + 18); ctx.lineTo(m.x + 10, m.y + 18); ctx.closePath(); ctx.fillStyle = theme.course; ctx.fill();
      } else if (m.k === "hammer") {
        if (!vis(m.y, 120)) return;
        var a = m.rang, hx = m.x - Math.sin(a) * m.len, hy = m.y + Math.cos(a) * m.len;
        line(m.x, m.y, hx, hy, 8, "#4e5968");
        ctx.save(); ctx.translate(hx, hy); ctx.rotate(a);
        ctx.fillStyle = "#7048e8"; roundRect(-m.hr * 1.3, -m.hr * 0.85, m.hr * 2.6, m.hr * 1.7, 7); ctx.fill();
        ctx.fillStyle = "#ffd43b"; ctx.fillRect(-m.hr * 0.9, -m.hr * 0.85, m.hr * 0.34, m.hr * 1.7); ctx.fillRect(m.hr * 0.56, -m.hr * 0.85, m.hr * 0.34, m.hr * 1.7);
        ctx.restore();
        ctx.beginPath(); ctx.arc(m.x, m.y, 8, 0, 6.2832); ctx.fillStyle = "#4e5968"; ctx.fill();
      }
    });
    // 공 자취
    race.balls.forEach(function (B, i) {
      if (B.done) return;
      var p = { x: B.rx, y: B.ry }, tr = trails[i];
      tr.push(p.x, p.y); if (tr.length > 16) tr.splice(0, 2);
      if (!vis(p.y) || tr.length < 4) return;
      ctx.beginPath(); ctx.moveTo(tr[0], tr[1]);
      for (var k = 2; k < tr.length; k += 2) ctx.lineTo(tr[k], tr[k + 1]);
      ctx.globalAlpha = 0.22; ctx.lineWidth = race.R * 1.3; ctx.strokeStyle = B.col; ctx.stroke(); ctx.globalAlpha = 1;
    });
    // 공
    var R = race.R, fs = Math.round(R * 1.15);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "800 " + fs + "px Pretendard Variable,Pretendard,sans-serif";
    race.balls.forEach(function (B) {
      var x, y;
      if (B.done) { var per = Math.floor((WW - 30) / (R * 2 + 4)); x = 18 + R + ((B.place - 1) % per) * (R * 2 + 4); y = FIN + 52 + Math.floor((B.place - 1) / per) * (R * 2 + 4); }
      else { x = B.rx; y = B.ry; }
      if (!vis(y)) return;
      ctx.beginPath(); ctx.arc(x, y, R, 0, 6.2832); ctx.fillStyle = B.col; ctx.fill();
      ctx.beginPath(); ctx.arc(x - R * 0.35, y - R * 0.38, R * 0.32, 0, 6.2832); ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText(B.done ? String(B.place) : B.name.charAt(0), x, y + 0.5);
    });
    // 불꽃
    sparks.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 6.2832); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // ---- 화면 좌표: 이름표, 미니맵, 꽃가루
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    labels();
    minimap();
    confetti.forEach(function (c) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 1.5));
      ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
    });
  }
  // 코스 좌표 → 화면 좌표
  function scr(x, y, z) { return r3 ? r3.project(x, y, z) : [x * scale, (y - camY) * scale]; }
  function labels() {
    var s = race.standings(), show = {};
    var n = names.length;
    if (n <= 10) s.forEach(function (w) { show[w] = 1; });
    else { s.slice(0, 3).forEach(function (w) { show[w] = 1; }); show[s[n - 1]] = 1; }
    ctx.font = "700 12px Pretendard Variable,Pretendard,-apple-system,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    race.balls.forEach(function (B) {
      if (B.done || !show[B.who]) return;
      var q = scr(B.rx, B.ry - race.R, r3 ? r3.D / 2 + race.R : 0);
      if (!q) return;
      var x = q[0], y = q[1] - (r3 ? 13 : 11);
      if (y < -10 || y > cssH + 10) return;
      var w = ctx.measureText(B.name).width + 12;
      x = Math.max(w / 2 + 4, Math.min(cssW - w / 2 - 18, x));
      ctx.globalAlpha = 0.92; ctx.fillStyle = theme.dark ? "rgba(28,28,33,.9)" : "rgba(255,255,255,.92)";
      roundRect(x - w / 2, y - 9, w, 18, 9); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = B.col; ctx.fillText(B.name, x, y + 0.5);
    });
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function minimap() {
    var x = cssW - 9, top = 52, bot = cssH - 16, H = bot - top, lo = 100, hi = FIN + 40;
    var Y = function (y) { return top + Math.max(0, Math.min(1, (y - lo) / (hi - lo))) * H; };
    ctx.globalAlpha = 0.9; ctx.fillStyle = theme.fill; roundRect(x - 3, top - 4, 6, H + 8, 3); ctx.fill();
    ctx.fillStyle = theme.fill2; roundRect(x - 3, Y(camY), 6, Math.max(8, Y(camY + viewH) - Y(camY)), 3); ctx.fill();
    ctx.globalAlpha = 1;
    race.balls.forEach(function (B) {
      var y = B.done ? hi : B.ry;
      ctx.beginPath(); ctx.arc(x, Y(y), 3, 0, 6.2832); ctx.fillStyle = B.col; ctx.fill();
    });
  }

  // ---------------------------------------------------------------- 움직임 루프
  // 물리는 1/120초씩 가고, 화면은 그 사이를 이어 그려 끊김 없이 보이게 함
  function snap() {
    race.balls.forEach(function (B) { B.px = B.body.position.x; B.py = B.body.position.y; });
    race.movers.forEach(function (m) { m.pa = m.body.angle; m.ppx = m.body.position.x; });
  }
  function lerpState(a) {
    race.balls.forEach(function (B) {
      var p = B.body.position;
      if (B.done || B.px == null || Math.abs(p.y - B.py) > 60) { B.rx = p.x; B.ry = p.y; }
      else { B.rx = B.px + (p.x - B.px) * a; B.ry = B.py + (p.y - B.py) * a; }
    });
    race.movers.forEach(function (m) {
      m.rang = m.pa == null ? m.body.angle : m.pa + (m.body.angle - m.pa) * a;
      m.rpx = m.ppx == null ? m.body.position.x : m.ppx + (m.body.position.x - m.ppx) * a;
    });
  }
  function step(dt) {
    acc += dt * slow;
    var k = 0;
    while (acc >= STEP && k < 6) { snap(); race.step(); acc -= STEP; k++; }
    if (k === 6) acc = 0; // 너무 밀리면 버림 (느린 기기에서 멈추지 않게)
    lerpState(acc / STEP);
  }
  function frame(ts) {
    var dt = last ? Math.min(50, ts - last) : 16; last = ts;
    if (race) {
      if (phase !== "count" || race.time() < 4000) step(dt);
      handleHits();
      if (phase === "run") { decide(); updateRank(ts); }
      camera(dt);
      sparks.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94; p.life -= dt / 600; });
      sparks = sparks.filter(function (p) { return p.life > 0; });
      confetti.forEach(function (c) { c.x += c.vx; c.y += c.vy; c.vy += 0.22; c.vx *= 0.99; c.r += c.vr; c.life -= dt / 2600; });
      confetti = confetti.filter(function (c) { return c.life > 0 && c.y < cssH + 20; });
      if (r3) draw3d(ts); else draw(ts);
    }
    if (ts < quietUntil || busy() || confetti.length) { requestAnimationFrame(frame); }
    else { running = false; last = 0; }
  }
  function wake(ms) {
    quietUntil = Math.max(quietUntil, performance.now() + ms);
    if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
  }

  // ---------------------------------------------------------------- 3D 화면
  function r3build() { if (r3 && race) r3.build(race, theme, { col: function (B) { return B.col; }, name: function (B) { return B.name; } }); }
  function draw3d() {
    if (!race) return;
    var sx = shake ? (rand() - 0.5) * shake : 0, sy = shake ? (rand() - 0.5) * shake : 0;
    r3.render({ cx: camX + sx, cy: camY + viewH / 2 + sy, lx: lookX + sx, zoom: zoom });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    // 구역 이름
    ctx.font = "700 11px Pretendard Variable,Pretendard,-apple-system,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = theme.mute; ctx.globalAlpha = 0.75;
    CAPS.forEach(function (c) { var q = scr(c[0], c[1], 0); if (q && q[1] > -20 && q[1] < cssH + 20) ctx.fillText(c[2], q[0], q[1]); });
    ctx.globalAlpha = 1;
    // 불꽃
    sparks.forEach(function (p) {
      var q = scr(p.x, p.y, r3.D); if (!q) return;
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(q[0], q[1], 2.6, 0, 6.2832); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // 도착한 공 등수
    var R = race.R, per = Math.floor((WW - 30) / (R * 2 + 4));
    ctx.font = "800 10px Pretendard Variable,Pretendard,-apple-system,sans-serif"; ctx.fillStyle = theme.text;
    race.balls.forEach(function (B) {
      if (!B.done) return;
      var x = 18 + R + ((B.place - 1) % per) * (R * 2 + 4), y = FIN + 52 + Math.floor((B.place - 1) / per) * (R * 2 + 4);
      var q = scr(x, y - R - 5, r3.D / 2 + R); if (q && q[1] > 0 && q[1] < cssH) ctx.fillText(String(B.place), q[0], q[1]);
    });
    labels();
    minimap();
    confetti.forEach(function (c) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 1.5));
      ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
    });
  }
  var DBG = /[?&]gldebug/.test(location.search);
  function dbg(m) { if (DBG) hintEl.textContent = "GL: " + m; }
  function load3d() {
    dbg("loading " + !!SRC);
    if (!SRC || !window.requestAnimationFrame) return;
    var s = document.createElement("script");
    s.src = SRC.replace(/race\.js(\?[^#]*)?$/, "race3d.js$1");
    s.async = true;
    s.onload = function () {
      try {
        glc = document.createElement("canvas"); glc.className = "rgl"; glc.setAttribute("aria-hidden", "true");
        stage.insertBefore(glc, cv);
        var r = window.GollaRace3D && window.GollaRace3D.create(glc);
        if (!r) { var tc = document.createElement("canvas"); dbg("no webgl w1=" + !!tc.getContext("webgl") + " w2=" + !!document.createElement("canvas").getContext("webgl2")); glc.remove(); glc = null; return; }
        glc.addEventListener("webglcontextlost", function (e) { e.preventDefault(); r3 = null; if (glc) glc.remove(); glc = null; stage.classList.remove("is3d"); fit(); wake(300); });
        r3 = r; stage.classList.add("is3d");
        r3build(); fit(); wake(1500); dbg("ok");
      } catch (e) { dbg("err " + (e && e.message)); r3 = null; if (glc) glc.remove(); glc = null; stage.classList.remove("is3d"); }
    };
    s.onerror = function () { dbg("script load failed " + s.src); };
    document.head.appendChild(s);
  }

  // ---------------------------------------------------------------- 입력
  var tmr = 0;
  ta.addEventListener("input", function () {
    assign(); renderChips(); save();
    clearTimeout(tmr);
    tmr = setTimeout(function () { if (!busy()) { resEl.innerHTML = ""; actEl.hidden = true; hintEl.hidden = false; preview(); } }, 350);
  });
  el.querySelectorAll("[data-fill]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (busy()) return;
      var v = b.getAttribute("data-fill");
      ta.value = v === "num" ? Array.from({ length: 10 }, function (_, i) { return (i + 1) + "번"; }).join("\n") : SAMPLE.slice(0, +v).join("\n");
      ta.dispatchEvent(new Event("input"));
    });
  });
  $(".rshuffle").addEventListener("click", function () { if (busy()) return; ta.value = G.shuffle(readNames()).join("\n"); ta.dispatchEvent(new Event("input")); });
  $(".rclear").addEventListener("click", function () { if (busy()) return; ta.value = ""; ta.dispatchEvent(new Event("input")); ta.focus(); });

  readTheme();
  if (window.matchMedia) { var mq = matchMedia("(prefers-color-scheme: dark)"); if (mq.addEventListener) mq.addEventListener("change", function () { readTheme(); r3build(); wake(100); }); }
  assign(); renderChips(); build();
  fit();
  if (window.ResizeObserver) new ResizeObserver(function () { fit(); }).observe(stage);
  else window.addEventListener("resize", fit);
  wake(2600);
  dbg("state " + document.readyState);
  if (document.readyState === "complete") setTimeout(load3d, 50); else window.addEventListener("load", function () { setTimeout(load3d, 50); });
})();
