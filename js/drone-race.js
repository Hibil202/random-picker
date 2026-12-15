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
  var trackCurve = null, trackLen = 360, frames = [];
  var HW = 5.6; // 트랙 반폭
  var SAMPLES = 900;
  var START_S = 0.02, FIN_S = 0.978;
  var sim = null, phase = "idle", mode = "first", decided = null, finCount = 0;
  var gateMesh = null, obsMeshes = [], ballMeshes = [];
  var confetti = [], toastTimer = 0, lastToast = 0, rankStr = "", rankAt = 0;
  var camPos = null, camLook = null, camFov = 58, camReady = false;
  var running = false, quietUntil = 0, lastTs = 0, acc = 0;
  var STEP = 1 / 120;
  var DBG = /[?&]at=/.test(location.search);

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

    // 중간 게이트 아치들 (장애물 사이 빈 구간에만: 시각적 속도감)
    var archS = [0.078, 0.136, 0.180, 0.226, 0.280, 0.322, 0.368, 0.424, 0.490, 0.532, 0.582, 0.634, 0.686, 0.736, 0.786, 0.828, 0.880, 0.928];
    var archCols = ["#3182f6", "#7048e8", "#15c47e", "#fe9800", "#f04452", "#18a5a5", "#a234c7"];
    archS.forEach(function (gs, idx) {
      var gf = sampleFrame(gs);
      var arch = new T.Mesh(new T.TorusGeometry(HW + 0.3, 0.22, 8, 28, Math.PI), new T.MeshStandardMaterial({ color: archCols[idx % archCols.length], roughness: 0.3 }));
      arch.position.copy(gf.p);
      var bm = new T.Matrix4().makeBasis(gf.r, gf.u, gf.t);
      arch.quaternion.setFromRotationMatrix(bm);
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
      var off = 34 + rand() * 130;
      var drop = 42 + rand() * 70;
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

    scene.add(root);
  }

  // ---------------------------------------------------------------- 장애물 코스 설계
  // 순수 물리 장애물만: 진자 해머, 역회전 믹서, 슬라럼 쐐기, 슬라이딩 게이트, 분할 섬,
  // 핀볼 숲, 물결 둔덕, 점프 램프, 범퍼, 회전 스위퍼, 무빙 블록 (가속 발판 없음)
  function buildCourse() {
    var obs = [];
    var L = trackLen;
    function bumper(s, u, r) { obs.push({ k: "bumper", s: s, u: u, r: r || 0.7, sMin: s, sMax: s }); }
    function hammer(s, u, amp, arm, w) { obs.push({ k: "hammer", s: s, u: u, amp: amp, arm: arm, w: w, ph: rand() * 6.283, sMin: s, sMax: s }); }
    function mixer(s, u, len, w) { obs.push({ k: "mixer", s: s, u: u, len: len, w: w, ph: rand() * 6.283, sMin: s, sMax: s }); }
    function sweeper(s, u, len, w) { obs.push({ k: "sweeper", s: s, u: u, len: len, w: w, ph: rand() * 6.283, sMin: s, sMax: s }); }
    function block(s, u, w, amp, spd) { obs.push({ k: "block", s: s, u: u, w: w, amp: amp, spd: spd, ph: rand() * 6.283, sMin: s, sMax: s }); }
    function wall(s1, u1, s2, u2, ht, th, mi) {
      // 레일에 닿는 끝은 충돌용으로 1.4 유닛 띄워 막다른 주머니를 없앤다 (그림은 레일까지)
      var g1 = Math.abs(u1) > HW - 0.2 ? Math.sign(u1) * RR : u1;
      var g2 = Math.abs(u2) > HW - 0.2 ? Math.sign(u2) * RR : u2;
      obs.push({ k: "wall", s1: s1, u1: g1, s2: s2, u2: g2, x1: s1 * L, x2: s2 * L, ht: ht || 1.25, th: th || 0.42, mi: !!mi,
        vx1: s1 * L, vu1: u1, vx2: s2 * L, vu2: u2,
        sMin: Math.min(s1, s2), sMax: Math.max(s1, s2) });
    }
    function gate(s, half, amp, w) { obs.push({ k: "gate", s: s, half: half, amp: amp, w: w, ph: rand() * 6.283, sMin: s, sMax: s }); }
    function wave(s) { obs.push({ k: "wave", s: s, u: 0, ph: rand() * 6.283, sMin: s, sMax: s }); }
    function ramp(s, w) { obs.push({ k: "ramp", s: s, u: 0, w: w, sMin: s, sMax: s }); }

    var R = HW - 0.1;      // 벽이 레일에 닿는 끝 (시각용)
    var RR = HW - 1.4;     // 레일 쪽에 1.4 틈을 남긴 충돌용 끝

    // 1. 워밍업: 부드러운 범퍼 지그재그
    bumper(0.046, -2.9, 0.7); bumper(0.054, 0.9, 0.8); bumper(0.063, -1.5, 0.9);

    // 2. 슬라럼 쐐기: 벽 끝을 돌아 S자로
    wall(0.084, -R, 0.094, 0.9); wall(0.102, R, 0.112, -0.9); wall(0.120, -R, 0.130, 0.9);

    // 3. 진자 해머 3개
    hammer(0.143, -0.6, 0.92, 4.0, 1.5); hammer(0.157, 1.0, 0.95, 4.1, 1.9); hammer(0.170, -0.9, 0.85, 3.9, 2.2);

    // 4. 핀볼 숲
    [0.188, 0.197, 0.206].forEach(function (s, row) {
      var us = row === 1 ? [-2.4, 0, 2.4] : [-3.6, -1.2, 1.2, 3.6];
      us.forEach(function (u) { bumper(s, u, 0.55); });
    });

    // 5. 중앙 분할 섬: 두 레인으로 갈라졌다 합류 (입구는 둥근 코로 자연스럽게 갈라짐)
    bumper(0.2405, 0, 0.62);
    wall(0.2435, 0, 0.2605, 0, 1.15, 0.55, true);
    bumper(0.2635, 0, 0.62);
    bumper(0.2515, -3.1, 0.7); bumper(0.2535, 3.1, 0.7); bumper(0.2595, -2.2, 0.6); bumper(0.2575, 2.3, 0.6);

    // 6. 이중 역회전 믹서
    mixer(0.290, -2.9, 4.6, 2.6); mixer(0.304, 2.9, 4.6, -2.6);

    // 7. 물결 둔덕 + 점프 램프
    wave(0.332); wave(0.341); wave(0.350); ramp(0.359, 6.0);

    // 8. 왕복 슬라이딩 게이트 3개
    gate(0.372, 2.1, 2.4, 2.2); gate(0.398, 2.1, 2.4, 2.5);

    // 9. 슬라럼 쐐기 (반대 방향)
    wall(0.430, R, 0.439, -1.0); wall(0.446, -R, 0.455, 1.0); wall(0.462, R, 0.471, -1.0); wall(0.478, -R, 0.487, 0.6);

    // 10. 진자 해머 (엇박자 3개)
    hammer(0.498, 1.6, 0.75, 3.8, 1.7); hammer(0.512, -1.6, 0.75, 3.8, 1.7); hammer(0.526, 0, 0.95, 4.2, 2.4);

    // 11. 좁아지는 핀 복도
    wall(0.545, -R, 0.575, -R + 0.9, 1.0, 0.45); wall(0.545, R, 0.575, R - 0.9, 1.0, 0.45);
    bumper(0.552, 0, 0.85); bumper(0.560, -2.2, 0.6); bumper(0.560, 2.2, 0.6); bumper(0.568, 0, 0.85);

    // 12. 스위퍼 + 믹서 콤보
    sweeper(0.594, 0, 6.4, 2.4); mixer(0.610, -2.7, 4.2, 2.8); mixer(0.620, 2.7, 4.2, -2.8);

    // 13. 연속 점프 구간
    ramp(0.644, 6.0); wave(0.656); ramp(0.668, 5.4);

    // 14. 게이트 + 무빙 블록
    gate(0.690, 2.1, 2.4, 2.3); block(0.712, 0, 2.6, 3.2, 1.9); gate(0.730, 2.1, 2.4, 2.6);

    // 15. 두 번째 분할 섬 (레인 안에 핀)
    bumper(0.7495, 0, 0.62);
    wall(0.7525, 0, 0.7695, 0, 1.15, 0.55, true);
    bumper(0.7725, 0, 0.62);
    bumper(0.758, -2.9, 0.55); bumper(0.762, -1.6, 0.5); bumper(0.758, 2.9, 0.55); bumper(0.762, 1.6, 0.5);

    // 16. 해머 게이트
    hammer(0.793, 0, 1.0, 4.3, 1.4); bumper(0.806, -3.4, 0.7); bumper(0.806, 3.4, 0.7); hammer(0.816, 0, 0.9, 4.2, 2.0);

    // 17. 믹서 + 쐐기 + 믹서
    mixer(0.838, -2.6, 4.2, 3.0); wall(0.850, -R, 0.859, 0.2); mixer(0.868, 2.6, 4.2, -3.0);

    // 18. 핀볼 숲 2
    [0.893, 0.902, 0.911].forEach(function (s, row) {
      var us = row === 1 ? [-3.0, -0.6, 1.8, 4.2] : [-4.2, -1.8, 0.6, 3.0];
      us.forEach(function (u) { bumper(s, u, 0.5); });
    });
    bumper(0.919, 0, 0.8);

    // 19. 결승 직전 해머 게이트
    hammer(0.937, 0.8, 0.9, 4.2, 2.0); hammer(0.948, -0.8, 0.9, 4.2, 2.0);
    wave(0.958); bumper(0.965, -2.6, 0.7); bumper(0.965, 2.6, 0.7);

    return obs;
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

    return { balls: balls, obs: buildCourse(), finished: [], started: false, t: 0, hits: [] };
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

  function basis(f, x, y) {
    var z = new THREE.Vector3().crossVectors(x, y).normalize();
    return new THREE.Matrix4().makeBasis(x, y, z);
  }  // eslint-disable-line no-unused-vars

  function rebuildMeshes() {
    if (!THREE || !scene || !sim) return;
    var T = THREE, M = mats();
    obsMeshes.forEach(function (o) { scene.remove(o.mesh); });
    ballMeshes.forEach(function (o) { scene.remove(o.mesh); });
    obsMeshes = []; ballMeshes = [];

    sim.obs.forEach(function (o) {
      var f = sampleFrame(o.s != null ? o.s : (o.s1 + o.s2) / 2);
      var mesh = null, extra = null;

      if (o.k === "bumper") {
        mesh = new T.Mesh(new T.CylinderGeometry(o.r, o.r * 1.02, 1.5, o.r < 0.6 ? 14 : 24), M.bumper);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.75);
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.r, f.u, f.t));
        mesh.castShadow = true;

      } else if (o.k === "hammer") {
        var pivotY = o.arm + 1.4;
        mesh = new T.Group();
        var arm = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, o.arm, 10), M.hammerArm);
        arm.position.y = -o.arm / 2;
        var head = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 1.25, 20), M.hammerHead);
        head.rotation.z = Math.PI / 2;
        head.position.y = -o.arm;
        var cap = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 0.16, 16), M.hub);
        cap.rotation.z = Math.PI / 2; cap.position.set(0.66, -o.arm, 0);
        var cap2 = cap.clone(); cap2.position.x = -0.66;
        var mount = new T.Mesh(new T.BoxGeometry(0.5, 0.5, 1.6), M.hub);
        mount.position.y = 0.1;
        mesh.add(arm, head, cap, cap2, mount);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, pivotY);
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.r, f.u, f.t));
        extra = { baseQ: mesh.quaternion.clone(), pivotY: pivotY };

      } else if (o.k === "mixer" || o.k === "sweeper") {
        mesh = new T.Group();
        var hub = new T.Mesh(new T.CylinderGeometry(o.k === "mixer" ? 0.42 : 0.5, o.k === "mixer" ? 0.42 : 0.5, 1.9, 16), M.hub);
        var bar = new T.Mesh(new T.BoxGeometry(o.len, 0.45, 0.5), o.k === "mixer" ? (o.w > 0 ? M.barA : M.barB) : M.barA);
        bar.position.y = 0.5;
        var tipA = new T.Mesh(new T.BoxGeometry(0.5, 0.62, 0.66), M.block);
        tipA.position.set(o.len / 2 - 0.2, 0.5, 0);
        var tipB = tipA.clone(); tipB.position.x = -(o.len / 2 - 0.2);
        mesh.add(hub, bar, tipA, tipB);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.35);
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.r, f.u, f.t));
        extra = { baseQ: mesh.quaternion.clone() };

      } else if (o.k === "block") {
        mesh = new T.Mesh(new T.BoxGeometry(o.w, 1.1, 1.2), M.block);
        mesh.position.copy(f.p).addScaledVector(f.r, o.u).addScaledVector(f.u, 0.55);
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.r, f.u, f.t));
        mesh.castShadow = true;
        extra = { f: f };

      } else if (o.k === "gate") {
        mesh = new T.Group();
        var g1 = new T.Mesh(new T.BoxGeometry(1, 1.15, 0.42), M.gate);
        var g2 = new T.Mesh(new T.BoxGeometry(1, 1.15, 0.42), M.gate);
        mesh.add(g1, g2);
        mesh.position.copy(f.p);
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.r, f.u, f.t));
        extra = { f: f, bars: [g1, g2] };

      } else if (o.k === "wave") {
        var geo = new T.CylinderGeometry(0.62, 0.62, HW * 2, 18, 1, false, 0, Math.PI * 2);
        mesh = new T.Mesh(geo, M.wave);
        mesh.position.copy(f.p).addScaledVector(f.u, 0.12);
        // 원기둥 축(Y)을 트랙 가로(r) 방향으로
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.t, f.r, f.u.clone().multiplyScalar(-1)));
        extra = { baseY: 0.12 };

      } else if (o.k === "ramp") {
        mesh = new T.Mesh(new T.BoxGeometry(o.w, 0.42, 2.6), M.ramp);
        mesh.position.copy(f.p).addScaledVector(f.u, 0.22);
        mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.r, f.u, f.t));
        mesh.rotateX(-0.3);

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
          wm.quaternion.setFromRotationMatrix(basis(wf, dir, wf.u));
          wm.castShadow = true;
          scene.add(wm);
          obsMeshes.push({ o: o, mesh: wm });
        }
        return;
      }

      scene.add(mesh);
      obsMeshes.push({ o: o, mesh: mesh, extra: extra });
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
    if (sim.hits.length < 4) sim.hits.push({ k: kind, who: B.who });
  }

  function collideSeg(B, x1, u1, x2, u2, th, kind) {
    var px = B.s * trackLen, pu = B.u;
    var ex = x2 - x1, eu = u2 - u1, L2 = ex * ex + eu * eu;
    if (L2 < 1e-6) return false;
    var t = ((px - x1) * ex + (pu - u1) * eu) / L2;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    var cx = x1 + ex * t, cu = u1 + eu * t;
    var dx = px - cx, du = pu - cu;
    var dist = Math.sqrt(dx * dx + du * du);
    var minD = B.R + th * 0.5;
    if (dist > minD) return false;
    var nx, nu;
    if (dist < 1e-4) { var nl = Math.sqrt(L2); nx = -eu / nl; nu = ex / nl; dist = 0; }
    else { nx = dx / dist; nu = du / dist; }
    var push = minD - dist;
    B.s += (nx * push) / trackLen;
    B.u += nu * push;
    var vn = B.vs * nx + B.vu * nu;
    if (vn < 0) { var j = -vn * 1.4; B.vs += j * nx; B.vu += j * nu; }
    if (kind) noteHit(B, kind);
    return true;
  }

  // 회전 날개: hub 중심, dir 방향 막대, w = 각속도(rad/s)
  function collideBar(B, hx, hu, dirX, dirU, len, w) {
    var t = (B.s * trackLen - hx) * dirX + (B.u - hu) * dirU;
    var half = len * 0.5;
    if (t > half) t = half; else if (t < -half) t = -half;
    var cx = hx + dirX * t, cu = hu + dirU * t;
    var dx = B.s * trackLen - cx, du = B.u - cu;
    var dist = Math.sqrt(dx * dx + du * du);
    var minD = B.R + 0.32;
    if (dist > minD) return false;
    var nx, nu;
    if (dist < 1e-4) { nx = -dirU; nu = dirX; dist = 0; } else { nx = dx / dist; nu = du / dist; }
    var push = minD - dist;
    B.s += (nx * push) / trackLen;
    B.u += nu * push;
    var vn = B.vs * nx + B.vu * nu;
    if (vn < 0) { var j = -vn * 1.25; B.vs += j * nx; B.vu += j * nu; }
    var rad = Math.abs(t);
    var tvx = -dirU * w * rad, tvu = dirX * w * rad;
    B.vs += clamp(tvx * 0.16, -4, 4);
    B.vu += clamp(tvu * 0.3, -8, 8);
    return true;
  }

  // ---------------------------------------------------------------- 물리
  function stepSim(dt) {
    sim.t += dt;
    var t = sim.t, L = trackLen;

    // 움직이는 장애물 상태
    for (var oi = 0; oi < sim.obs.length; oi++) {
      var o = sim.obs[oi];
      if (o.k === "hammer") {
        var ph = t * o.w + o.ph;
        o.ang = Math.sin(ph) * 0.92;
        o.hu = o.u + o.arm * Math.sin(o.ang);
        o.hw = o.arm * Math.cos(o.ang) * 0.92 * o.w * Math.cos(ph);
        o.headBottom = (o.arm + 1.4) - o.arm * Math.cos(o.ang) - 0.8;
      } else if (o.k === "mixer" || o.k === "sweeper") {
        o.ang = t * o.w + o.ph;
        o.dirX = -Math.sin(o.ang); o.dirU = Math.cos(o.ang);
      } else if (o.k === "block") {
        o.curU = Math.sin(t * o.spd + o.ph) * o.amp;
      } else if (o.k === "gate") {
        o.g = clamp(o.amp * Math.sin(t * o.w + o.ph), -HW + o.half + 0.1, HW - o.half - 0.1);
      } else if (o.k === "wave") {
        o.bob = Math.sin(t * 2.4 + o.ph) * 0.1;
      }
    }

    if (!sim.started) return;

    var balls = sim.balls;
    for (var i = 0; i < balls.length; i++) {
      var B = balls[i];
      if (B.done) continue;
      var f = sampleFrame(B.s);
      // 경사면 중력 가속 + 기본 구름 추진력
      var slopeAcc = -f.t.y * 28 + 3.8;
      B.vs += slopeAcc * dt;
      B.vs *= Math.pow(0.96, dt); // 공기 저항
      if (B.vs < 4.5) B.vs += 9 * dt;
      if (B.vs > 24) B.vs = 24;

      // 커브 원심력 (코너 바깥쪽으로 밀림)
      B.vu -= f.curv * B.vs * B.vs * 0.13 * dt;
      B.vu *= Math.pow(0.92, dt);
      if (B.vu > 13) B.vu = 13; else if (B.vu < -13) B.vu = -13;

      // 수직(점프) 중력
      if (B.h > 0 || B.vh !== 0) {
        B.vh -= 24 * dt;
        B.h += B.vh * dt;
        if (B.h <= 0) { B.h = 0; B.vh = B.vh < -2 ? -B.vh * 0.25 : 0; }
      }

      B.s += (B.vs * dt) / L;
      B.u += B.vu * dt;

      // 사이드 레일 바운스
      var lim = HW - B.R;
      if (B.u < -lim) { B.u = -lim; B.vu = Math.abs(B.vu) * 0.6 + 0.5; }
      if (B.u > lim) { B.u = lim; B.vu = -Math.abs(B.vu) * 0.6 - 0.5; }

      // 장애물 충돌
      var sNow = B.s;
      for (var k2 = 0; k2 < sim.obs.length; k2++) {
        var ob = sim.obs[k2];
        if (sNow < ob.sMin - 0.007 || sNow > ob.sMax + 0.007) continue;
        var ds = (sNow - ob.s) * L;

        if (ob.k === "bumper") {
          if (B.h > 1.6) continue;
          var du = B.u - ob.u, dist = Math.sqrt(ds * ds + du * du), minD = B.R + ob.r;
          if (dist < minD && dist > 1e-4) {
            var nx = ds / dist, nu = du / dist;
            B.s += nx * (minD - dist) / L;
            B.u += nu * (minD - dist);
            B.vs = Math.max(3, B.vs + nx * 5);
            B.vu += nu * 7;
            noteHit(B, "bumper");
          }
        } else if (ob.k === "block") {
          if (B.h > 1.2) continue;
          var du2 = B.u - ob.curU;
          if (Math.abs(ds) < 0.6 + B.R && Math.abs(du2) < ob.w / 2 + B.R) {
            if (ds < 0) { B.s = ob.s - (0.6 + B.R) / L; B.vs = Math.max(2, B.vs * 0.45); }
            else { B.s = ob.s + (0.6 + B.R) / L; }
            B.vu += (du2 >= 0 ? 1 : -1) * 5.5;
            noteHit(B, "block");
          }
        } else if (ob.k === "hammer") {
          if (B.h + B.R * 1.1 < ob.headBottom) continue;
          var dh = B.u - ob.hu, distH = Math.sqrt(ds * ds + dh * dh), minH = B.R + 0.85;
          if (distH < minH && distH > 1e-4) {
            var nhx = ds / distH, nhu = dh / distH;
            B.s += nhx * (minH - distH) / L;
            B.u += nhu * (minH - distH);
            B.vu += clamp(ob.hw * 0.8, -9, 9) + nhu * 5;
            B.vs = Math.max(4, B.vs + nhx * 2);
            noteHit(B, "hammer");
          }
        } else if (ob.k === "mixer" || ob.k === "sweeper") {
          if (B.h > 1.3) continue;
          if (collideBar(B, ob.s * L, ob.u, ob.dirX, ob.dirU, ob.len, ob.w)) noteHit(B, "bar");
        } else if (ob.k === "gate") {
          if (B.h > 1.4) continue;
          var gl = ob.g - ob.half, gr = ob.g + ob.half;
          if (collideSeg(B, ob.s * L, -HW, ob.s * L, gl, 0.42, "gate")) continue;
          collideSeg(B, ob.s * L, gr, ob.s * L, HW, 0.42, "gate");
        } else if (ob.k === "wall") {
          if (B.h > ob.ht) continue;
          if (collideSeg(B, ob.x1, ob.u1, ob.x2, ob.u2, ob.th, "wall")) continue;
        } else if (ob.k === "wave") {
          if (Math.abs(ds) < 1.0 && B.h < 0.45) {
            if (!B.lastWave || t - B.lastWave > 0.5) {
              B.lastWave = t;
              B.vh = 5.4 + rand() * 1.6;
              B.vu += (rand() - 0.5) * 4.5;
              noteHit(B, "wave");
            }
          }
        } else if (ob.k === "ramp") {
          if (Math.abs(ds) < 1.1 && Math.abs(B.u - ob.u) < ob.w / 2 && B.h < 0.5) {
            if (!B.lastJump || t - B.lastJump > 0.9) {
              B.lastJump = t;
              B.vh = 8.2 + rand() * 1.4;
              noteHit(B, "jump");
            }
          }
        }
      }

      // 정체 탈출: 오래 한 자리에 있으면 옆으로 튕겨 다시 굴러가게
      B.progT += dt;
      if (B.progT > 1.1) {
        if (B.s - B.progS < 1.6 / L) {
          // 벽·레일 사이에 끼면 트랙 가운데 쪽으로 밀면서 앞으로 내보낸다
          B.vs = Math.max(B.vs, 11);
          B.vu = (B.u >= 0 ? -1 : 1) * 9;
        }
        B.progS = B.s; B.progT = 0;
      }

      if (B.s >= FIN_S) {
        B.done = true; B.place = sim.finished.length + 1; B.time = t;
        sim.finished.push(B.who);
      }
    }

    // 공끼리 충돌
    for (var a = 0; a < balls.length; a++) {
      var A = balls[a]; if (A.done) continue;
      for (var b = a + 1; b < balls.length; b++) {
        var C = balls[b]; if (C.done) continue;
        var ds2 = (A.s - C.s) * L;
        if (Math.abs(ds2) > A.R * 2.2) continue;
        var du3 = A.u, dh = A.h - C.h;
        du3 = A.u - C.u;
        var dist2 = Math.sqrt(ds2 * ds2 + du3 * du3 + dh * dh), minD2 = A.R + C.R;
        if (dist2 < minD2 && dist2 > 1e-4) {
          var nx2 = ds2 / dist2, nu2 = du3 / dist2, ov = (minD2 - dist2) * 0.5;
          A.s += nx2 * ov / L; C.s -= nx2 * ov / L;
          A.u += nu2 * ov; C.u -= nu2 * ov;
          var rvs = A.vs - C.vs, rvu = A.vu - C.vu;
          var rel = rvs * nx2 + rvu * nu2;
          if (rel < 0) {
            var imp = -rel * 0.85;
            A.vs += imp * nx2; C.vs -= imp * nx2;
            A.vu += imp * nu2; C.vu -= imp * nu2;
          }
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
    var T = THREE;
    // 게이트
    if (gateMesh) {
      if (sim.started) { gateMesh.material.opacity = Math.max(0, gateMesh.material.opacity - 3 * dt); gateMesh.visible = gateMesh.material.opacity > 0.02; }
      else { gateMesh.visible = true; gateMesh.material.opacity = 0.75; }
    }
    // 장애물
    obsMeshes.forEach(function (om) {
      var o = om.o, m = om.mesh;
      if (!om.extra) return;
      if (o.k === "hammer") {
        m.quaternion.copy(om.extra.baseQ);
        m.rotateZ(o.ang || 0);
      } else if (o.k === "mixer" || o.k === "sweeper") {
        m.quaternion.copy(om.extra.baseQ);
        m.rotateY(o.ang || 0);
      } else if (o.k === "block") {
        m.position.copy(om.extra.f.p).addScaledVector(om.extra.f.r, o.curU || 0).addScaledVector(om.extra.f.u, 0.55);
      } else if (o.k === "gate") {
        var f = om.extra.f;
        var gl = o.g - o.half, gr = o.g + o.half;
        var wA = Math.max(0.001, gl + HW), wB = Math.max(0.001, HW - gr);
        var barA = om.extra.bars[0], barB = om.extra.bars[1];
        barA.scale.x = wA;
        barA.position.set(-HW + wA / 2, 0.58, 0);
        barB.scale.x = wB;
        barB.position.set(gr + wB / 2, 0.58, 0);
      } else if (o.k === "wave") {
        m.position.y = om.extra.baseY + (o.bob || 0);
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

    // ---- 드론 카메라
    var live = sim.balls.filter(function (B) { return !B.done; });
    var focusS = START_S, focusU = 0, focusSpd = 0, hasFocus = false;
    if (live.length) {
      var lead = live.reduce(function (p, q) { return q.s > p.s ? q : p; });
      var tail = live.reduce(function (p, q) { return q.s < p.s ? q : p; });
      var focusB = (mode === "last" && sim.finished.length > 0) ? tail : lead;
      var packU = 0, packN = 0;
      live.forEach(function (B) { if (B.s > focusB.s - 7 / trackLen) { packU += B.u; packN++; } });
      focusS = focusB.s;
      focusU = packN ? packU / packN : focusB.u;
      focusSpd = focusB.vs;
      hasFocus = true;
    } else {
      focusS = FIN_S;
      focusU = 0;
    }

    var curve = curveAhead(focusS, 32);
    var tight = Math.min(1, curve.a / 0.011);
    var sideSign = curve.m > 0.0015 ? -1 : curve.m < -0.0015 ? 1 : 0; // 휘는 쪽(안쪽)의 반대 = 바깥
    var idle = phase === "idle";
    var backDist = idle ? 18 : 14.5 + 5.5 * tight;
    var height = idle ? 10 : 9.2 + 7.5 * tight;
    var lookAhead = idle ? 16 : 13 + 8 * tight;
    var sideOut = idle ? 0 : sideSign * (2.4 + 1.8 * tight);

    var backS = clamp(focusS - backDist / trackLen, 0, 1);
    var lookS = clamp(focusS + lookAhead / trackLen, 0, 1);
    var bf = sampleFrame(backS), lf = sampleFrame(lookS);

    var targetPos = bf.p.clone().addScaledVector(bf.u, height).addScaledVector(bf.r, sideOut + focusU * 0.3);
    var targetLook = lf.p.clone().addScaledVector(lf.u, 1.3).addScaledVector(lf.r, focusU * 0.45);

    // 시야가 트랙/레일에 가리면 드론을 위로 올려서 내려다본다
    if (!idle) {
      for (var it = 0; it < 4 && rayBlocked(targetPos, targetLook, backS, lookS); it++) {
        targetPos.addScaledVector(bf.u, 2.8);
      }
    }

    if (DBG || !camPos || !camReady) { camPos = targetPos.clone(); camLook = targetLook.clone(); camReady = true; }
    var kp = DBG ? 1 : 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
    var kl = DBG ? 1 : 1 - Math.exp(-11 * Math.min(dt, 0.05));
    camPos.lerp(targetPos, kp);
    camLook.lerp(targetLook, kl);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    if (DBG) window.__dc = {p: camera.position.toArray(), l: camLook.toArray(), fov: camera.fov, tight: tight, cm: curve.m, ca: curve.a, fs: focusS, H: height, back: backDist, ahead: lookAhead,
      L: trackLen, pitch: Math.atan2(camera.position.y - camLook.y, Math.hypot(camera.position.x - camLook.x, camera.position.z - camLook.z)) * 57.3,
      ballU: focusU, aspect: cssW / cssH, dts: sim.balls.map(function (b) { return [b.s, b.h.toFixed(1), b.vs.toFixed(1)]; }) };

    var wantFov = (idle ? 55 : 57) + (hasFocus ? Math.min(5, focusSpd * 0.25) : 0);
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

  var HIT_TXT = { hammer: "🔨 해머", bar: "🌀 회전 날개", gate: "🚪 막힘", wall: "🧱 쐐기",
    wave: "🌊 둔덕", jump: "🛫 램프 점프", bumper: "💥 범퍼", block: "🧱 블록" };

  function frame(ts) {
    var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016; lastTs = ts;
    if (sim) {
      acc += dt;
      var k = 0;
      while (acc >= STEP && k < 6) { stepSim(STEP); acc -= STEP; k++; }
      if (k === 6) acc = 0;
      if (sim.hits.length) {
        sim.hits.splice(0).forEach(function (h) {
          if (HIT_TXT[h.k]) toast(HIT_TXT[h.k] + " · " + names[h.who]);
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
    decided = null; finCount = 0; confetti = []; camPos = null; camLook = null; camReady = false;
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
    var _m = (location.search.match(/[?&]at=([0-9.]+)/) || [])[1] || (window.__at ? String(window.__at) : null);
    if (_m) { var _at = +_m; sim.balls.forEach(function (B) { B.s = _at; B.vs = 21; }); sim.started = true; window.__fr = frames.map(function (f) { return f.curv; }); window.__L = trackLen; }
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
  window.__audit = function (from, to, step, secs) {
    var out = [];
    for (var st = from; st <= to + 1e-9; st += step) {
      build();
      sim.started = true; sim.t = 0; sim.finished = [];
      sim.balls.forEach(function (B) { B.s = st; B.vs = 20; B.vu = 0; B.h = 0; B.vh = 0; B.done = false; B.progS = st; B.progT = 0; B.hitT = {}; });
      var steps = Math.round((secs || 20) * 120);
      for (var i2 = 0; i2 < steps; i2++) stepSim(1 / 120);
      out.push({ from: +st.toFixed(3), moved: sim.balls.map(function (B) { return +((B.s - st) * trackLen).toFixed(0); }), end: sim.balls.map(function (B) { return [+(B.s * 1000).toFixed(1), B.done ? 1 : 0]; }) });
    }
    return out;
  };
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
    var hemi = new T.HemisphereLight(0xffffff, 0x9aa3b2, 0.95);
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
