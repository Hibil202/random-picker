// 골라줘 화면 동작: 룰렛, 사다리타기, 제비뽑기, 팀 나누기, 숫자 뽑기
(function () {
  var G = window.Golla;
  var COLORS = ["#3182f6", "#f04452", "#15c47e", "#fe9800", "#a234c7", "#18a5a5", "#ff6b9a", "#6b7684", "#2fb4e0", "#e8b10b", "#5b5bd6", "#8a5a44"];
  var WHEEL = ["#8fbcff", "#ffd36e", "#ff9ea6", "#7fdcb0", "#c6a8ff", "#ffb877", "#7ad3d6", "#ffb3d6", "#b8e48f", "#a9b8ff", "#ffe38a", "#9fdcf5"];
  var $ = function (root, s) { return root.querySelector(s); };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function store(key, v) { try { if (v === undefined) return localStorage.getItem(key); localStorage.setItem(key, v); } catch (e) { return null; } }
  function used() { try { if (window.PwaHint) window.PwaHint.used(); } catch (e) {} }
  function buzz() { if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {} }
  function copy(text, msgEl) {
    var done = function () { if (msgEl) msgEl.textContent = "복사했어요. 카톡에 붙여 넣으세요."; };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { if (msgEl) msgEl.textContent = "복사가 안 되면 길게 눌러 직접 복사하세요."; });
    else if (msgEl) msgEl.textContent = "복사가 안 되면 길게 눌러 직접 복사하세요.";
  }
  function pop(el) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }

  // ------------------------------------------------------------ 룰렛
  function initWheel(el) {
    var cv = $(el, "canvas"), ctx = cv.getContext("2d"), ta = $(el, "textarea.items");
    var out = $(el, ".wres"), hist = $(el, ".hist"), rm = $(el, ".rm");
    var KEY = "golla-wheel-" + (el.getAttribute("data-key") || "main");
    var rot = 0, spinning = false, pendingRemove = null, items = [], dpr = 1, W = 300, recent = [];

    var fromHash = (location.hash.match(/^#i=(.*)$/) || [])[1];
    if (fromHash) { try { ta.value = decodeURIComponent(fromHash); } catch (e) {} }
    else if (store(KEY)) ta.value = store(KEY);

    function readItems() {
      items = G.parseItems(ta.value);
      return items.length ? items : ["항목을", "넣어 주세요"];
    }
    // 멈출 때 글자 방향을 바로 세우면서 툭 바뀌지 않도록 덧그린 판을 살짝 겹쳐 보여 줌
    var ov = document.createElement("canvas"), octx = ov.getContext("2d");
    ov.className = "ov"; ov.setAttribute("aria-hidden", "true");
    cv.parentNode.insertBefore(ov, cv.nextSibling);
    var lastW = 0;
    function fit() {
      var w = Math.min(cv.parentNode.clientWidth || 300, 400);
      if (spinning || w === lastW) return;
      lastW = w;
      dpr = window.devicePixelRatio || 1;
      W = w;
      cv.style.width = w + "px"; cv.style.height = w + "px";
      cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
      ov.style.width = w + "px"; ov.style.height = w + "px";
      ov.width = cv.width; ov.height = cv.height;
      draw();
    }
    function draw(c) {
      c = c || ctx;
      var list = readItems(), n = list.length, seg = Math.PI * 2 / n, r = W / 2 - 3, cx = W / 2;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, W);
      var fs = Math.max(11, Math.min(20, Math.round(W / 16 - n * 0.25)));
      for (var i = 0; i < n; i++) {
        var a0 = -Math.PI / 2 + rot + i * seg;
        c.beginPath(); c.moveTo(cx, cx); c.arc(cx, cx, r, a0, a0 + seg); c.closePath();
        c.fillStyle = WHEEL[(n % WHEEL.length === 1 && i === n - 1) ? 4 : i % WHEEL.length];
        c.fill();
        c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke();
        c.save();
        var mid = a0 + seg / 2, flip = Math.cos(mid) < -0.0001;
        c.translate(cx, cx); c.rotate(flip ? mid + Math.PI : mid);
        c.fillStyle = "#191f28"; c.font = "700 " + fs + "px 'Pretendard Variable',Pretendard,-apple-system,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
        c.textAlign = flip ? "left" : "right"; c.textBaseline = "middle";
        var label = list[i], maxW = r * 0.6;
        while (label.length > 1 && c.measureText(label).width > maxW) label = label.slice(0, -1);
        if (label !== list[i]) label = label.slice(0, -1) + "…";
        c.fillText(label, flip ? -(r - 28) : r - 28, 0);
        c.restore();
      }
      c.beginPath(); c.arc(cx, cx, r, 0, Math.PI * 2); c.lineWidth = 6; c.strokeStyle = "#fff"; c.stroke();
    }
    function saveAndHash() {
      store(KEY, ta.value);
      var v = G.parseItems(ta.value).join("\n");
      if (window.history.replaceState) window.history.replaceState(null, "", v ? "#i=" + encodeURIComponent(v) : location.pathname);
    }
    function spin() {
      if (spinning) return;
      if (pendingRemove !== null) {
        var cur = G.parseItems(ta.value), k = cur.indexOf(pendingRemove);
        if (k >= 0) { cur.splice(k, 1); ta.value = cur.join("\n"); saveAndHash(); }
        pendingRemove = null;
      }
      var list = G.parseItems(ta.value);
      if (list.length < 2) { out.innerHTML = '<p class="warn">항목을 2개 이상 넣어 주세요.</p>'; return; }
      draw();
      var n = list.length, idx = G.rnd(n);
      var from = rot, to = G.targetRotation(rot, idx, n, 5 + G.rnd(3), G.rnd(1000) / 1000);
      var dur = 4400 + G.rnd(700), ended = false;
      spinning = true; el.classList.add("spinning");
      out.innerHTML = '<p class="wait">두구두구…</p>';
      // 판은 한 번만 그리고, 회전은 GPU(transform)로 돌려 휴대폰에서도 끊기지 않게
      cv.style.transition = "none";
      cv.style.transform = "rotate(0rad)";
      void cv.offsetWidth;
      cv.style.transition = "transform " + dur + "ms cubic-bezier(.12,.72,.12,1)";
      cv.style.transform = "rotate(" + (to - from) + "rad)";
      function finish() {
        if (ended) return; ended = true;
        rot = to % (Math.PI * 2);
        ov.style.left = cv.offsetLeft + "px"; ov.style.top = cv.offsetTop + "px";
        draw(octx);
        ov.classList.add("show");
        setTimeout(function () {
          cv.style.transition = "none";
          draw();
          cv.style.transform = "translateZ(0)";
          ov.classList.remove("show");
        }, 300);
        spinning = false; el.classList.remove("spinning");
        var win = list[G.wheelIndex(rot, n)];
        out.innerHTML = '<div class="win"><small>결과</small><b>' + esc(win) + "</b></div>";
        pop(out.firstChild); buzz();
        recent.unshift(win); recent = recent.slice(0, 8);
        hist.innerHTML = recent.length > 1 ? "최근 결과 · " + recent.map(esc).join(" · ") : "";
        if (rm && rm.checked) pendingRemove = win;
        used();
      }
      cv.addEventListener("transitionend", finish, { once: true });
      setTimeout(finish, dur + 120);
    }
    el.querySelectorAll("[data-spin]").forEach(function (b) { b.addEventListener("click", spin); });
    var deb;
    ta.addEventListener("input", function () { pendingRemove = null; draw(); clearTimeout(deb); deb = setTimeout(saveAndHash, 400); });
    el.querySelectorAll("[data-set]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (spinning) return;
        ta.value = b.getAttribute("data-set").split("|").join("\n");
        pendingRemove = null; draw(); saveAndHash(); out.innerHTML = "";
        el.querySelectorAll("[data-set]").forEach(function (x) { x.classList.toggle("on", x === b); });
      });
    });
    var sh = $(el, "[data-shuffle]");
    if (sh) sh.addEventListener("click", function () { if (spinning) return; ta.value = G.shuffle(G.parseItems(ta.value)).join("\n"); draw(); saveAndHash(); });
    var cl = $(el, "[data-clear]");
    if (cl) cl.addEventListener("click", function () { if (spinning) return; ta.value = ""; draw(); saveAndHash(); ta.focus(); });
    window.addEventListener("resize", fit);
    fit();
  }

  // ------------------------------------------------------------ 사다리타기
  function initLadder(el) {
    var sel = $(el, ".ln"), names = $(el, ".lnames"), results = $(el, ".lresults");
    var setup = $(el, ".lad-set"), board = $(el, ".lad-board"), svg = $(el, "svg"), top = $(el, ".ltop"), bot = $(el, ".lbot");
    var out = $(el, ".lout"), hide = $(el, ".lhide");
    var rungs = null, n = 0, ppl = [], res = [], done = {};
    var SVGNS = "http://www.w3.org/2000/svg";

    function fields(box, cls, count, placeholder, keep) {
      var old = [].map.call(box.querySelectorAll("input"), function (i) { return i.value; });
      box.innerHTML = "";
      for (var i = 0; i < count; i++) {
        var inp = document.createElement("input");
        inp.type = "text"; inp.className = cls; inp.maxLength = 12;
        inp.setAttribute("aria-label", placeholder + " " + (i + 1));
        inp.value = keep && old[i] !== undefined ? old[i] : (placeholder === "이름" ? String.fromCharCode(65 + i) : (i === 0 ? "당첨" : "꽝"));
        box.appendChild(inp);
      }
      box.style.setProperty("--n", count);
    }
    function build(keep) { var c = +sel.value; fields(names, "nm", c, "이름", keep); fields(results, "rs", c, "결과", keep); }
    sel.addEventListener("change", function () { build(true); });
    el.querySelectorAll("[data-fill]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ins = results.querySelectorAll("input"), m = b.getAttribute("data-fill");
        [].forEach.call(ins, function (inp, i) {
          if (m === "one") inp.value = i === 0 ? "당첨" : "꽝";
          if (m === "coffee") inp.value = i === 0 ? "커피 쏘기" : "통과";
          if (m === "order") inp.value = (i + 1) + "번";
          if (m === "two") inp.value = i < 2 ? "당첨" : "꽝";
        });
      });
    });

    function geo() {
      var w = board.clientWidth || 320, rows = rungs.length, rowH = 30;
      return { w: w, h: rows * rowH + 20, x: function (c) { return (c + 0.5) * w / n; }, y: function (r) { return r < 0 ? 0 : r >= rows ? rows * rowH + 20 : 10 + (r + 0.5) * rowH; } };
    }
    function line(x1, y1, x2, y2, cls) {
      var l = document.createElementNS(SVGNS, "line");
      l.setAttribute("x1", x1); l.setAttribute("y1", y1); l.setAttribute("x2", x2); l.setAttribute("y2", y2);
      l.setAttribute("class", cls); svg.appendChild(l); return l;
    }
    function render() {
      var g = geo();
      svg.setAttribute("viewBox", "0 0 " + g.w + " " + g.h);
      svg.setAttribute("width", g.w); svg.setAttribute("height", g.h);
      svg.innerHTML = "";
      for (var c = 0; c < n; c++) line(g.x(c), 0, g.x(c), g.h, "v");
      rungs.forEach(function (row, r) { row.forEach(function (on, c) { if (on) line(g.x(c), g.y(r), g.x(c + 1), g.y(r), "h"); }); });
      Object.keys(done).forEach(function (i) { path(+i, false); });
    }
    function path(i, animate) {
      var g = geo(), pts = G.tracePath(rungs, i).points, d = "", len = 0;
      pts.forEach(function (p, k) {
        var x = g.x(p[0]), y = g.y(p[1]);
        d += (k ? " L" : "M") + x + " " + y;
        if (k) { var q = pts[k - 1]; len += Math.abs(x - g.x(q[0])) + Math.abs(y - g.y(q[1])); }
      });
      var pe = document.createElementNS(SVGNS, "path");
      pe.setAttribute("d", d); pe.setAttribute("class", "p");
      pe.style.stroke = COLORS[i % COLORS.length];
      svg.appendChild(pe);
      var t = Math.min(2.4, 1 + len / 1000);
      if (animate) {
        pe.style.strokeDasharray = len; pe.style.strokeDashoffset = len;
        void pe.getBoundingClientRect();
        pe.style.transition = "stroke-dashoffset " + t + "s cubic-bezier(.45,.05,.35,1)";
        pe.style.strokeDashoffset = 0;
      }
      return t;
    }
    function reveal(i, animate) {
      var end = G.tracePath(rungs, i).end;
      var already = done[i];
      done[i] = true;
      var t = already ? 0 : path(i, animate);
      var show = function () {
        var cell = bot.children[end];
        cell.textContent = res[end]; cell.classList.add("open"); cell.style.borderColor = COLORS[i % COLORS.length];
        top.children[i].classList.add("used");
        if (!already) {
          var li = document.createElement("li");
          li.innerHTML = '<b style="color:' + COLORS[i % COLORS.length] + '">' + esc(ppl[i]) + "</b> → " + esc(res[end]);
          out.querySelector("ul").appendChild(li);
          pop(li);
        }
      };
      if (animate && !already) setTimeout(function () { show(); buzz(); }, t * 1000 - 80); else show();
    }
    function cell(text, cls, i) {
      var b = document.createElement(cls === "tp" ? "button" : "div");
      if (cls === "tp") { b.type = "button"; b.addEventListener("click", function () { reveal(i, true); }); }
      b.className = cls; b.textContent = text; return b;
    }
    function make() {
      n = +sel.value;
      ppl = [].map.call(names.querySelectorAll("input"), function (x, i) { return x.value.trim() || String.fromCharCode(65 + i); });
      res = [].map.call(results.querySelectorAll("input"), function (x, i) { return x.value.trim() || String(i + 1); });
      used();
      rungs = G.makeLadder(n); done = {};
      top.innerHTML = ""; bot.innerHTML = "";
      top.style.setProperty("--n", n); bot.style.setProperty("--n", n);
      ppl.forEach(function (p, i) { top.appendChild(cell(p, "tp", i)); });
      res.forEach(function (r) { bot.appendChild(cell(hide.checked ? "?" : r, "bt" + (hide.checked ? "" : " open"))); });
      out.innerHTML = "<ul></ul>";
      setup.hidden = true; board.hidden = false;
      render(); bw = board.clientWidth;
      board.scrollIntoView && board.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    $(el, ".lgo").addEventListener("click", make);
    $(el, ".lall").addEventListener("click", function () { for (var i = 0; i < n; i++) reveal(i, false); });
    $(el, ".lagain").addEventListener("click", make);
    $(el, ".ledit").addEventListener("click", function () { setup.hidden = false; board.hidden = true; });
    $(el, ".lcopy").addEventListener("click", function () {
      var lines = [];
      for (var i = 0; i < n; i++) lines.push(ppl[i] + " → " + res[G.tracePath(rungs, i).end]);
      copy("사다리타기 결과\n" + lines.join("\n"), $(el, ".lmsg"));
    });
    var bw = 0;
    window.addEventListener("resize", function () { if (rungs && !board.hidden && board.clientWidth !== bw) { bw = board.clientWidth; render(); } });
    build(false);
  }

  // ------------------------------------------------------------ 제비뽑기
  function initDraw(el) {
    var ta = $(el, "textarea"), k = $(el, ".dk"), keep = $(el, ".dkeep"), out = $(el, ".dout"), left = $(el, ".dleft"), btn = $(el, ".dgo");
    var KEY = "golla-draw", busy = false, last = "";
    if (store(KEY)) ta.value = store(KEY);
    ta.addEventListener("input", function () { store(KEY, ta.value); });
    btn.addEventListener("click", function () {
      if (busy) return;
      var pool = G.parseItems(ta.value), cnt = Math.max(1, parseInt(k.value, 10) || 1);
      if (pool.length < 1) { out.innerHTML = '<p class="warn">이름을 넣어 주세요.</p>'; return; }
      used();
      if (cnt > pool.length) cnt = pool.length;
      busy = true; btn.disabled = true;
      var step = 0, delays = [];
      for (var d = 45, sum = 0; sum < 1500; d *= 1.13) { delays.push(d); sum += d; }
      (function tick() {
        if (step < delays.length) {
          out.innerHTML = '<div class="roll"><span>' + esc(pool[G.rnd(pool.length)]) + "</span></div>";
          setTimeout(tick, delays[step++]);
          return;
        }
        var win = G.pick(pool, cnt);
        out.innerHTML = '<div class="win"><small>' + (cnt > 1 ? "뽑힌 " + cnt + "명" : "당첨") + "</small>" +
          win.map(function (w) { return "<b>" + esc(w) + "</b>"; }).join("") + "</div>";
        pop(out.firstChild); buzz();
        last = win.join(", ");
        if (keep.checked) {
          var rest = pool.filter(function (p) { return win.indexOf(p) < 0; });
          ta.value = rest.join("\n"); store(KEY, ta.value);
          left.textContent = "남은 사람 " + rest.length + "명";
        } else left.textContent = "";
        busy = false; btn.disabled = false;
      })();
    });
    var cp = $(el, ".dcopy");
    if (cp) cp.addEventListener("click", function () { if (last) copy("제비뽑기 결과: " + last, $(el, ".dmsg")); });
  }

  // ------------------------------------------------------------ 팀 나누기
  function initTeam(el) {
    var ta = $(el, "textarea"), num = $(el, ".tk"), out = $(el, ".tout"), KEY = "golla-team", lastText = "";
    if (store(KEY)) ta.value = store(KEY);
    ta.addEventListener("input", function () { store(KEY, ta.value); });
    function mode() { return (el.querySelector("input[name=tmode]:checked") || {}).value || "teams"; }
    function go() {
      var names = G.parseItems(ta.value), k = Math.max(1, parseInt(num.value, 10) || 2);
      if (names.length < 2) { out.innerHTML = '<p class="warn">이름을 2명 이상 넣어 주세요.</p>'; return; }
      used();
      var teams = G.splitTeams(names, k, mode()), lines = [];
      out.innerHTML = '<div class="teams">' + teams.map(function (t, i) {
        lines.push((i + 1) + "팀: " + t.join(", "));
        return '<div class="team" style="--c:' + COLORS[i % COLORS.length] + '"><h3>' + (i + 1) + "팀 <small>" + t.length + "명</small></h3><ul>" +
          t.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>";
      }).join("") + "</div>";
      lastText = "팀 나누기 결과\n" + lines.join("\n");
      pop(out.firstChild); buzz();
    }
    $(el, ".tgo").addEventListener("click", go);
    var cp = $(el, ".tcopy");
    if (cp) cp.addEventListener("click", function () { if (lastText) copy(lastText, $(el, ".tmsg")); });
    el.querySelectorAll("input[name=tmode]").forEach(function (r) {
      r.addEventListener("change", function () { $(el, ".tklabel").textContent = mode() === "size" ? "한 팀 인원" : "팀 수"; });
    });
  }

  // ------------------------------------------------------------ 숫자 뽑기
  function ballColor(v) { return v <= 10 ? "y" : v <= 20 ? "b" : v <= 30 ? "r" : v <= 40 ? "g" : "e"; }
  function initNumber(el) {
    var out = $(el, ".nout"), lastText = "";
    function balls(arr, lotto) {
      return arr.map(function (v) { return '<span class="ball ' + (lotto ? ballColor(v) : "n") + '">' + v + "</span>"; }).join("");
    }
    $(el, ".ngo").addEventListener("click", function () {
      var min = parseInt($(el, ".nmin").value, 10), max = parseInt($(el, ".nmax").value, 10), cnt = parseInt($(el, ".ncnt").value, 10);
      if (isNaN(min) || isNaN(max) || isNaN(cnt) || cnt < 1) { out.innerHTML = '<p class="warn">숫자를 확인해 주세요.</p>'; return; }
      if (min > max) { var t = min; min = max; max = t; }
      used();
      cnt = Math.min(cnt, 1000);
      var uniq = $(el, ".nuniq").checked, r = G.pickNumbers(min, max, cnt, uniq);
      if ($(el, ".nsort").checked) r.sort(function (a, b) { return a - b; });
      var note = uniq && cnt > max - min + 1 ? '<p class="small">범위 안 숫자가 ' + (max - min + 1) + "개뿐이라 그만큼만 뽑았어요.</p>" : "";
      out.innerHTML = '<div class="balls">' + balls(r, false) + "</div>" + note;
      lastText = r.join(", ");
      pop(out.firstChild); buzz();
    });
    var lb = $(el, ".nlotto");
    if (lb) lb.addEventListener("click", function () {
      var sets = parseInt($(el, ".nsets") ? $(el, ".nsets").value : 1, 10) || 1, html = "", lines = [];
      for (var s = 0; s < sets; s++) {
        var L = G.lotto();
        html += '<div class="balls lotto"><em>' + String.fromCharCode(65 + s) + "</em>" + balls(L.main, true) + '<i>+</i><span class="ball ' + ballColor(L.bonus) + ' bonus">' + L.bonus + "</span></div>";
        lines.push(String.fromCharCode(65 + s) + ": " + L.main.join(" ") + " + " + L.bonus);
      }
      out.innerHTML = html + '<p class="small">보너스 번호는 참고용이에요. 로또 용지에는 6개만 표시해요.</p>';
      lastText = lines.join("\n");
      pop(out.firstChild); buzz();
    });
    var cp = $(el, ".ncopy");
    if (cp) cp.addEventListener("click", function () { if (lastText) copy(lastText, $(el, ".nmsg")); });
  }

  var INIT = { wheel: initWheel, ladder: initLadder, draw: initDraw, team: initTeam, number: initNumber };
  document.querySelectorAll("[data-tool]").forEach(function (el) {
    var f = INIT[el.getAttribute("data-tool")];
    if (f) f(el);
  });
})();
