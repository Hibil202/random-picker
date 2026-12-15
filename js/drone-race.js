// 골라줘 3D 드론 마블 레이스: 스플라인 트랙 위를 구슬들이 구르고 드론 카메라가 뒤따라감
(function () {
  var el = document.querySelector('[data-tool="drone-race"]');
  if (!el || !window.Golla) return;
  var G = window.Golla;
  var $ = function (s) { return el.querySelector(s); };
  var PAL = ["#3182f6", "#f04452", "#15c47e", "#fe9800", "#a234c7", "#18a5a5", "#ff6b9a", "#8a5a44", "#2fb4e0", "#e8b10b",
    "#5b5bd6", "#6b7684", "#0ca678", "#ff7a45", "#c2255c", "#2b8a3e", "#7048e8", "#1c7ed6", "#f59f00", "#e64980",
    "#20c997", "#4263eb", "#a9711d", "#9c36b5", "#fd7e14", "#495057", "#74b816", "#d6336c", "#15aabf", "#862e9c"];
  var SAMPLE = ["민준", "서연", "도윤", "하은", "지호", "수아", "예준", "지유", "시우", "서윤", "주원", "하린", "지훈", "채원", "건우",
    "지아", "우진", "윤서", "선우", "다은", "연우", "수빈", "유준", "예린", "정우", "소율", "승현", "가은", "준서", "나윤"];
  var MAX = 30, KEY = "golla-drone-race";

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
  var fromHash = (location.hash.match(/^#d=(.*)$/) || [])[1];
  if (fromHash) { try { ta.value = decodeURIComponent(fromHash); } catch (e) {} }
  else if (saved && saved.t) ta.value = saved.t;
  if (saved && saved.c) colors = saved.c;

  function readNames() {
    var list = G.parseItems(ta.value).slice(0, MAX), seen = {};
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
    if (window.history.replaceState) window.history.replaceState(null, "", v ? "#d=" + encodeURIComponent(v) : location.pathname);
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
    b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump");
    save();
    if (sim && phase === "idle") rebuildMeshes();
  });

  // ---------------------------------------------------------------- 화면 크기
  var cssW = 360, cssH = 480, dpr = 1;
  function fit() {
    var w = stage.clientWidth || 360, h = stage.clientHeight || 480;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cssW = w; cssH = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    if (renderer) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    }
  }

  // ---------------------------------------------------------------- 3D 트랙 & 물리
  var THREE = null, renderer = null, scene = null, camera = null, glc = null;
  var trackCurve = null, trackLen = 360, frames = [];
  var HW = 5.6; // 트랙 반폭
  var SAMPLES = 900;
  var START_S = 0.014, FIN_S = 0.978;
  var sim = null, phase = "idle", mode = "first", decided = null, finCount = 0;
  var gateMesh = null, obsMeshes = [], ballMeshes = [];
  var confetti = [], toastTimer = 0, lastToast = 0, rankStr = "", rankAt = 0;
  var camPos = null, camLook = null, camFov = 58;
  var running = false, quietUntil = 0, lastTs = 0, acc = 0;
  var STEP = 1 / 120;

  function busy() { return phase === "count" || phase === "run"; }

  function buildSpline(T) {
    // 3D로 굽이치며 내려가는 약 2배 길이의 다이내믹 코스
    var pts = [
      new T.Vector3(0, 0, 0),
      new T.Vector3(0, -3, -24),
      new T.Vector3(18, -9, -50),
      new T.Vector3(36, -18, -78),
      new T.Vector3(16, -24, -108),
      new T.Vector3(-20, -31, -136),
      new T.Vector3(-40, -42, -166),
      new T.Vector3(-16, -49, -196),
      new T.Vector3(24, -56, -224),
      new T.Vector3(42, -68, -254),
      new T.Vector3(12, -76, -284),
      new T.Vector3(-24, -84, -312),
      new T.Vector3(-44, -95, -342),
      new T.Vector3(-14, -104, -374),
      new T.Vector3(26, -112, -404),
      new T.Vector3(44, -124, -436),
      new T.Vector3(16, -132, -468),
      new T.Vector3(-26, -140, -498),
      new T.Vector3(-42, -152, -530),
      new T.Vector3(-10, -160, -562),
      new T.Vector3(28, -168, -592),
      new T.Vector3(40, -180, -624),
      new T.Vector3(8, -188, -656),
      new T.Vector3(-28, -196, -686),
      new T.Vector3(-18, -208, -718),
      new T.Vector3(20, -216, -750),
      new T.Vector3(28, -226, -782),
      new T.Vector3(0, -236, -816),
      new T.Vector3(0, -241, -846)
    ];
    trackCurve = new T.CatmullRomCurve3(pts, false, "catmullrom", 0.5);
    trackLen = trackCurve.getLength();
    frames = [];
    var up = new T.Vector3(0, 1, 0);
    for (var i = 0; i <= SAMPLES; i++) {
      var s = i / SAMPLES;
      var p = trackCurve.getPointAt(s);
      var t = trackCurve.getTangentAt(s).normalize();
      var r = new T.Vector3().crossVectors(t, up).normalize();
      var u = new T.Vector3().crossVectors(r, t).normalize();
      // 곡률(좌우 휘어짐) 계산
      var sPrev = Math.max(0, s - 0.01), sNext = Math.min(1, s + 0.01);
      var t1 = trackCurve.getTangentAt(sPrev), t2 = trackCurve.getTangentAt(sNext);
      var curv = t2.clone().sub(t1).dot(r) / ((sNext - sPrev) * trackLen);
      frames.push({ s: s, p: p, t: t, r: r, u: u, curv: curv });
    }
  }

  function sampleFrame(s) {
    s = Math.max(0, Math.min(1, s));
    var f = s * SAMPLES, i = Math.min(SAMPLES - 1, Math.floor(f)), a = f - i;
    var A = frames[i], B = frames[i + 1];
    return {
      p: A.p.clone().lerp(B.p, a),
      t: A.t.clone().lerp(B.t, a).normalize(),
      r: A.r.clone().lerp(B.r, a).normalize(),
      u: A.u.clone().lerp(B.u, a).normalize(),
      curv: A.curv + (B.curv - A.curv) * a
    };
  }

  function canvasTex(w, h, fn) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    fn(c.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  function buildTrackGeometry() {
    var T = THREE;
    var root = new T.Group();
    // 트랙 바닥 메쉬
    var pos = [], uvs = [], idx = [];
    var railLPos = [], railRPos = [], railIdx = [];
    var rh = 1.15;
    for (var i = 0; i <= SAMPLES; i++) {
      var f = frames[i];
      var pL = f.p.clone().addScaledVector(f.r, -HW);
      var pR = f.p.clone().addScaledVector(f.r, HW);
      pos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      uvs.push(0, f.s * 76, 1, f.s * 76);

      var pLT = pL.clone().addScaledVector(f.u, rh);
      var pRT = pR.clone().addScaledVector(f.u, rh);
      railLPos.push(pL.x, pL.y, pL.z, pLT.x, pLT.y, pLT.z);
      railRPos.push(pR.x, pR.y, pR.z, pRT.x, pRT.y, pRT.z);

      if (i < SAMPLES) {
        var b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        railIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    var trackGeo = new T.BufferGeometry();
    trackGeo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    trackGeo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    trackGeo.setIndex(idx);
    trackGeo.computeVertexNormals();

    var trackTex = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#f2f4f6"; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = "#e5e8eb"; g.fillRect(10, 0, 6, h); g.fillRect(w - 16, 0, 6, h);
      g.strokeStyle = "rgba(49,130,246,0.14)"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(w * 0.3, h * 0.72); g.lineTo(w * 0.5, h * 0.35); g.lineTo(w * 0.7, h * 0.72); g.stroke();
    });
    trackTex.wrapS = T.RepeatWrapping; trackTex.wrapT = T.RepeatWrapping;
    var trackMat = new T.MeshStandardMaterial({ map: trackTex, roughness: 0.45, metalness: 0.05, side: T.DoubleSide });
    var trackMesh = new T.Mesh(trackGeo, trackMat);
    trackMesh.receiveShadow = true;
    root.add(trackMesh);

    var railMat = new T.MeshPhysicalMaterial({ color: "#cbd3dc", roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85, side: T.DoubleSide });
    [railLPos, railRPos].forEach(function (rp) {
      var g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(rp, 3));
      g.setIndex(railIdx);
      g.computeVertexNormals();
      var m = new T.Mesh(g, railMat);
      root.add(m);
    });

    // 출발 게이트
    var sf = sampleFrame(START_S + 0.012);
    gateMesh = new T.Mesh(new T.BoxGeometry(HW * 2, 1.2, 0.45), new T.MeshStandardMaterial({ color: "#3182f6", transparent: true, opacity: 0.75 }));
    gateMesh.position.copy(sf.p).addScaledVector(sf.u, 0.8);
    gateMesh.lookAt(sf.p.clone().add(sf.t));
    root.add(gateMesh);

    // 결승선 체크 무늬 + 아치
    var ff = sampleFrame(FIN_S);
    var finTex = canvasTex(512, 64, function (g) {
      for (var i = 0; i < 16; i++) for (var j = 0; j < 2; j++) {
        g.fillStyle = (i + j) % 2 ? "#191f28" : "#ffffff";
        g.fillRect(i * 32, j * 32, 32, 32);
      }
    });
    var finPlane = new T.Mesh(new T.PlaneGeometry(HW * 2, 1.8), new T.MeshBasicMaterial({ map: finTex, side: T.DoubleSide }));
    finPlane.position.copy(ff.p).addScaledVector(ff.u, 0.06);
    var m4 = new T.Matrix4().makeBasis(ff.r, ff.t, ff.u);
    finPlane.quaternion.setFromRotationMatrix(m4);
    root.add(finPlane);

    // 중간 게이트 아치들 (시각적 속도감)
    [0.10, 0.22, 0.34, 0.46, 0.58, 0.70, 0.82, 0.92].forEach(function (gs, idx) {
      var gf = sampleFrame(gs);
      var archCol = ["#3182f6", "#7048e8", "#15c47e", "#fe9800", "#f04452", "#18a5a5", "#a234c7", "#3182f6"][idx];
      var arch = new T.Mesh(new T.TorusGeometry(HW + 0.3, 0.22, 8, 28, Math.PI), new T.MeshStandardMaterial({ color: archCol, roughness: 0.3 }));
      arch.position.copy(gf.p);
      var bm = new T.Matrix4().makeBasis(gf.r, gf.u, gf.t);
      arch.quaternion.setFromRotationMatrix(bm);
      root.add(arch);
    });

    scene.add(root);
  }

  function createSim() {
    var n = names.length;
    var R = n <= 8 ? 0.52 : n <= 16 ? 0.45 : 0.38;
    var order = G.shuffle(names.map(function (_, i) { return i; }));
    var balls = [];
    var colsN = Math.max(3, Math.floor((HW * 1.7) / (R * 2.4)));
    order.forEach(function (who, k) {
      var colIdx = k % colsN, rowIdx = Math.floor(k / colsN);
      var u = -HW * 0.7 + (colIdx + 0.5) * ((HW * 1.4) / colsN) + (rand() - 0.5) * 0.2;
      var s = START_S - rowIdx * 0.0055 - rand() * 0.001;
      balls.push({ who: who, name: names[who], col: cols[who], s: s, u: u, h: 0, vs: 0, vu: 0, vh: 0, R: R, done: false, place: 0, time: 0, spin: 0, spinAxis: 0 });
    });

    // 장애물 배치 (2배 길이 코스 전체에 걸쳐 고르게 배치)
    var obs = [
      { k: "bumper", s: 0.05, u: -1.8, r: 0.75 }, { k: "bumper", s: 0.06, u: 1.9, r: 0.75 },
      { k: "sweeper", s: 0.08, u: 0, len: 6.2, w: 2.3, ph: rand() * 6.28 },
      { k: "boost", s: 0.095, u: -1.6, len: 0.015, w: 2.5 },
      { k: "block", s: 0.115, u: 0, w: 2.6, amp: 3.2, spd: 2.1, ph: rand() * 6.28 },
      { k: "bumper", s: 0.14, u: 0, r: 0.85 }, { k: "bumper", s: 0.15, u: -2.6, r: 0.65 }, { k: "bumper", s: 0.15, u: 2.6, r: 0.65 },
      { k: "jump", s: 0.17, u: 0, w: 4.4 },
      { k: "boost", s: 0.19, u: 1.8, len: 0.015, w: 2.5 },
      { k: "sweeper", s: 0.21, u: -1.0, len: 5.5, w: -2.5, ph: rand() * 6.28 },
      { k: "block", s: 0.24, u: 0, w: 2.8, amp: 3.3, spd: 2.3, ph: rand() * 6.28 },
      { k: "bumper", s: 0.265, u: -2.0, r: 0.75 }, { k: "bumper", s: 0.275, u: 1.8, r: 0.75 },
      { k: "jump", s: 0.295, u: 0, w: 4.6 },
      { k: "boost", s: 0.315, u: -1.5, len: 0.016, w: 2.6 },
      { k: "sweeper", s: 0.335, u: 0.9, len: 5.6, w: 2.7, ph: rand() * 6.28 },
      { k: "block", s: 0.365, u: 0, w: 2.7, amp: 3.2, spd: 2.5, ph: rand() * 6.28 },
      { k: "bumper", s: 0.39, u: 0, r: 0.85 }, { k: "bumper", s: 0.40, u: -2.5, r: 0.7 }, { k: "bumper", s: 0.40, u: 2.5, r: 0.7 },
      { k: "jump", s: 0.425, u: 0, w: 4.4 },
      { k: "boost", s: 0.445, u: 1.6, len: 0.015, w: 2.6 },
      { k: "sweeper", s: 0.47, u: 0, len: 6.4, w: -2.8, ph: rand() * 6.28 },
      { k: "block", s: 0.50, u: 0, w: 2.8, amp: 3.2, spd: 2.6, ph: rand() * 6.28 },
      { k: "bumper", s: 0.525, u: -1.8, r: 0.75 }, { k: "bumper", s: 0.535, u: 1.9, r: 0.75 },
      { k: "boost", s: 0.56, u: 0, len: 0.016, w: 3.0 },
      { k: "sweeper", s: 0.59, u: -0.9, len: 5.8, w: 2.9, ph: rand() * 6.28 },
      { k: "jump", s: 0.615, u: 0, w: 4.5 },
      { k: "block", s: 0.645, u: 0, w: 2.7, amp: 3.3, spd: 2.7, ph: rand() * 6.28 },
      { k: "bumper", s: 0.67, u: 0, r: 0.85 }, { k: "bumper", s: 0.68, u: -2.6, r: 0.7 }, { k: "bumper", s: 0.68, u: 2.6, r: 0.7 },
      { k: "boost", s: 0.705, u: -1.6, len: 0.015, w: 2.6 },
      { k: "sweeper", s: 0.73, u: 0.8, len: 6.0, w: -3.0, ph: rand() * 6.28 },
      { k: "jump", s: 0.76, u: 0, w: 4.5 },
      { k: "block", s: 0.79, u: 0, w: 2.8, amp: 3.3, spd: 2.8, ph: rand() * 6.28 },
      { k: "bumper", s: 0.815, u: -1.9, r: 0.75 }, { k: "bumper", s: 0.825, u: 1.9, r: 0.75 },
      { k: "sweeper", s: 0.85, u: 0, len: 6.4, w: 3.1, ph: rand() * 6.28 },
      { k: "boost", s: 0.875, u: 1.5, len: 0.016, w: 2.8 },
      { k: "jump", s: 0.90, u: 0, w: 4.6 },
      { k: "block", s: 0.925, u: 0, w: 2.6, amp: 3.3, spd: 3.0, ph: rand() * 6.28 },
      { k: "sweeper", s: 0.945, u: 0, len: 6.2, w: -3.2, ph: rand() * 6.28 },
      { k: "boost", s: 0.96, u: 0, len: 0.015, w: 3.6 }
    ];

    return { balls: balls, obs: obs, finished: [], started: false, t: 0, hits: [] };
  }

  function rebuildMeshes() {
    if (!THREE || !scene || !sim) return;
    var T = THREE;
    obsMeshes.forEach(function (o) { scene.remove(o.mesh); });
    ballMeshes.forEach(function (o) { scene.remove(o.mesh); });
    obsMeshes = []; ballMeshes = [];

    // 장애물 3D 메쉬 생성
    sim.obs.forEach(function (o) {
      var f = sampleFrame(o.s);
      var bm = new T.Matrix4().makeBasis(f.r, f.u, f.t);
      var mesh;
      if (o.k === "bumper") {
        mesh = new T.Mesh(new T.CylinderGeometry(o.r, o.r, 1.5, 24),
          new T.MeshPhysicalMaterial({ color: "#ff5c8d", roughness: 0.25, clearcoat: 1 }));
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.75);
        mesh.quaternion.setFromRotationMatrix(bm);
        mesh.castShadow = true;
      } else if (o.k === "sweeper") {
        var g = new T.Group();
        var hub = new T.Mesh(new T.CylinderGeometry(0.45, 0.45, 1.8, 16), new T.MeshStandardMaterial({ color: "#4e5968", metalness: 0.7, roughness: 0.3 }));
        var bar = new T.Mesh(new T.BoxGeometry(o.len, 0.55, 0.55), new T.MeshPhysicalMaterial({ color: "#7048e8", roughness: 0.25, clearcoat: 0.8 }));
        bar.position.y = 0.45;
        g.add(hub, bar);
        g.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.45);
        g.quaternion.setFromRotationMatrix(bm);
        mesh = g;
      } else if (o.k === "block") {
        mesh = new T.Mesh(new T.BoxGeometry(o.w, 1.1, 1.2), new T.MeshPhysicalMaterial({ color: "#fe9800", roughness: 0.3, clearcoat: 0.7 }));
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.55);
        mesh.quaternion.setFromRotationMatrix(bm);
        mesh.castShadow = true;
      } else if (o.k === "boost") {
        var tex = canvasTex(128, 128, function (g, w, h) {
          g.fillStyle = "rgba(21,196,126,0.22)"; g.fillRect(0, 0, w, h);
          g.strokeStyle = "#15c47e"; g.lineWidth = 14; g.lineCap = "round";
          [34, 78].forEach(function (y) { g.beginPath(); g.moveTo(24, y + 26); g.lineTo(64, y); g.lineTo(104, y + 26); g.stroke(); });
        });
        mesh = new T.Mesh(new T.PlaneGeometry(o.w, o.len * trackLen), new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.DoubleSide }));
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.08);
        var pm = new T.Matrix4().makeBasis(f.r, f.t, f.u);
        mesh.quaternion.setFromRotationMatrix(pm);
      } else if (o.k === "jump") {
        mesh = new T.Mesh(new T.BoxGeometry(o.w, 0.45, 2.2), new T.MeshPhysicalMaterial({ color: "#ff9500", roughness: 0.35, clearcoat: 0.6 }));
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.25);
        mesh.quaternion.setFromRotationMatrix(bm);
        mesh.rotateX(-0.28);
      }
      scene.add(mesh);
      obsMeshes.push({ o: o, mesh: mesh, f: f, baseQ: mesh.quaternion.clone() });
    });

    // 구슬 메쉬 생성
    sim.balls.forEach(function (B) {
      var tex = canvasTex(256, 128, function (g) {
        g.fillStyle = B.col; g.fillRect(0, 0, 256, 128);
        g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(0, 4, 256, 7); g.fillRect(0, 117, 256, 7);
        [64, 192].forEach(function (cx) {
          g.beginPath(); g.arc(cx, 64, 28, 0, 6.2832); g.fillStyle = "#fff"; g.fill();
          g.fillStyle = B.col; g.font = "800 34px Pretendard Variable,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText(B.name.charAt(0), cx, 66);
        });
      });
      var mesh = new T.Mesh(new T.SphereGeometry(B.R, 28, 20),
        new T.MeshPhysicalMaterial({ map: tex, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 }));
      mesh.castShadow = true;
      scene.add(mesh);
      ballMeshes.push({ B: B, mesh: mesh });
    });
  }

  function stepSim(dt) {
    sim.t += dt;
    var t = sim.t;
    // 장애물 업데이트
    sim.obs.forEach(function (o) {
      if (o.k === "block") o.curU = Math.sin(t * o.spd + o.ph) * o.amp;
      else if (o.k === "sweeper") o.ang = t * o.w + o.ph;
    });

    if (!sim.started) return;

    var balls = sim.balls;
    for (var i = 0; i < balls.length; i++) {
      var B = balls[i];
      if (B.done) continue;
      var f = sampleFrame(B.s);
      // 경사면 중력 가속 + 기본 구름 추진력
      var slopeAcc = -f.t.y * 28 + 3.8;
      B.vs += slopeAcc * dt;
      B.vs *= Math.pow(0.96, dt * 60 / 60); // 공기 저항
      if (B.vs < 4.5) B.vs += 9 * dt;
      if (B.vs > 24) B.vs = 24;

      // 커브 원심력
      B.vu += f.curv * B.vs * B.vs * 0.18 * dt;
      B.vu *= Math.pow(0.92, dt * 60 / 60);

      // 수직(점프) 중력
      if (B.h > 0 || B.vh !== 0) {
        B.vh -= 24 * dt;
        B.h += B.vh * dt;
        if (B.h <= 0) { B.h = 0; B.vh = B.vh < -2 ? -B.vh * 0.25 : 0; }
      }

      B.s += (B.vs * dt) / trackLen;
      B.u += B.vu * dt;

      // 사이드 레일 바운스
      var lim = HW - B.R;
      if (B.u < -lim) { B.u = -lim; B.vu = Math.abs(B.vu) * 0.65 + 0.6; }
      if (B.u > lim) { B.u = lim; B.vu = -Math.abs(B.vu) * 0.65 - 0.6; }

      // 장애물 충돌
      for (var oi = 0; oi < sim.obs.length; oi++) {
        var o = sim.obs[oi];
        var ds = (B.s - o.s) * trackLen;
        if (Math.abs(ds) > 4.2) continue;
        if (o.k === "bumper" && B.h < 1.5) {
          var du = B.u - o.u, dist = Math.hypot(ds, du);
          var minD = B.R + o.r;
          if (dist < minD && dist > 1e-4) {
            var nx = ds / dist, nu = du / dist;
            B.s += nx * (minD - dist) / trackLen;
            B.u += nu * (minD - dist);
            B.vs = Math.max(3, B.vs + nx * 6);
            B.vu += nu * 8;
          }
        } else if (o.k === "block" && B.h < 1.2) {
          var du2 = B.u - o.curU;
          if (Math.abs(ds) < 0.6 + B.R && Math.abs(du2) < o.w / 2 + B.R) {
            if (ds < 0) { B.s = o.s - (0.6 + B.R) / trackLen; B.vs = Math.max(2, B.vs * 0.45); }
            else { B.s = o.s + (0.6 + B.R) / trackLen; }
            B.vu += (du2 >= 0 ? 1 : -1) * 5.5;
          }
        } else if (o.k === "sweeper" && B.h < 1.1) {
          var du3 = B.u - o.u;
          var cosA = Math.cos(o.ang), sinA = Math.sin(o.ang);
          var localAlong = du3 * cosA + ds * sinA;
          var localPerp = -du3 * sinA + ds * cosA;
          if (Math.abs(localAlong) < o.len / 2 + B.R && Math.abs(localPerp) < 0.35 + B.R) {
            var pushSign = localPerp >= 0 ? 1 : -1;
            B.vu += (-sinA * o.w * 1.4 + pushSign * 4);
            B.vs = Math.max(3, B.vs + cosA * o.w * 0.6);
            B.s += (cosA * pushSign * 0.25) / trackLen;
            if (!B.lastSw || t - B.lastSw > 0.8) { B.lastSw = t; sim.hits.push({ k: "sweep", who: B.who }); }
          }
        } else if (o.k === "boost" && B.h < 0.6) {
          if (B.s >= o.s - o.len / 2 && B.s <= o.s + o.len / 2 && Math.abs(B.u - o.u) < o.w / 2) {
            B.vs = Math.min(25, B.vs + 24 * dt);
          }
        } else if (o.k === "jump" && B.h < 0.5) {
          if (Math.abs(ds) < 1.1 && Math.abs(B.u - o.u) < o.w / 2) {
            if (!B.lastJump || t - B.lastJump > 0.8) {
              B.lastJump = t;
              B.vh = 7.8 + rand() * 1.6;
              B.vs = Math.min(24, B.vs + 3.5);
              sim.hits.push({ k: "jump", who: B.who });
            }
          }
        }
      }

      if (B.s >= FIN_S) {
        B.done = true; B.place = sim.finished.length + 1; B.time = t;
        sim.finished.push(B.who);
      }
    }

    // 공끼리 충돌
    for (var i = 0; i < balls.length; i++) {
      var A = balls[i]; if (A.done) continue;
      for (var j = i + 1; j < balls.length; j++) {
        var C = balls[j]; if (C.done) continue;
        var ds = (A.s - C.s) * trackLen;
        if (Math.abs(ds) > A.R * 2.2) continue;
        var du = A.u - C.u, dh = A.h - C.h;
        var dist = Math.hypot(ds, du, dh), minD = A.R + C.R;
        if (dist < minD && dist > 1e-4) {
          var nx = ds / dist, nu = du / dist, ov = (minD - dist) * 0.5;
          A.s += nx * ov / trackLen; C.s -= nx * ov / trackLen;
          A.u += nu * ov; C.u -= nu * ov;
          var rvs = A.vs - C.vs, rvu = A.vu - C.vu;
          var rel = rvs * nx + rvu * nu;
          if (rel < 0) {
            var imp = -rel * 0.85;
            A.vs += imp * nx; C.vs -= imp * nx;
            A.vu += imp * nu; C.vu -= imp * nu;
          }
        }
      }
    }
  }

  function standings() {
    var live = sim.balls.filter(function (B) { return !B.done; }).sort(function (a, b) { return b.s - a.s; });
    return sim.finished.concat(live.map(function (B) { return B.who; }));
  }

  function sync3D(dt) {
    if (!THREE || !sim) return;
    // 게이트
    if (gateMesh) {
      if (sim.started) { gateMesh.material.opacity = Math.max(0, gateMesh.material.opacity - 3 * dt); gateMesh.visible = gateMesh.material.opacity > 0.02; }
      else { gateMesh.visible = true; gateMesh.material.opacity = 0.75; }
    }
    // 장애물
    obsMeshes.forEach(function (om) {
      var o = om.o, f = om.f;
      if (o.k === "block") om.mesh.position.copy(f.p).addScaledVector(f.r, o.curU || 0).addScaledVector(f.u, 0.55);
      else if (o.k === "sweeper") {
        om.mesh.quaternion.copy(om.baseQ);
        om.mesh.rotateY(o.ang || 0);
      }
    });
    // 공 위치 및 실제 진행 방향에 맞춘 구름 회전
    ballMeshes.forEach(function (bm) {
      var B = bm.B;
      var sPos = B.done ? FIN_S + 0.006 + ((B.place - 1) * 0.0012) : B.s;
      var f = sampleFrame(sPos);
      var wp = f.p.clone().addScaledVector(f.r, B.u).addScaledVector(f.u, B.R + B.h);
      bm.mesh.position.copy(wp);
      if (sim.started && !B.done) {
        // 오른손 좌표계 기준: +r 축 음의 회전이 전방(+t) 구름, +t 축 양의 회전이 우측(+r) 구름
        var airScale = B.h > 0.05 ? 0.35 : 1;
        bm.mesh.rotateOnWorldAxis(f.r, -((B.vs * dt) / B.R) * airScale);
        if (Math.abs(B.vu) > 0.05) {
          bm.mesh.rotateOnWorldAxis(f.t, ((B.vu * dt) / B.R) * airScale);
        }
      }
    });
    // 드론 추격 카메라: 더 넓고 멀리서 트랙과 선두권을 함께 조망
    var live = sim.balls.filter(function (B) { return !B.done; });
    var focusS = START_S, focusU = 0, focusSpd = 0;
    if (live.length) {
      var lead = live.reduce(function (a, b) { return b.s > a.s ? b : a; });
      var tail = live.reduce(function (a, b) { return b.s < a.s ? b : a; });
      var focus = (mode === "last" && sim.finished.length > 0) ? tail : lead;
      focusS = focus.s; focusU = focus.u; focusSpd = focus.vs;
    } else {
      focusS = FIN_S;
    }
    var backDist = phase === "run" ? 23 : 16;
    var heightOff = phase === "run" ? 12.5 : 8.5;
    var lookDist = 36;
    var backS = Math.max(0, focusS - backDist / trackLen);
    var fwdS = Math.min(1, focusS + lookDist / trackLen);
    var bf = sampleFrame(backS), ff = sampleFrame(fwdS);
    var targetPos = bf.p.clone().addScaledVector(bf.u, heightOff).addScaledVector(bf.r, focusU * 0.35);
    var targetLook = ff.p.clone().addScaledVector(ff.u, 0.5).addScaledVector(ff.r, focusU * 0.18);
    if (!camPos) { camPos = targetPos.clone(); camLook = targetLook.clone(); }
    var k = 1 - Math.exp(-5.0 * dt);
    camPos.lerp(targetPos, k);
    camLook.lerp(targetLook, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    var wantFov = 58 + Math.min(10, focusSpd * 0.42);
    camFov += (wantFov - camFov) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - camFov) > 0.05) { camera.fov = camFov; camera.updateProjectionMatrix(); }
    renderer.render(scene, camera);
  }

  function drawOverlay() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (!THREE || !sim) return;

    // 공 이름표 (상위 3 + 꼴찌, 10명 이하는 전체)
    var s = standings(), n = names.length, show = {};
    if (n <= 10) s.forEach(function (w) { show[w] = 1; });
    else { s.slice(0, 3).forEach(function (w) { show[w] = 1; }); show[s[n - 1]] = 1; }

    ctx.font = "700 12px Pretendard Variable,Pretendard,sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var v = new THREE.Vector3();
    ballMeshes.forEach(function (bm) {
      var B = bm.B;
      if (B.done || !show[B.who]) return;
      v.copy(bm.mesh.position); v.y += B.R + 0.55;
      v.project(camera);
      if (v.z > 1) return;
      var x = (v.x + 1) * 0.5 * cssW, y = (1 - v.y) * 0.5 * cssH;
      if (x < -40 || x > cssW + 40 || y < -20 || y > cssH + 20) return;
      var w = ctx.measureText(B.name).width + 12;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      roundRect(x - w / 2, y - 9, w, 18, 9); ctx.fill();
      ctx.fillStyle = B.col; ctx.fillText(B.name, x, y + 0.5);
    });

    // 우측 미니맵
    var mx = cssW - 9, top = 52, bot = cssH - 16, H = bot - top;
    ctx.globalAlpha = 0.9; ctx.fillStyle = "#f2f4f6"; roundRect(mx - 3, top - 4, 6, H + 8, 3); ctx.fill();
    ctx.globalAlpha = 1;
    sim.balls.forEach(function (B) {
      var prog = Math.max(0, Math.min(1, (B.s - START_S) / (FIN_S - START_S)));
      ctx.beginPath(); ctx.arc(mx, top + prog * H, 3, 0, 6.2832); ctx.fillStyle = B.col; ctx.fill();
    });

    // 꽃가루
    confetti.forEach(function (c) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 1.5));
      ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
    });
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---------------------------------------------------------------- 루프 & UI
  function toast(text) {
    var now = performance.now();
    if (now - lastToast < 900) return;
    lastToast = now;
    toastEl.textContent = text;
    toastEl.classList.remove("on"); void toastEl.offsetWidth; toastEl.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("on"); }, 1400);
  }
  function burst() {
    for (var i = 0; i < 90; i++) {
      confetti.push({ x: cssW * (0.15 + rand() * 0.7), y: cssH * 0.55, vx: (rand() - 0.5) * 9, vy: -5 - rand() * 7, r: rand() * 6, vr: (rand() - 0.5) * 0.4,
        w: 5 + rand() * 5, h: 3 + rand() * 4, c: PAL[Math.floor(rand() * 12)], life: 1 });
    }
  }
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
  function decide() {
    var n = names.length, f = sim.finished;
    if (decided === null) {
      if (mode === "first" && f.length >= 1) decided = f[0];
      if (mode === "last" && f.length >= n - 1) decided = f.length === n ? f[n - 1] : standings()[n - 1];
      if (decided !== null) {
        buzz([60, 40, 120]); burst(); showResult();
        cntEl.textContent = (mode === "first" ? "🏆 " : "💥 ") + names[decided];
        cntEl.className = "rcount champ on";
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
    try { if (window.PwaHint) window.PwaHint.used(); } catch (e) {}
  }
  var lastText = "";
  function showResult() {
    var f = sim.finished, order = f.concat(standings().slice(f.length));
    var lab = mode === "first" ? "1등 당첨" : "꼴등 당첨";
    var html = '<div class="rwin' + (resEl.firstChild ? "" : " pop") + '"><small>' + lab + '</small><b><i style="background:' + cols[decided] + '"></i>' + esc(names[decided]) + "</b></div>";
    html += '<ol class="rlist">' + order.map(function (w, k) {
      var B = sim.balls.filter(function (x) { return x.who === w; })[0];
      var t = B && B.done ? B.time.toFixed(1) + "초" : "달리는 중";
      return '<li class="' + (w === decided ? "hit" : "") + (B && B.done ? "" : " run") + '"><em>' + (k + 1) + '</em><i style="background:' + cols[w] + '"></i><span>' + esc(names[w]) + "</span><small>" + t + "</small></li>";
    }).join("") + "</ol>";
    resEl.innerHTML = html;
    lastText = "🛸 3D 드론 마블 레이스 결과 (" + lab + ")\n당첨: " + names[decided] + "\n\n" + order.map(function (w, k) { return (k + 1) + "등 " + names[w]; }).join("\n");
  }

  function frame(ts) {
    var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016; lastTs = ts;
    if (sim) {
      acc += dt;
      var k = 0;
      while (acc >= STEP && k < 6) { stepSim(STEP); acc -= STEP; k++; }
      if (k === 6) acc = 0;
      if (sim.hits.length) {
        sim.hits.splice(0).forEach(function (h) {
          if (h.k === "sweep") toast("🌀 " + names[h.who] + " 스위퍼 충돌!");
          else if (h.k === "jump") toast("🚀 " + names[h.who] + " 점프!");
        });
      }
      if (phase === "run") { decide(); updateRank(ts); }
      confetti.forEach(function (c) { c.x += c.vx; c.y += c.vy; c.vy += 0.22; c.vx *= 0.99; c.r += c.vr; c.life -= dt * 0.4; });
      confetti = confetti.filter(function (c) { return c.life > 0 && c.y < cssH + 20; });
      sync3D(dt);
      drawOverlay();
    }
    if (ts < quietUntil || busy() || confetti.length) requestAnimationFrame(frame);
    else { running = false; lastTs = 0; }
  }
  function wake(ms) {
    quietUntil = Math.max(quietUntil, performance.now() + ms);
    if (!running) { running = true; lastTs = 0; requestAnimationFrame(frame); }
  }

  function build() {
    assign();
    sim = createSim();
    decided = null; finCount = 0; confetti = []; camPos = null; camLook = null;
    rebuildMeshes();
  }
  function preview() {
    if (busy()) return;
    phase = "idle";
    build();
    wake(1500);
  }
  function start() {
    if (busy() || !THREE) return;
    assign();
    if (names.length < 2) { resEl.innerHTML = '<p class="warn">이름을 2개 이상 넣어 주세요.</p>'; return; }
    save(); renderChips();
    build();
    mode = (el.querySelector('input[name="rmode"]:checked') || {}).value || "first";
    phase = "count";
    el.classList.add("racing"); el.classList.remove("finished");
    goBtn.disabled = true; goBtn.textContent = "달리는 중…";
    resEl.innerHTML = ""; actEl.hidden = true; hintEl.hidden = true; rankEl.innerHTML = ""; rankStr = "";
    var top = stage.getBoundingClientRect().top;
    if (top < 90 || top > window.innerHeight * 0.35) stage.scrollIntoView({ behavior: "smooth", block: "start" });
    wake(1e9);
    ["3", "2", "1", "GO!"].forEach(function (s, k) {
      setTimeout(function () {
        cntEl.textContent = s; cntEl.className = "rcount on" + (s === "GO!" ? " go" : "");
        buzz(s === "GO!" ? 60 : 15);
        if (s === "GO!") { sim.started = true; phase = "run"; }
      }, 200 + k * 700);
    });
    setTimeout(function () { cntEl.className = "rcount"; }, 200 + 3 * 700 + 650);
  }

  goBtn.addEventListener("click", start);
  $(".ragain").addEventListener("click", start);
  $(".rcopy").addEventListener("click", function () {
    if (!lastText) return;
    var t = lastText + "\n\n" + location.href.split("#")[0];
    var done = function () { msgEl.textContent = "복사했어요. 카톡에 붙여 넣으세요."; };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () { msgEl.textContent = "복사가 안 되면 길게 눌러 직접 복사하세요."; });
    else msgEl.textContent = "복사가 안 되면 길게 눌러 직접 복사하세요.";
  });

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

  assign(); renderChips(); fit();
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  else window.addEventListener("resize", fit);

  // Three.js 동적 로드 및 3D 씬 초기화
  import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js").then(function (T) {
    THREE = T;
    glc = document.createElement("canvas"); glc.className = "rgl"; glc.setAttribute("aria-hidden", "true");
    stage.insertBefore(glc, cv);
    renderer = new T.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: "high-performance" });
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.setClearColor("#eef3fa");
    scene = new T.Scene();
    scene.fog = new T.Fog("#eef3fa", 130, 380);
    camera = new T.PerspectiveCamera(58, cssW / Math.max(1, cssH), 0.3, 500);
    var hemi = new T.HemisphereLight(0xffffff, 0x9aa3b2, 0.9);
    var sun = new T.DirectionalLight(0xffffff, 1.8);
    sun.position.set(40, 80, 30);
    scene.add(hemi, sun);
    stage.classList.add("is3d");
    buildSpline(T);
    buildTrackGeometry();
    fit();
    build();
    wake(1500);
  });
})();
