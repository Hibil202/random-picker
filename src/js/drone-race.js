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
  var hintEl = $(".rhint"), resEl = $(".rres"), actEl = $(".ract"), msgEl = $(".rmsg");

  function rand() {
    var c = window.crypto;
    if (c && c.getRandomValues) { var a = new Uint32Array(1); c.getRandomValues(a); return a[0] / 4294967296; }
    return Math.random();
  }
  function store(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(KEY) || "null"); localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { return null; } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function buzz(p) { if (navigator.vibrate) try { navigator.vibrate(p || 30); } catch (e) {} }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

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
  var trackCurve = null, trackLen = 1169, frames = [];
  var HW = 5.6; // 트랙 반폭
  var SAMPLES = 900;
  var START_S = 0.02, FIN_S = 0.978;
  var sim = null, phase = "idle", mode = "first", decided = null, finCount = 0;
  var gateMesh = null, trackRoot = null, obsMeshes = [], ballMeshes = [];
  var confetti = [], rankStr = "", rankAt = 0;
  var camPos = null, camLook = null, camFov = 62, camReady = false;
  var camBias = 0, camBiasTarget = 0, camBiasT = 0;
  var camDbg = { dist: 0, height: 0, zoom: 0 };
  var running = false, quietUntil = 0, lastTs = 0, acc = 0;
  var STEP = 1 / 120;   // 서브스텝 120Hz + 스윕 충돌이라 한 스텝 이동(최대 0.27유닛)이 장애물을 건너뛰지 않는다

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

  // 앞쪽 구간의 평균 곡률: m = 좌우 방향(+면 오른쪽으로 휨), a = 휘어짐 정도
  function curveAhead(s, span) {
    var sum = 0, sumAbs = 0, wsum = 0;
    for (var d = 2; d <= span; d += 4) {
      var f = sampleFrame(s + d / trackLen);
      var w = 1 / (0.4 + d * 0.13);
      sum += f.curv * w; sumAbs += Math.abs(f.curv) * w; wsum += w;
    }
    return { m: sum / (wsum || 1), a: sumAbs / (wsum || 1) };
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
    var sf = sampleFrame(START_S + 0.009);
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

    // 중간 게이트 아치들 (장애물 사이 빈 구간: 시각적 속도감)
    var archS = [0.064, 0.088, 0.122, 0.162, 0.206, 0.250, 0.290, 0.330, 0.386, 0.424, 0.470, 0.504,
      0.546, 0.584, 0.622, 0.654, 0.692, 0.722, 0.754, 0.784, 0.816, 0.854, 0.884, 0.918, 0.948];
    var archCols = ["#3182f6", "#7048e8", "#15c47e", "#fe9800", "#f04452", "#18a5a5", "#a234c7"];
    archS.forEach(function (gs, idx) {
      var gf = sampleFrame(gs);
      var arch = new T.Mesh(new T.TorusGeometry(HW + 0.3, 0.2, 8, 28, Math.PI), new T.MeshStandardMaterial({ color: archCols[idx % archCols.length], roughness: 0.3 }));
      arch.position.copy(gf.p);
      var an = new T.Vector3().crossVectors(gf.r, gf.u).normalize();   // 정규 직교 기저(반사 없음)
      arch.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(gf.r, gf.u, an));
      root.add(arch);
    });

    // 트랙 아래로 깔린 구름바다: 비어 보이던 배경에 깊이감을 준다 (인스턴스 1회 드로우)
    var CLOUDS = 40, PER = 5;
    var cloudGeo = new T.IcosahedronGeometry(1, 2);
    var cloudMat = new T.MeshStandardMaterial({ color: "#ffffff", roughness: 1, metalness: 0, emissive: "#eaf2ff", emissiveIntensity: 0.45, flatShading: false });
    var cinst = new T.InstancedMesh(cloudGeo, cloudMat, CLOUDS * PER);
    var mtxC = new T.Matrix4(), qC = new T.Quaternion(), scC = new T.Vector3(), posC = new T.Vector3(), eC = new T.Euler();
    var kc = 0;
    for (var ci = 0; ci < CLOUDS; ci++) {
      var cf = sampleFrame(rand());
      var side = rand() < 0.5 ? -1 : 1;
      var high = ci % 3 === 0;   // 멀리 높이 뜬 구름: 비어 보이는 하늘도 채운다
      var off = high ? 95 + rand() * 200 : 34 + rand() * 130;
      var drop = high ? -(26 + rand() * 85) : 42 + rand() * 70;
      var bx = cf.p.x + cf.r.x * side * off + cf.t.x * (rand() - 0.5) * 50;
      var by = cf.p.y - drop;
      var bz = cf.p.z + cf.r.z * side * off + cf.t.z * (rand() - 0.5) * 50;
      for (var pj = 0; pj < PER; pj++) {
        posC.set(bx + (rand() - 0.5) * 22, by + (rand() - 0.5) * 6, bz + (rand() - 0.5) * 22);
        scC.set(7 + rand() * 12, 3 + rand() * 3.5, 7 + rand() * 12);
        eC.set(0, rand() * 6.283, 0);
        qC.setFromEuler(eC);
        mtxC.compose(posC, qC, scC);
        cinst.setMatrixAt(kc++, mtxC);
      }
    }
    cinst.instanceMatrix.needsUpdate = true;
    cinst.frustumCulled = false;
    root.add(cinst);

    trackRoot = root;
    scene.add(root);
  }

  // ---------------------------------------------------------------- 장애물 코스 설계
  // 순수 물리 장애물만 쓴다(가속 발판·순간 이동·함정 없음). 구간마다 다른 리듬이 번갈아 나오게:
  // 지그재그 깔때기 → 핀볼 숲 → 진자 해머 → 분기 레인 → 시소 → 계단 턱 → 회전 톱니(2·3날) →
  // 대각 바운스 월 → 프레스 → 분기 레인(롤러) → 스윙 도어 → 롱 스위퍼 → 해머+게이트 →
  // 점프 캐년 → 롤러 볼더 → 3레인 깔때기 → 시소+톱니 → 핀+둔덕 → 프레스 골목 → 도어+롤러 →
  // 분기 레인(해머) → 파이널 게이트 → 피날레
  var RT = 0.44; // 벽 두께(충돌 판정 기준)

  function buildCourse() {
    var obs = [], trig = [];
    var L = trackLen;
    var R = HW - 0.1;      // 벽이 레일에 닿는 끝 (시각용)
    var RR = HW - 1.5;     // 레일 쪽에 1.5 틈을 남긴 충돌용 끝 (막다른 주머니 없음)

    function add(o) {
      var pad = o.pad == null ? 3.0 : o.pad;
      o.sMin = o.sMin == null ? o.s : o.sMin;
      o.sMax = o.sMax == null ? o.s : o.sMax;
      o.xMin = o.sMin * L - pad;
      o.xMax = o.sMax * L + pad;
      o.pr = []; o.pn = 0;
      obs.push(o);
      return o;
    }
    function pin(s, u, r) { return add({ k: "pin", s: s, x: s * L, u: u, r: r || 0.55, pad: 2.8 }); }
    function hammer(s, u, amp, arm, w, ph) {
      return add({ k: "hammer", s: s, x: s * L, u: u, amp: amp, arm: arm, w: w, ph: ph == null ? rand() * 6.283 : ph, pad: 3.4 });
    }
    function rotor(s, u, len, arms, w, ph) {
      return add({ k: "rotor", s: s, x: s * L, u: u, len: len, arms: arms || 1, w: w, ph: ph == null ? rand() * 6.283 : ph, pad: len * 0.5 + 1.6 });
    }
    function seesaw(s, u, len, amp, w, ph) {
      return add({ k: "seesaw", s: s, x: s * L, u: u, len: len, amp: amp, w: w, ph: ph == null ? rand() * 6.283 : ph, pad: len * 0.5 + 1.6 });
    }
    function door(s, side, len, w, ph) {
      return add({ k: "door", s: s, x: s * L, side: side, pu: side * (HW - 0.3), len: len, w: w, ph: ph == null ? rand() * 6.283 : ph, pad: len + 1.4 });
    }
    function gate(s, half, amp, w, ph) {
      return add({ k: "gate", s: s, x: s * L, half: half, amp: amp, w: w, ph: ph == null ? rand() * 6.283 : ph, pad: HW + 1.6 });
    }
    function block(s, u, w, amp, spd, ph) {
      return add({ k: "block", s: s, x: s * L, u: u, w: w, amp: amp, spd: spd, ph: ph == null ? rand() * 6.283 : ph, pad: amp + w * 0.5 + 2.2 });
    }
    function roller(s, u, r, amp, spd, ph) {
      return add({ k: "roller", s: s, x: s * L, u: u, r: r, amp: amp, spd: spd, ph: ph == null ? rand() * 6.283 : ph, pad: amp + r + 2.2 });
    }
    function press(s, halfW, w, ph) {
      return add({ k: "press", s: s, x: s * L, halfW: halfW, w: w, ph: ph == null ? rand() * 6.283 : ph, pad: halfW + 2.4 });
    }
    function wall(s1, u1, s2, u2, ht, th, mi) {
      // 레일에 닿는 끝은 충돌용으로 RR까지만: 막다른 주머니를 만들지 않는다 (그림은 레일까지)
      var g1 = Math.abs(u1) > HW - 0.35 ? (u1 > 0 ? RR : -RR) : u1;
      var g2 = Math.abs(u2) > HW - 0.35 ? (u2 > 0 ? RR : -RR) : u2;
      return add({ k: "wall", s1: s1, u1: g1, s2: s2, u2: g2, ht: ht || 1.5, th: th || RT, mi: !!mi,
        x1: s1 * L, x2: s2 * L, vx1: s1 * L, vu1: u1, vx2: s2 * L, vu2: u2,
        sMin: Math.min(s1, s2), sMax: Math.max(s1, s2), pad: 1.6 });
    }
    function hump(s, ph) {
      var o = add({ k: "hump", s: s, x: s * L, u: 0, ph: ph == null ? rand() * 6.283 : ph, pad: 1.6 });
      trig.push(o); return o;
    }
    function ramp(s, w) {
      var o = add({ k: "ramp", s: s, x: s * L, u: 0, w: w, pad: 2.0 });
      trig.push(o); return o;
    }
    function step(s, u0, u1, dir) {
      var o = add({ k: "step", s: s, x: s * L, u0: u0, u1: u1, dir: dir || 1, pad: 1.6 });
      trig.push(o); return o;
    }

    // 1. 지그재그 깔때기 (좌우로 감아 돌기)
    wall(0.040, -R, 0.049, -1.8); wall(0.058, R, 0.067, 1.8); wall(0.076, -R, 0.085, -1.5);

    // 2. 핀볼 숲 (불규칙 핀)
    pin(0.093, -3.6, 0.5); pin(0.093, -0.4, 0.5); pin(0.093, 3.0, 0.5);
    pin(0.102, -2.0, 0.5); pin(0.102, 1.4, 0.5);
    pin(0.111, -3.2, 0.5); pin(0.111, 0.2, 0.55); pin(0.111, 3.4, 0.5);
    pin(0.119, -1.0, 0.85);

    // 3. 진자 해머 3개 (엇박자)
    hammer(0.128, -1.0, 0.95, 4.2, 1.6); hammer(0.142, 1.2, 0.9, 4.0, 1.9); hammer(0.156, -1.4, 0.9, 4.1, 2.2);

    // 4. 분기 레인 1: 가운데 섬으로 두 레인 (왼쪽엔 회전 날개, 오른쪽엔 핀)
    // 섬 끝은 둥근 핀으로 덮어 정면 충돌로 멈추지 않게 한다
    pin(0.177, 0, 0.6);
    wall(0.177, 0, 0.199, 0, 1.7, 0.6, true);
    rotor(0.190, -3.4, 2.8, 1, 2.6);
    pin(0.186, 2.6, 0.5); pin(0.196, 4.2, 0.45);
    pin(0.199, 0, 0.6);

    // 5. 시소 회랑 (마주 보는 위상)
    seesaw(0.214, -2.0, 5.2, 0.5, 2.1); seesaw(0.232, 2.2, 5.2, 0.5, 2.3, Math.PI);

    // 6. 계단 턱 + 둔덕 (좌우 번갈아 튀어 오르기)
    step(0.252, -HW, -0.6, 1); step(0.262, 0.2, HW, -1); step(0.272, -HW, -0.6, 1);
    hump(0.281);

    // 7. 회전 톱니 (십자 2날 → 3날 기어, 반대 회전)
    rotor(0.292, -2.4, 4.4, 2, 2.4); rotor(0.310, 2.4, 4.4, 3, -2.0);

    // 8. 대각선 바운스 월 (레일→중앙, 튕겨 반대편으로)
    wall(0.334, -R, 0.352, 1.4);
    pin(0.358, 2.6, 0.8);
    wall(0.366, R, 0.380, -1.4);
    pin(0.386, -3.4, 0.55);

    // 9. 프레스 (위에서 찍어 내려 측면으로 밀어냄)
    press(0.396, 2.0, 1.7); press(0.414, 2.0, 2.1, 2.2);

    // 10. 분기 레인 2 (레인마다 롤러 / 핀)
    pin(0.435, 0, 0.6);
    wall(0.435, 0, 0.455, 0, 1.7, 0.6, true);
    roller(0.445, -3.2, 0.65, 1.1, 1.6);
    pin(0.440, 2.4, 0.5); pin(0.450, 3.8, 0.45);
    pin(0.455, 0, 0.6);

    // 11. 스윙 도어 (레일에 걸린 문이 열리고 닫힘)
    door(0.474, -1, 5.0, 1.5); door(0.492, 1, 5.0, 1.7, 2.4);

    // 12. 핀 격자 + 롱 스위퍼
    pin(0.506, -3.0, 0.45); pin(0.506, 1.0, 0.45); pin(0.514, -1.2, 0.45); pin(0.514, 3.4, 0.45);
    rotor(0.530, 0, 6.2, 1, 1.9);

    // 13. 해머 + 슬라이딩 게이트
    hammer(0.550, 1.0, 0.95, 4.4, 2.0); gate(0.568, 2.5, 2.6, 3.1); hammer(0.580, -1.0, 0.85, 4.0, 2.3);

    // 14. 점프 캐년 (램프로 낮은 벽을 넘거나, 옆 틈으로 빠져나가기)
    ramp(0.590, 7.2);
    wall(0.601, -2.0, 0.601, 2.0, 0.5, 0.4);
    pin(0.601, -2.0, 0.34); pin(0.601, 2.0, 0.34);
    pin(0.612, -4.2, 0.5); pin(0.612, 4.2, 0.5);

    // 15. 롤러 볼더 (큰 구가 좌우로 굴러온다)
    roller(0.630, 0, 0.95, 3.2, 1.15);
    pin(0.644, -3.6, 0.5); pin(0.644, 3.6, 0.5);

    // 16. 좁아지는 다리 (양쪽 레일에서 조여드는 깔때기 + 핀)
    wall(0.660, -R, 0.679, -2.3, 1.2, 0.45);
    wall(0.660, R, 0.679, 2.3, 1.2, 0.45);
    pin(0.679, -2.3, 0.44); pin(0.679, 2.3, 0.44);
    pin(0.668, 0, 0.5); pin(0.676, -1.2, 0.45); pin(0.676, 1.2, 0.45);

    // 17. 시소 + 톱니 콤보
    seesaw(0.696, 0, 5.6, 0.45, 2.4); rotor(0.712, -2.6, 3.8, 2, -2.6);

    // 18. 핀 + 둔덕
    pin(0.726, -1.6, 0.5); pin(0.734, 1.6, 0.5); pin(0.742, -2.8, 0.5);
    hump(0.748);

    // 19. 프레스 + 슬라이딩 블록
    press(0.758, 1.8, 2.4); block(0.774, 0, 2.6, 2.4, 2.0);

    // 20. 도어 + 롤러
    door(0.788, -1, 5.0, 2.0); roller(0.804, 0, 0.7, 2.2, 1.9);

    // 21. 분기 레인 3 (갈림 직전에 진자 해머, 레인 안엔 회전 날개와 핀)
    hammer(0.818, 0, 0.9, 4.0, 2.2);
    pin(0.826, 0, 0.6);
    wall(0.826, 0, 0.846, 0, 1.7, 0.6, true);
    rotor(0.836, -3.3, 2.4, 1, -2.6);
    pin(0.832, 2.6, 0.5); pin(0.842, 4.0, 0.45);
    pin(0.846, 0, 0.6);

    // 22. 파이널 게이트 (두 개의 좁아지는 문)
    gate(0.860, 2.2, 2.5, 3.2); gate(0.876, 2.0, 2.4, 3.6, 1.1);

    // 23. 피날레: 둔덕 + 핀 + 계단
    hump(0.888);
    pin(0.898, -2.2, 0.5); pin(0.898, 2.2, 0.5);
    step(0.908, -HW, HW, 1);
    pin(0.920, 0, 0.7);
    seesaw(0.928, 0, 5.4, 0.5, 2.2);
    hammer(0.942, 0, 0.9, 4.2, 2.2, 1.4);

    return { obs: obs, trig: trig };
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
      var s = START_S - rowIdx * 0.005 - rand() * 0.001;
      balls.push({ who: who, name: names[who], col: cols[who], s: s, u: u, h: 0, vs: 0, vu: 0, vh: 0, R: R, done: false, place: 0, time: 0,
        progS: s, progT: 0, slowT: 0, hitT: {} });
    });

    var course = buildCourse();
    return { balls: balls, obs: course.obs, trig: course.trig, finished: [], started: false, t: 0,
      hitCount: {} };
  }

  // ---------------------------------------------------------------- 장애물 메쉬
  var MAT = {};
  function mats() {
    var T = THREE;
    if (MAT.ready) return MAT;
    MAT.hammerHead = new T.MeshPhysicalMaterial({ color: "#f04452", roughness: 0.25, clearcoat: 0.9 });
    MAT.hammerArm = new T.MeshStandardMaterial({ color: "#8b95a1", metalness: 0.7, roughness: 0.35 });
    MAT.hub = new T.MeshStandardMaterial({ color: "#4e5968", metalness: 0.7, roughness: 0.3 });
    MAT.barA = new T.MeshPhysicalMaterial({ color: "#7048e8", roughness: 0.25, clearcoat: 0.8 });
    MAT.barB = new T.MeshPhysicalMaterial({ color: "#15c47e", roughness: 0.25, clearcoat: 0.8 });
    MAT.bumper = new T.MeshPhysicalMaterial({ color: "#ff5c8d", roughness: 0.25, clearcoat: 1 });
    MAT.wall = new T.MeshPhysicalMaterial({ color: "#ffb020", roughness: 0.35, clearcoat: 0.5 });
    MAT.island = new T.MeshPhysicalMaterial({ color: "#4dabf7", roughness: 0.3, clearcoat: 0.6 });
    MAT.block = new T.MeshPhysicalMaterial({ color: "#fe9800", roughness: 0.3, clearcoat: 0.7 });
    MAT.ramp = new T.MeshPhysicalMaterial({ color: "#ff9500", roughness: 0.35, clearcoat: 0.6 });
    MAT.wave = new T.MeshPhysicalMaterial({ color: "#74c0fc", roughness: 0.35, clearcoat: 0.5 });
    MAT.plank = new T.MeshPhysicalMaterial({ color: "#12b886", roughness: 0.3, clearcoat: 0.7 });
    MAT.door = new T.MeshPhysicalMaterial({ color: "#9775fa", roughness: 0.3, clearcoat: 0.7 });
    MAT.press = new T.MeshPhysicalMaterial({ color: "#ff8787", roughness: 0.3, clearcoat: 0.6 });
    MAT.roller = new T.MeshPhysicalMaterial({ color: "#adb5bd", roughness: 0.45, metalness: 0.2, clearcoat: 0.5 });
    MAT.step = new T.MeshPhysicalMaterial({ color: "#f59f00", roughness: 0.35, clearcoat: 0.5 });
    MAT.gate = new T.MeshPhysicalMaterial({
      map: canvasTex(64, 64, function (g, w, h) {
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
        g.fillStyle = "#f04452";
        for (var i = -2; i < 4; i++) { g.save(); g.translate(i * 20, 0); g.rotate(-0.5); g.fillRect(0, -20, 10, 110); g.restore(); }
      }), roughness: 0.35, clearcoat: 0.5
    });
    MAT.ready = true;
    return MAT;
  }

  // 트랙 밀착 좌표계: X = 트랙 가로(r), Y = 진행 방향(t), Z = 위(u). 여기서 rotateZ 가 트랙 평면 회전.
  function planeQ(f) {
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.r, f.t, f.u));
  }
  function upGeo(geo) { geo.rotateX(Math.PI / 2); return geo; }   // 원기둥 축 Y → Z(위)

  // 화면 다시 만들 때 GPU 자원 반납 (레이스를 여러 번 돌려도 메모리가 쌓이지 않게)
  function disposeGeo(root, withMat) {
    if (!root) return;
    root.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (withMat && o.material) {
        var ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }

  function rebuildMeshes() {
    if (!THREE || !scene || !sim) return;
    var T = THREE, M = mats();
    obsMeshes.forEach(function (o) { scene.remove(o.mesh); disposeGeo(o.mesh, false); });
    ballMeshes.forEach(function (o) { scene.remove(o.mesh); disposeGeo(o.mesh, true); });
    obsMeshes = []; ballMeshes = [];

    sim.obs.forEach(function (o) {
      var f = sampleFrame(o.s != null ? o.s : (o.s1 + o.s2) / 2);
      var mesh = null, extra = null, base = null;

      if (o.k === "pin") {
        mesh = new T.Mesh(upGeo(new T.CylinderGeometry(o.r, o.r * 1.04, 1.02, o.r < 0.6 ? 14 : 24)), M.bumper);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.51);
        mesh.quaternion.copy(planeQ(f));
        mesh.castShadow = true;

      } else if (o.k === "hammer") {
        var pivotY = o.arm + 1.5;
        mesh = new T.Group();
        var arm = new T.Mesh(upGeo(new T.CylinderGeometry(0.11, 0.11, o.arm, 10)), M.hammerArm);
        arm.position.z = -o.arm / 2;
        var head = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 1.25, 20), M.hammerHead);
        head.rotation.z = Math.PI / 2;  // 축 → 로컬 X(가로)
        head.position.z = -o.arm;
        var cap = new T.Mesh(upGeo(new T.CylinderGeometry(0.6, 0.6, 0.16, 14)), M.hub);
        cap.position.set(0.64, 0, -o.arm);
        var cap2 = cap.clone(); cap2.position.x = -0.64;
        var mount = new T.Mesh(new T.BoxGeometry(0.6, 0.6, 0.5), M.hub);
        mount.position.z = 0.12;
        mesh.add(arm, head, cap, cap2, mount);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, pivotY);
        mesh.quaternion.copy(planeQ(f));
        extra = { q: mesh.quaternion.clone() };

      } else if (o.k === "rotor") {
        mesh = new T.Group();
        var hub = new T.Mesh(upGeo(new T.CylinderGeometry(0.5, 0.5, 1.15, 16)), M.hub);
        hub.position.z = 0.52;
        mesh.add(hub);
        for (var ai = 0; ai < o.arms; ai++) {
          var aAng = ai * Math.PI / o.arms;
          var ca = Math.cos(aAng), sa = Math.sin(aAng);
          var ab = new T.Mesh(new T.BoxGeometry(o.len, 0.52, 0.34), ai % 2 ? M.barB : M.barA);
          ab.position.z = 0.58;
          ab.rotation.z = aAng;
          var tA = new T.Mesh(new T.BoxGeometry(0.5, 0.7, 0.52), M.block);
          tA.position.set(ca * (o.len / 2 - 0.22), sa * (o.len / 2 - 0.22), 0.58);
          tA.rotation.z = aAng;
          var tB = new T.Mesh(new T.BoxGeometry(0.5, 0.7, 0.52), M.block);
          tB.position.set(-ca * (o.len / 2 - 0.22), -sa * (o.len / 2 - 0.22), 0.58);
          tB.rotation.z = aAng;
          mesh.add(ab, tA, tB);
        }
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.02);
        mesh.quaternion.copy(planeQ(f));
        extra = { q: mesh.quaternion.clone() };

      } else if (o.k === "seesaw") {
        mesh = new T.Group();
        var plank = new T.Mesh(new T.BoxGeometry(o.len, 0.5, 0.28), M.plank);
        plank.position.z = 0.42;
        var pv = new T.Mesh(upGeo(new T.CylinderGeometry(0.26, 0.26, 0.72, 12)), M.hub);
        pv.position.z = 0.36;
        var base2 = new T.Mesh(new T.BoxGeometry(1.5, 1.1, 0.14), M.hub);
        base2.position.z = 0.06;
        mesh.add(plank, pv, base2);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.02);
        mesh.quaternion.copy(planeQ(f));
        extra = { q: mesh.quaternion.clone() };

      } else if (o.k === "door") {
        mesh = new T.Group();
        var post = new T.Mesh(upGeo(new T.CylinderGeometry(0.18, 0.2, 1.35, 12)), M.hub);
        post.position.z = 0.66;
        var panel = new T.Mesh(new T.BoxGeometry(o.len, 0.3, 1.05), M.door);
        panel.position.set(o.len / 2, 0, 0.62);
        var hinge = new T.Mesh(upGeo(new T.CylinderGeometry(0.26, 0.26, 0.3, 10)), M.block);
        hinge.position.z = 1.18;
        mesh.add(post, panel, hinge);
        mesh.position.copy(f.p).addScaledVector(f.r, o.pu);
        mesh.quaternion.copy(planeQ(f));
        extra = { q: mesh.quaternion.clone() };

      } else if (o.k === "block") {
        mesh = new T.Mesh(new T.BoxGeometry(o.w, 0.85, 1.05), M.block);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.55);
        mesh.quaternion.copy(planeQ(f));
        mesh.castShadow = true;
        extra = { f: f, base: mesh.position.clone() };

      } else if (o.k === "roller") {
        mesh = new T.Mesh(new T.IcosahedronGeometry(o.r, 2), M.roller);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, o.r);
        mesh.quaternion.copy(planeQ(f));
        mesh.castShadow = true;
        extra = { f: f, base: mesh.position.clone() };

      } else if (o.k === "press") {
        mesh = new T.Group();
        var postA = new T.Mesh(upGeo(new T.CylinderGeometry(0.16, 0.16, 3.3, 8)), M.hub);
        postA.position.set(-(o.halfW + 0.42), 0, 1.65);
        var postB = postA.clone(); postB.position.x = o.halfW + 0.42;
        var beam = new T.Mesh(new T.BoxGeometry(2 * o.halfW + 1.3, 0.42, 0.42), M.hub);
        beam.position.z = 3.3;
        var plate = new T.Mesh(new T.BoxGeometry(2 * o.halfW, 1.0, 0.42), M.press);
        plate.position.z = 0.21;
        mesh.add(postA, postB, beam, plate);
        mesh.position.copy(f.p).addScaledVector(f.u, 0.0);
        mesh.quaternion.copy(planeQ(f));
        extra = { plate: plate };

      } else if (o.k === "gate") {
        mesh = new T.Group();
        var g1 = new T.Mesh(new T.BoxGeometry(1, 0.42, 1.0), M.gate);
        var g2 = new T.Mesh(new T.BoxGeometry(1, 0.42, 1.0), M.gate);
        mesh.add(g1, g2);
        mesh.position.copy(f.p);
        mesh.quaternion.copy(planeQ(f));
        extra = { bars: [g1, g2] };

      } else if (o.k === "hump") {
        var geo = new T.CylinderGeometry(0.62, 0.62, HW * 2, 18);
        geo.rotateZ(Math.PI / 2);   // 축 → 로컬 X(가로)
        mesh = new T.Mesh(geo, M.wave);
        mesh.position.copy(f.p).addScaledVector(f.u, 0.12);
        mesh.quaternion.copy(planeQ(f));
        extra = { base: mesh.position.clone() };

      } else if (o.k === "ramp") {
        mesh = new T.Mesh(new T.BoxGeometry(o.w, 2.5, 0.4), M.ramp);
        mesh.position.copy(f.p).addScaledVector(f.u, 0.2);
        mesh.quaternion.copy(planeQ(f));
        mesh.rotateX(-0.26);   // 로컬 X(가로)축으로 기울여 앞을 lift

      } else if (o.k === "step") {
        var sc = (o.u0 + o.u1) / 2, sw = Math.abs(o.u1 - o.u0);
        mesh = new T.Mesh(new T.BoxGeometry(sw, 0.34, 0.3), M.step);
        mesh.position.copy(f.p).addScaledVector(f.r, sc).addScaledVector(f.u, 0.16);
        mesh.quaternion.copy(planeQ(f));
        mesh.rotateX(-0.22);

      } else if (o.k === "wall") {
        // 곡선을 따라가도록 잘게 나눠서 벽 메쉬 생성
        var len = Math.hypot(o.vx2 - o.vx1, o.vu2 - o.vu1);
        var nChunks = Math.max(1, Math.ceil(len / 7));
        var mat = o.mi ? M.island : M.wall;
        for (var ci = 0; ci < nChunks; ci++) {
          var t0 = ci / nChunks, t1 = (ci + 1) / nChunks;
          var xa = o.vx1 + (o.vx2 - o.vx1) * t0, ua = o.vu1 + (o.vu2 - o.vu1) * t0;
          var xb = o.vx1 + (o.vx2 - o.vx1) * t1, ub = o.vu1 + (o.vu2 - o.vu1) * t1;
          var sm = (xa + xb) / 2 / trackLen, um = (ua + ub) / 2;
          var wf = sampleFrame(sm);
          var dir = new T.Vector3().addScaledVector(wf.t, xb - xa).addScaledVector(wf.r, ub - ua).normalize();
          var wm = new T.Mesh(new T.BoxGeometry(len / nChunks * 1.02, o.ht, o.th), mat);
          wm.position.copy(wf.p).addScaledVector(wf.u, o.ht / 2).addScaledVector(wf.r, um);
          wm.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(dir, wf.u, new T.Vector3().crossVectors(dir, wf.u).normalize()));
          wm.castShadow = true;
          scene.add(wm);
          obsMeshes.push({ o: o, mesh: wm });
        }
        return;
      }

      if (!mesh) return;
      scene.add(mesh);
      obsMeshes.push({ o: o, mesh: mesh, extra: extra, base: base });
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

  // ---------------------------------------------------------------- 충돌 도우미
  function noteHit(B, kind) {
    var now = sim.t, k = B.hitT || (B.hitT = {});
    if (now - (k[kind] || -9) < 1.0) return;
    k[kind] = now;
    sim.hitCount[kind] = (sim.hitCount[kind] || 0) + 1;
  }

  function prim(o, i) {
    var p = o.pr[i];
    if (!p) { p = o.pr[i] = { t: "seg", ax: 0, au: 0, bx: 0, bu: 0, cx: 0, cu: 0, cr: 0, half: 0.3, y0: 0, y1: 1, e: 0.4, hvx: 0, hvu: 0, om: 0, hx0: 0, hu0: 0 }; }
    return p;
  }

  // 매 서브스텝 장애물의 현재 위치·속도로 충돌체를 갱신
  function updateObs(t) {
    var obs = sim.obs;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i], n = 0, p;
      if (o.k === "pin") {
        p = prim(o, 0);
        p.t = "cir"; p.cx = o.x; p.cu = o.u; p.cr = o.r;
        p.y0 = 0; p.y1 = 1.15; p.e = 0.46; p.om = 0; p.hvx = 0; p.hvu = 0; p.hx0 = o.x; p.hu0 = o.u;
        n = 1;
      } else if (o.k === "hammer") {
        var ph = t * o.w + o.ph;
        o.ang = Math.sin(ph) * o.amp;
        o.headU = o.u + o.arm * Math.sin(o.ang);
        o.headY = (o.arm + 1.5) - o.arm * Math.cos(o.ang);
        var hv = o.arm * Math.cos(o.ang) * o.amp * o.w * Math.cos(ph);
        p = prim(o, 0);
        p.t = "cir"; p.cx = o.x; p.cu = o.headU; p.cr = 0.88;
        p.y0 = o.headY - 0.88; p.y1 = o.headY + 0.88; p.e = 0.40;
        p.om = 0; p.hvx = 0; p.hvu = hv; p.hx0 = o.x; p.hu0 = o.headU;
        n = 1;
      } else if (o.k === "rotor") {
        o.ang = t * o.w + o.ph;
        for (var a = 0; a < o.arms; a++) {
          var th = o.ang + a * Math.PI / o.arms;
          var dx = Math.sin(th), du = Math.cos(th), hl = o.len * 0.5;
          p = prim(o, a);
          p.t = "seg";
          p.ax = o.x - dx * hl; p.au = o.u - du * hl;
          p.bx = o.x + dx * hl; p.bu = o.u + du * hl;
          p.half = 0.28; p.y0 = 0.3; p.y1 = 0.85; p.e = 0.36;
          p.om = -o.w; p.hx0 = o.x; p.hu0 = o.u; p.hvx = 0; p.hvu = 0;
        }
        n = o.arms;
      } else if (o.k === "seesaw") {
        o.th = o.amp * Math.sin(t * o.w + o.ph);
        var dth = o.amp * o.w * Math.cos(t * o.w + o.ph);
        var sx = Math.sin(o.th), su = Math.cos(o.th), sh = o.len * 0.5;
        p = prim(o, 0);
        p.t = "seg";
        p.ax = o.x - sx * sh; p.au = o.u - su * sh;
        p.bx = o.x + sx * sh; p.bu = o.u + su * sh;
        p.half = 0.3; p.y0 = 0.12; p.y1 = 0.72; p.e = 0.32;
        p.om = -dth; p.hx0 = o.x; p.hu0 = o.u; p.hvx = 0; p.hvu = 0;
        n = 1;
      } else if (o.k === "door") {
        var cyc = (t * o.w + o.ph) % 6.2831853;
        o.th = 0.75 + 0.68 * Math.sin(cyc);           // 0.07(거의 닫힘)~1.43(거의 열림)
        var dth2 = 0.68 * o.w * Math.cos(cyc);
        var ddx = Math.sin(o.th), ddu = Math.cos(o.th) * o.side;
        p = prim(o, 0);
        p.t = "seg";
        p.ax = o.x; p.au = o.pu;
        p.bx = o.x + ddx * o.len; p.bu = o.pu + ddu * o.len;
        p.half = 0.22; p.y0 = 0.1; p.y1 = 1.2; p.e = 0.28;
        p.om = -dth2 * o.side; p.hx0 = o.x; p.hu0 = o.pu; p.hvx = 0; p.hvu = 0;
        n = 1;
      } else if (o.k === "gate") {
        o.g = clamp(o.amp * Math.sin(t * o.w + o.ph), -HW + o.half + 0.1, HW - o.half - 0.1);
        o.gv = o.amp * o.w * Math.cos(t * o.w + o.ph);
        var gl = o.g - o.half, gr = o.g + o.half;
        p = prim(o, 0);
        p.t = "seg"; p.ax = o.x; p.au = -HW; p.bx = o.x; p.bu = gl;
        p.half = 0.22; p.y0 = 0; p.y1 = 1.25; p.e = 0.28; p.om = 0; p.hx0 = o.x; p.hu0 = gl; p.hvx = 0; p.hvu = o.gv;
        p = prim(o, 1);
        p.t = "seg"; p.ax = o.x; p.au = gr; p.bx = o.x; p.bu = HW;
        p.half = 0.22; p.y0 = 0; p.y1 = 1.25; p.e = 0.28; p.om = 0; p.hx0 = o.x; p.hu0 = gr; p.hvx = 0; p.hvu = o.gv;
        n = 2;
      } else if (o.k === "block") {
        o.curU = o.u + Math.sin(t * o.spd + o.ph) * o.amp;
        var bv = o.amp * o.spd * Math.cos(t * o.spd + o.ph);
        p = prim(o, 0);
        p.t = "seg"; p.ax = o.x; p.au = o.curU - o.w * 0.5; p.bx = o.x; p.bu = o.curU + o.w * 0.5;
        p.half = 0.55; p.y0 = 0; p.y1 = 1.15; p.e = 0.4; p.om = 0; p.hx0 = o.x; p.hu0 = o.curU; p.hvx = 0; p.hvu = bv;
        n = 1;
      } else if (o.k === "roller") {
        o.curU = o.u + Math.sin(t * o.spd + o.ph) * o.amp;
        o.curV = o.amp * o.spd * Math.cos(t * o.spd + o.ph);
        p = prim(o, 0);
        p.t = "cir"; p.cx = o.x; p.cu = o.curU; p.cr = o.r;
        p.y0 = 0; p.y1 = o.r * 2; p.e = 0.5; p.om = 0; p.hx0 = o.x; p.hu0 = o.curU; p.hvx = 0; p.hvu = o.curV;
        n = 1;
      } else if (o.k === "press") {
        var c2 = (t * o.w + o.ph) % 1;
        var py = c2 < 0.15 ? 2.6 * (1 - c2 / 0.15) + 0.05
          : c2 < 0.26 ? 0.05
            : 0.05 + 2.6 * ((c2 - 0.26) / 0.74);
        o.plateY = py;
        p = prim(o, 0);
        p.t = "seg"; p.ax = o.x; p.au = -o.halfW; p.bx = o.x; p.bu = o.halfW;
        p.half = 0.2; p.y0 = py; p.y1 = py + 0.5; p.e = 0.28; p.om = 0; p.hx0 = o.x; p.hu0 = 0; p.hvx = 0; p.hvu = 0;
        n = 1;
      } else if (o.k === "wall") {
        p = prim(o, 0);
        p.t = "seg"; p.ax = o.x1; p.au = o.u1; p.bx = o.x2; p.bu = o.u2;
        p.half = o.th * 0.5; p.y0 = 0; p.y1 = o.ht; p.e = 0.30; p.om = 0; p.hx0 = 0; p.hu0 = 0; p.hvx = 0; p.hvu = 0;
        n = 1;
      } else if (o.k === "hump") {
        o.bob = Math.sin(t * 2.4 + o.ph) * 0.09;
      }
      o.pn = n;
    }
  }

  // 구간(점 P0→P1)과 장애물 선분 Q 사이 최근접점 (Ericson)
  var SW = { t: 0, s: 0, px: 0, pu: 0, qx: 0, qu: 0, dist: 0 };
  function segSeg(ax, au, bx, bu, cx, cu, dx, du) {
    var ex = bx - ax, eu = bu - au, fx = dx - cx, fu = du - cu;
    var wx = ax - cx, wu = au - cu;
    var a = ex * ex + eu * eu, b = ex * fx + eu * fu, c = fx * fx + fu * fu;
    var d = ex * wx + eu * wu, e = fx * wx + fu * wu;
    var D = a * c - b * b, sN, sD = D, tN, tD = D, EPS = 1e-9;
    if (D < EPS) { sN = 0; sD = 1; tN = e; tD = c; }
    else {
      sN = b * e - c * d; tN = a * e - b * d;
      if (sN < 0) { sN = 0; tN = e; tD = c; }
      else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
    }
    if (tN < 0) { tN = 0; if (-d < 0) sN = 0; else if (-d > a) sN = sD; else { sN = -d; sD = a; } }
    else if (tN > tD) { tN = tD; if ((-d + b) < 0) sN = 0; else if ((-d + b) > a) sN = sD; else { sN = (-d + b); sD = a; } }
    var tt = Math.abs(sN) < EPS ? 0 : sN / sD;
    var ss = Math.abs(tN) < EPS ? 0 : tN / tD;
    SW.t = tt; SW.s = ss;
    SW.px = ax + ex * tt; SW.pu = au + eu * tt;
    SW.qx = cx + fx * ss; SW.qu = cu + fu * ss;
    var ddx = SW.px - SW.qx, ddu = SW.pu - SW.qu;
    SW.dist = Math.sqrt(ddx * ddx + ddu * ddu);
    return SW;
  }

  // 공 경로(스윕)와 장애물 하나의 접촉 검사. 접촉하면 {depth, px, pu, nx, nu, minD, hitT} 반환
  function sweepPrim(B, p, x0, u0, x1, u1, h0, h1) {
    var px, pu, qx, qu, dist, tt;
    if (p.t === "cir") {
      var ex = x1 - x0, eu = u1 - u0, ll = ex * ex + eu * eu;
      tt = ll < 1e-9 ? 0 : ((p.cx - x0) * ex + (p.cu - u0) * eu) / ll;
      if (tt < 0) tt = 0; else if (tt > 1) tt = 1;
      px = x0 + ex * tt; pu = u0 + eu * tt;
      qx = p.cx; qu = p.cu;
      var ddx = px - qx, ddu = pu - qu;
      dist = Math.sqrt(ddx * ddx + ddu * ddu);
      var minDc = B.R + p.cr;
      if (dist >= minDc) return null;
      var hAt = h0 + (h1 - h0) * tt;
      if (hAt >= p.y1 || hAt + 2 * B.R <= p.y0) return null;
      var nxc, nuc;
      if (dist < 1e-3) {
        var vl = Math.sqrt(B.vs * B.vs + B.vu * B.vu) || 1;
        nxc = -B.vs / vl; nuc = -B.vu / vl;
      } else { nxc = ddx / dist; nuc = ddu / dist; }
      return { depth: minDc - dist, px: px, pu: pu, nx: nxc, nu: nuc, minD: minDc, hitT: tt };
    }
    var r = segSeg(x0, u0, x1, u1, p.ax, p.au, p.bx, p.bu);
    px = r.px; pu = r.pu; qx = r.qx; qu = r.qu; dist = r.dist; tt = r.t;
    var minD = B.R + p.half;
    if (dist >= minD) return null;
    var hAt2 = h0 + (h1 - h0) * tt;
    if (hAt2 >= p.y1 || hAt2 + 2 * B.R <= p.y0) return null;
    var nx, nu;
    if (dist < 1e-3) {
      var vl2 = Math.sqrt(B.vs * B.vs + B.vu * B.vu) || 1;
      nx = -B.vs / vl2; nu = -B.vu / vl2;
    } else { nx = (px - qx) / dist; nu = (pu - qu) / dist; }
    return { depth: minD - dist, px: px, pu: pu, nx: nx, nu: nu, minD: minD, hitT: tt };
  }

  function applyHit(B, p, hit) {
    var vx = B.vs, vu = B.vu;
    var hxv = p.hvx, huv = p.hvu;
    if (p.om) {
      hxv = p.om * -(hit.pu - p.hu0);
      huv = p.om * (hit.px - p.hx0);
    }
    var rvx = vx - hxv, rvu = vu - huv;
    var vn = rvx * hit.nx + rvu * hit.nu;
    if (vn < 0) {
      var j = -(1 + p.e) * vn;
      vx += j * hit.nx; vu += j * hit.nu;
      // 접선 마찰(살짝만: 관통 대신 스치며 방향이 꺾이게)
      var tx = -hit.nu, tu = hit.nx;
      var vt = (vx - hxv) * tx + (vu - huv) * tu;
      vx -= vt * 0.12 * tx; vu -= vt * 0.12 * tu;
    }
    B.vs = clamp(vx, -4.5, 40);
    B.vu = clamp(vu, -16, 16);
  }

  // 연속 충돌(스윕): 한 서브스텝 이동 경로 전체에서 가장 깊은 접촉을 찾아 그 자리에서 반발시킨다
  function collideObs(B, x0, u0, h0) {
    var L = trackLen;
    for (var iter = 0; iter < 4; iter++) {
      var x1 = B.s * L, u1 = B.u, h1 = B.h;
      var best = null, bestP = null, bestO = null;
      for (var i = 0; i < sim.obs.length; i++) {
        var o = sim.obs[i];
        if (!o.pn) continue;
        if (x1 < o.xMin || x1 > o.xMax) continue;
        for (var j = 0; j < o.pn; j++) {
          var p = o.pr[j];
          var hit = sweepPrim(B, p, x0, u0, x1, u1, h0, h1);
          if (hit && (!best || hit.depth > best.depth)) { best = hit; bestP = p; bestO = o; }
        }
      }
      if (!best) return;
      applyHit(B, bestP, best);
      B.s = (best.px + best.nx * best.minD) / L;
      B.u = best.pu + best.nu * best.minD;
      if (B.s < 0.0006) B.s = 0.0006;
      hitKind(B, bestO);
      // 접촉 지점부터 남은 이동은 버리고(위치 고정), 다음 서브스텝이 새 속도로 이어 간다
      x0 = B.s * L; u0 = B.u; h0 = B.h;
    }
  }

  function hitKind(B, o) {
    var k = "wall";
    if (o.k === "pin") k = "pin";
    else if (o.k === "hammer") k = "hammer";
    else if (o.k === "rotor") k = "rotor";
    else if (o.k === "seesaw") k = "seesaw";
    else if (o.k === "door") k = "door";
    else if (o.k === "gate") k = "gate";
    else if (o.k === "block") k = "block";
    else if (o.k === "roller") k = "roller";
    else if (o.k === "press") k = "press";
    else if (o.k === "wall") k = "wall";
    noteHit(B, k);
  }

  // 바닥 트리거: 둔덕·램프·계단 턱 (지나가는 순간 위로 튀어 오른다)
  function triggers(B, x0, u0, h0) {
    var t = sim.t, x1 = B.s * trackLen;
    for (var i = 0; i < sim.trig.length; i++) {
      var o = sim.trig[i];
      if ((x0 - o.x) * (x1 - o.x) > 0) continue;
      if (o.k === "hump") {
        if (B.h < 0.45 && t - (B.lastHump || -9) > 0.4) {
          B.lastHump = t; B.vh = 5.3 + rand() * 1.5; B.vu += (rand() - 0.5) * 4.4;
          noteHit(B, "hump");
        }
      } else if (o.k === "ramp") {
        if (B.h < 0.5 && Math.abs(B.u - o.u) < o.w * 0.5 && t - (B.lastJump || -9) > 0.6) {
          B.lastJump = t; B.vh = 8.4 + rand() * 1.2;
          noteHit(B, "jump");
        }
      } else if (o.k === "step") {
        if (B.h < 0.4 && B.u > o.u0 && B.u < o.u1 && t - (B.lastStep || -9) > 0.35) {
          B.lastStep = t; B.vh = 2.9 + rand() * 0.9; B.vu += o.dir * 2.6;
          noteHit(B, "step");
        }
      }
    }
  }

  // ---------------------------------------------------------------- 물리
  function stepSim(dt) {
    sim.t += dt;
    var t = sim.t, L = trackLen;
    updateObs(t);

    if (!sim.started) return;

    var balls = sim.balls, i;
    for (i = 0; i < balls.length; i++) {
      var B = balls[i];
      if (B.done) continue;
      var f = sampleFrame(B.s);
      // 경사면 중력 가속 + 기본 구름 추진력
      var slopeAcc = -f.t.y * 30 + 7.6;
      B.vs += slopeAcc * dt;
      B.vs *= Math.pow(0.96, dt); // 공기 저항
      if (B.vs < 12) B.vs += 24 * dt;
      if (B.vs > 32) B.vs = 32;

      // 커브 원심력 (코너 바깥쪽으로 밀림)
      B.vu -= f.curv * B.vs * B.vs * 0.13 * dt;
      B.vu *= Math.pow(0.92, dt);
      if (B.vu > 13) B.vu = 13; else if (B.vu < -13) B.vu = -13;

      // 수직(점프) 중력
      if (B.h > 0 || B.vh !== 0) {
        B.vh -= 24 * dt;
        B.h += B.vh * dt;
        if (B.h <= 0) { B.h = 0; B.vh = B.vh < -2 ? -B.vh * 0.22 : 0; }
      }

      var x0 = B.s * L, u0 = B.u, h0 = B.h;
      B.s += (B.vs * dt) / L;
      B.u += B.vu * dt;
      if (B.s < 0.0006) { B.s = 0.0006; if (B.vs < 0) B.vs = 0; }

      // 사이드 레일 바운스
      var lim = HW - B.R;
      if (B.u < -lim) { B.u = -lim; if (B.vu < 0) B.vu = -B.vu * 0.45 + 0.35; }
      if (B.u > lim) { B.u = lim; if (B.vu > 0) B.vu = -B.vu * 0.45 - 0.35; }

      collideObs(B, x0, u0, h0);
      triggers(B, x0, u0, h0);

      // 정체 탈출: 오래 한 자리에 있으면 벽 반대쪽으로 흔들어 다시 굴러가게 (위치 이동 없음)
      B.progT += dt;
      if (B.progT > 1.2) {
        if (B.s - B.progS < 1.8 / L) {
          B.stuckN = (B.stuckN || 0) + 1;
          var roomL = B.u + (HW - B.R), roomR = (HW - B.R) - B.u;
          var escDir = roomR > roomL ? 1 : -1;
          if (B.stuckN % 2 === 0) escDir = -escDir;
          B.vs = Math.max(B.vs, 10 + Math.min(7, B.stuckN * 1.6));
          B.vu = escDir * (5.5 + Math.min(7, B.stuckN * 2));
          if (B.stuckN > 3) B.vh = Math.max(B.vh, 3.4);
        } else { B.stuckN = 0; }
        B.progS = B.s; B.progT = 0;
      }

      if (B.s >= FIN_S) {
        B.done = true; B.place = sim.finished.length + 1; B.time = t;
        sim.finished.push(B.who);
      }
    }

    // 공끼리 충돌 (가벼운 탄성 + 위치 분리)
    for (var a = 0; a < balls.length; a++) {
      var A = balls[a]; if (A.done) continue;
      for (var b = a + 1; b < balls.length; b++) {
        var C = balls[b]; if (C.done) continue;
        var dx = (A.s - C.s) * L;
        var minD0 = A.R + C.R;
        if (dx > minD0 || dx < -minD0) continue;
        var du = A.u - C.u, dh = A.h - C.h;
        var dist = Math.sqrt(dx * dx + du * du + dh * dh);
        if (dist >= minD0 || dist < 1e-5) continue;
        var nx = dx / dist, nu = du / dist, nh = dh / dist;
        var ov = (minD0 - dist) * 0.5;
        A.s += (nx * ov) / L; C.s -= (nx * ov) / L;
        A.u += nu * ov; C.u -= nu * ov;
        var rel = (A.vs - C.vs) * nx + (A.vu - C.vu) * nu + (A.vh - C.vh) * nh;
        if (rel < 0) {
          var j = -rel * 0.78;
          A.vs += j * nx; C.vs -= j * nx;
          A.vu += j * nu; C.vu -= j * nu;
          A.vh += j * nh * 0.6; C.vh -= j * nh * 0.6;
        }
      }
    }
  }

  function standings() {
    var live = sim.balls.filter(function (B) { return !B.done; }).sort(function (a, b) { return b.s - a.s; });
    return sim.finished.concat(live.map(function (B) { return B.who; }));
  }

  // ---------------------------------------------------------------- 카메라: 코너에서도 트랙과 장애물이 한눈에
  // 카메라와 목표 사이가 트랙/레일에 가려지는지 검사 (가까운 구간만 훑어서 저비용)
  function rayBlocked(a, b, sFrom, sTo) {
    var i0 = Math.max(0, Math.floor((sFrom - 0.014) * SAMPLES));
    var i1 = Math.min(SAMPLES, Math.ceil((sTo + 0.014) * SAMPLES));
    for (var t = 0.16; t <= 0.84; t += 0.0425) {
      var px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t, pz = a.z + (b.z - a.z) * t;
      for (var i = i0; i <= i1; i++) {
        var fr = frames[i];
        var dx = px - fr.p.x, dy = py - fr.p.y, dz = pz - fr.p.z;
        var along = dx * fr.t.x + dy * fr.t.y + dz * fr.t.z;
        if (along > 1.6 || along < -1.6) continue;
        var lat = dx * fr.r.x + dy * fr.r.y + dz * fr.r.z;
        if (Math.abs(lat) > HW + 0.6) continue;
        var up = dx * fr.u.x + dy * fr.u.y + dz * fr.u.z;
        if (up < 1.7) return true;
      }
    }
    return false;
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
      var o = om.o, m = om.mesh, ex = om.extra;
      if (!ex) return;
      if (o.k === "hammer" || o.k === "rotor") {
        m.quaternion.copy(ex.q); m.rotateZ(o.ang || 0);
      } else if (o.k === "seesaw" || o.k === "door") {
        m.quaternion.copy(ex.q); m.rotateZ(o.th || 0);
      } else if (o.k === "block") {
        m.position.copy(ex.base).addScaledVector(ex.f.r, (o.curU || 0) - o.u);
      } else if (o.k === "roller") {
        m.position.copy(ex.base).addScaledVector(ex.f.r, (o.curU || 0) - o.u);
        m.rotateY(((o.curV || 0) * dt) / o.r);
      } else if (o.k === "press") {
        ex.plate.position.z = (o.plateY || 2.6) * 1.0 + 0.21;
        ex.plate.position.y = 0;
      } else if (o.k === "gate") {
        var gl = o.g - o.half, gr = o.g + o.half;
        var wA = Math.max(0.001, gl + HW), wB = Math.max(0.001, HW - gr);
        var barA = ex.bars[0], barB = ex.bars[1];
        barA.scale.x = wA; barA.position.set(-HW + wA / 2, 0, 0.5);
        barB.scale.x = wB; barB.position.set(gr + wB / 2, 0, 0.5);
      } else if (o.k === "hump") {
        m.position.set(ex.base.x, ex.base.y + (o.bob || 0), ex.base.z);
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
        var airScale = B.h > 0.05 ? 0.35 : 1;
        bm.mesh.rotateOnWorldAxis(f.r, -((B.vs * dt) / B.R) * airScale);
        if (Math.abs(B.vu) > 0.05) bm.mesh.rotateOnWorldAxis(f.t, ((B.vu * dt) / B.R) * airScale);
      }
    });

    // ---- 드론 카메라: 더 멀리·더 높이, 선두~중위권 무리가 한 화면에
    var live = sim.balls.filter(function (B) { return !B.done; });
    var focusS = START_S, focusU = 0, focusSpd = 0, hasFocus = false, zoom = 0;
    if (live.length) {
      var lead = live.reduce(function (p, q) { return q.s > p.s ? q : p; });
      var tail = live.reduce(function (p, q) { return q.s < p.s ? q : p; });
      var packU = 0, packN = 0;
      live.forEach(function (B) { if (B.s > lead.s - 9 / trackLen) { packU += B.u; packN++; } });
      var spread = Math.max(0, (lead.s - tail.s) * trackLen);
      // 무리가 벌어질수록 드론이 더 뒤·더 위로 물러나 한 화면에 더 많이 담는다
      zoom = clamp((spread - 45) / 220, 0, live.length >= 16 ? 1 : 0.72);
      if (!camBiasT || sim.t - camBiasT > 0.5) {
        camBiasT = sim.t;
        var bestC = -1e9, bestD = 0;
        [0, 15, 30, 45, 60].forEach(function (d) {
          if (d > spread) return;
          var f0 = lead.s - d / trackLen, c = 0;
          live.forEach(function (B) { if (B.s >= f0 - 25 / trackLen && B.s <= f0 + 17 / trackLen) c++; });
          var score = c - d * 0.02;   // 선두를 너무 오래 놓치지 않게 약한 벌점
          if (score > bestC) { bestC = score; bestD = d; }
        });
        camBiasTarget = bestD;
      }
      var dcam = camBiasTarget - camBias;
      camBias += (dcam > 0 ? 1 : -1) * Math.min(Math.abs(dcam), 26 * Math.min(dt, 0.05));
      var focusB = (mode === "last" && sim.finished.length > 0) ? tail : lead;
      if (mode === "last" && sim.finished.length > 0) focusS = tail.s;
      else {
        var bs = lead.s - camBias / trackLen;
        // 벌어졌을 때는 무리 가운데 쪽으로: 뒤쪽 공까지 화면에 남는다
        var medArr = live.map(function (B) { return B.s; }).sort(function (a, b) { return a - b; });
        var medS = medArr[Math.floor(medArr.length / 2)];
        focusS = bs + (medS - bs) * (0.8 * zoom);
      }
      // 시점 중심 근처 공들의 평균 좌우 위치로 좌우 조준
      var nu = 0, su = 0;
      live.forEach(function (B) { if (Math.abs(B.s - focusS) < 16 / trackLen) { su += B.u; nu++; } });
      focusU = nu ? su / nu : (packN ? packU / packN : focusB.u);
      focusSpd = focusB.vs;
      hasFocus = true;
    } else {
      focusS = FIN_S - 0.006;
      focusU = 0;
    }

    var curve = curveAhead(focusS, 34);
    var tight = Math.min(1, curve.a / 0.011);
    var sideSign = curve.m > 0.0015 ? -1 : curve.m < -0.0015 ? 1 : 0; // 휘는 쪽(안쪽)의 반대 = 바깥
    var idle = phase === "idle";
    var ending = !live.length;
    // 더 멀리서: 뒤로 23~31유닛(무리가 벌어지면 최대 48), 위로 13.5~19.5유닛(최대 27)
    var backDist = ending ? 17 : idle ? 26 : (23 + 8 * tight) * (1 + 0.5 * zoom);
    var height = ending ? 9.5 : idle ? 13.5 : (13.5 + 6 * tight) * (1 + 0.36 * zoom);
    var lookAhead = ending ? 8 : idle ? 24 : (14 + 6 * tight) * (1 + 0.26 * zoom);
    var sideOut = idle || ending ? 0 : sideSign * (3.0 + 2.4 * tight);

    camDbg.dist = backDist; camDbg.height = height; camDbg.zoom = zoom;

    var backS = clamp(focusS - backDist / trackLen, 0, 1);
    var lookS = clamp(focusS + lookAhead / trackLen, 0, 1);
    var bf = sampleFrame(backS), lf = sampleFrame(lookS);

    var targetPos = bf.p.clone().addScaledVector(bf.u, height).addScaledVector(bf.r, sideOut + focusU * 0.25);
    var targetLook = lf.p.clone().addScaledVector(lf.u, ending ? 0.9 : 1.4).addScaledVector(lf.r, focusU * 0.4);

    // 시야가 트랙/레일에 가리면 드론을 위로 올려서 내려다본다
    if (!idle) {
      for (var it = 0; it < 5 && rayBlocked(targetPos, targetLook, backS, lookS); it++) {
        targetPos.addScaledVector(bf.u, 3.0);
      }
    }

    if (!camPos || !camReady) { camPos = targetPos.clone(); camLook = targetLook.clone(); camReady = true; }
    var kp = 1 - Math.exp(-7.5 * Math.min(dt, 0.05));
    var kl = 1 - Math.exp(-10 * Math.min(dt, 0.05));
    camPos.lerp(targetPos, kp);
    camLook.lerp(targetLook, kl);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    var wantFov = (idle ? 58 : 60) + (hasFocus ? Math.min(6, focusSpd * 0.28) : 0) + (tight > 0.5 ? 3 : 0);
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

    // 화면에 보이는 공들의 원(중심·반지름 px) — 이름표가 공을 가리지 않게 하는 데 쓴다
    var v = new THREE.Vector3(), vu = new THREE.Vector3();
    var camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    var circles = [];
    ballMeshes.forEach(function (bm) {
      var B = bm.B;
      if (B.done) return;
      v.copy(bm.mesh.position).project(camera);
      if (v.z > 1) return;
      var cx = (v.x + 1) * 0.5 * cssW, cy = (1 - v.y) * 0.5 * cssH;
      vu.copy(bm.mesh.position).addScaledVector(camUp, B.R).project(camera);
      var rpx = Math.max(1, Math.abs(vu.y - v.y) * 0.5 * cssH);
      circles.push({ who: B.who, x: cx, y: cy, r: rpx });
    });
    function hitsBall(x0, y0, x1, y1, c) {
      var nx = Math.max(x0, Math.min(c.x, x1)), ny = Math.max(y0, Math.min(c.y, y1));
      var dx = c.x - nx, dy = c.y - ny;
      return dx * dx + dy * dy < c.r * c.r;
    }

    // 이름표: 흰 배경 없이 얇은 외곽선만, 공 윗면에서 살짝 위에 작게. 공이나 다른 이름표를 가리면 건너뛴다
    ctx.font = "800 11px Pretendard Variable,Pretendard,sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    var placed = [];
    s.forEach(function (w) {
      if (!show[w]) return;
      var bm = null;
      for (var i = 0; i < ballMeshes.length; i++) if (ballMeshes[i].B.who === w && !ballMeshes[i].B.done) { bm = ballMeshes[i]; break; }
      if (!bm) return;
      var B = bm.B, c = null;
      for (var j = 0; j < circles.length; j++) if (circles[j].who === w) { c = circles[j]; break; }
      if (!c) return;
      var m = ctx.measureText(B.name), tw = m.width;
      var asc = m.actualBoundingBoxAscent || 9, desc = m.actualBoundingBoxDescent || 2;
      var bx = c.x, by = c.y - c.r - 3 - desc;   // 공 윗면에서 3px 위
      var x0 = bx - tw / 2 - 2, x1 = bx + tw / 2 + 2, y0 = by - asc - 2, y1 = by + desc + 1;
      if (x1 < 0 || x0 > cssW || y1 < 0 || y0 > cssH) return;
      for (var k = 0; k < circles.length; k++) if (hitsBall(x0, y0, x1, y1, circles[k])) return;
      for (var q = 0; q < placed.length; q++) {
        var p = placed[q];
        if (x0 < p.x1 && x1 > p.x0 && y0 < p.y1 && y1 > p.y0) return;
      }
      placed.push({ x0: x0, y0: y0, x1: x1, y1: y1 });
      ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(15,23,42,0.82)";
      ctx.shadowColor = "rgba(15,23,42,0.28)"; ctx.shadowBlur = 2; ctx.shadowOffsetY = 1;
      ctx.strokeText(B.name, bx, by);
      ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = B.col; ctx.fillText(B.name, bx, by);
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
    decided = null; finCount = 0; confetti = []; camPos = null; camLook = null; camReady = false;
    camBias = 0; camBiasTarget = 0; camBiasT = 0;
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

  // 검증용 내부 상태 노출 (화면·동작에는 영향 없음)
  window.__droneRace = {
    sim: function () { return sim; },
    phase: function () { return phase; },
    cam: function () { return { fov: camera ? camera.fov : 0, dist: camDbg.dist, height: camDbg.height, zoom: camDbg.zoom }; },
    stats: function () { return sim ? sim.hitCount : {}; },
    tracks: function () { return trackLen; }
  };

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
    scene.fog = new T.Fog("#eef3fa", 150, 430);
    camera = new T.PerspectiveCamera(60, cssW / Math.max(1, cssH), 0.3, 600);
    var hemi = new T.HemisphereLight(0xffffff, 0x9aa3b2, 0.95);
    var sun = new T.DirectionalLight(0xffffff, 1.8);
    sun.position.set(40, 80, 30);
    scene.add(hemi, sun);
    stage.classList.add("is3d");
    // GPU가 컨텍스트를 잃었다 되찾으면(메모리 압박) 배경·그림자를 다시 세팅하고 다시 그린다
    glc.addEventListener("webglcontextlost", function (e) { e.preventDefault(); }, false);
    glc.addEventListener("webglcontextrestored", function () {
      try {
        renderer.setClearColor("#eef3fa");
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.shadowMap.enabled = true;
        camReady = false; camPos = null; camLook = null;
        if (trackRoot) { scene.remove(trackRoot); disposeGeo(trackRoot, false); trackRoot = null; }
        MAT = {}; gateMesh = null;
        buildTrackGeometry();
        rebuildMeshes();
        fit(); wake(1500);
      } catch (err) {}
    }, false);
    buildSpline(T);
    buildTrackGeometry();
    fit();
    build();
    wake(1500);
  });
})();
