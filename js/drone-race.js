// 골라줘 3D 드론 마블 레이스
// 실제 3D 강체 물리(cannon-es) 위에서 구슬이 질량·마찰·반발·구름 회전으로 굴러가고,
// 드론 카메라가 선두 무리를 뒤따라간다. 이름표는 모든 구슬 위에 항상 떠 있다.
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
    if (sim && phase === "idle") {
      sim.balls.forEach(function (B) { B.col = cols[B.who]; });
      rebuildMeshes();
    }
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

  // ---------------------------------------------------------------- 트랙(스플라인)
  var THREE = null, CANNON = null, renderer = null, scene = null, camera = null, glc = null;
  var world = null, trackBodies = [], floorBodies = [], simBodies = [], obsByBody = {};
  var trackCurve = null, trackLen = 1169, frames = [];
  var HW = 5.6;                  // 트랙 반폭
  var SAMPLES = 900;
  var START_S = 0.02, FIN_S = 0.978;
  var RAIL_H = 4.2;              // 물리 가드레일 높이 (30명이 몰려도 구슬이 넘어가지 않게)
  var VIS_RAIL = 2.4;            // 화면에 보이는 유리 레일 높이
  var GRAV = -85;                // 중력(월드 단위): 내리막 경사를 굴러 내려가는 원동력
  var DRAG = 0.005;              // 공기 저항(속도² 비례): 경사가 급한 곳에서도 지나치게 빨라지지 않게
  var NUDGE_SPEED = 6;           // 거의 멈춘 공만 아주 약하게 밀어 준다(목표 속도 추진력 아님)
  var NUDGE_FORCE = 28;          // 정체 방지 미는 힘(가속도)
  var CATCH_GAP = 26;            // 선두와 이만큼(월드 단위) 벌어지면 살짝 따라붙게 민다
  var CATCH_MAX = 42;            // 따라붙기 힘의 최대치
  var BRAKE_GAP = 50;            // 선두가 무리 가운데보다 이만큼 앞서면 아주 약하게 눌러 준다
  var STEP = 1 / 120;            // 물리 고정 스텝 120Hz

  // 물리 충돌 그룹: 완주한 구슬은 달리는 구슬을 막지 않는다
  var G_TRACK = 1, G_OBS = 2, G_BALL = 4, G_DONE = 8, G_WALL = 16;

  var sim = null, phase = "idle", mode = "first", decided = null, finCount = 0;
  var gateMesh = null, trackRoot = null, obsMeshes = [], ballMeshes = [];
  var confetti = [], rankStr = "", rankAt = 0, labelStats = [];
  var camPos = null, camLook = null, camFov = 62, camReady = false;
  var camBias = 0, camBiasTarget = 0, camBiasT = 0;
  var camDbg = { dist: 0, height: 0, zoom: 0 };
  var running = false, quietUntil = 0, lastTs = 0, acc = 0, paused = false;
  var MATS = null, CANMAT = null;

  function busy() { return phase === "count" || phase === "run"; }

  function buildSpline(T) {
    // 3D로 굽이치며 내려가는 다이내믹 코스 (내리막 경사를 2배 가까이 키워 중력만으로 신나게 굴러가게)
    var pts = [
      new T.Vector3(0, 0, 0),
      new T.Vector3(0, -6, -24),
      new T.Vector3(18, -18, -50),
      new T.Vector3(36, -35, -78),
      new T.Vector3(16, -47, -108),
      new T.Vector3(-20, -60, -136),
      new T.Vector3(-40, -82, -166),
      new T.Vector3(-16, -96, -196),
      new T.Vector3(24, -109, -224),
      new T.Vector3(42, -133, -254),
      new T.Vector3(12, -148, -284),
      new T.Vector3(-24, -164, -312),
      new T.Vector3(-44, -185, -342),
      new T.Vector3(-14, -203, -374),
      new T.Vector3(26, -218, -404),
      new T.Vector3(44, -242, -436),
      new T.Vector3(16, -257, -468),
      new T.Vector3(-26, -273, -498),
      new T.Vector3(-42, -296, -530),
      new T.Vector3(-10, -312, -562),
      new T.Vector3(28, -328, -592),
      new T.Vector3(40, -351, -624),
      new T.Vector3(8, -367, -656),
      new T.Vector3(-28, -382, -686),
      new T.Vector3(-18, -406, -718),
      new T.Vector3(20, -421, -750),
      new T.Vector3(28, -441, -782),
      new T.Vector3(0, -460, -816),
      new T.Vector3(0, -470, -846)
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

  function quatOf(f) { return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.r, f.t, f.u)); }
  function cq(q) { return new CANNON.Quaternion(q.x, q.y, q.z, q.w); }
  function cv3(v) { return new CANNON.Vec3(v.x, v.y, v.z); }
  function worldAt(s, lat, h) { var f = sampleFrame(s); return f.p.clone().addScaledVector(f.r, lat).addScaledVector(f.u, h); }

  function buildTrackGeometry() {
    var T = THREE;
    var root = new T.Group();
    var pos = [], uvs = [], idx = [];
    var railLPos = [], railRPos = [], railIdx = [];
    for (var i = 0; i <= SAMPLES; i++) {
      var f = frames[i];
      var pL = f.p.clone().addScaledVector(f.r, -HW);
      var pR = f.p.clone().addScaledVector(f.r, HW);
      pos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      uvs.push(0, f.s * 76, 1, f.s * 76);

      var pLT = pL.clone().addScaledVector(f.u, VIS_RAIL);
      var pRT = pR.clone().addScaledVector(f.u, VIS_RAIL);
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

    var railMat = new T.MeshPhysicalMaterial({ color: "#b9cbe0", roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.62, side: T.DoubleSide });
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

    // 결승선 체크 무늬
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
    var archS = [0.064, 0.088, 0.122, 0.162, 0.206, 0.250, 0.290, 0.330, 0.386, 0.424, 0.470, 0.504,
      0.546, 0.584, 0.622, 0.654, 0.692, 0.722, 0.754, 0.784, 0.816, 0.854, 0.884, 0.918, 0.948];
    var archCols = ["#3182f6", "#7048e8", "#15c47e", "#fe9800", "#f04452", "#18a5a5", "#a234c7"];
    archS.forEach(function (gs, idx2) {
      var gf = sampleFrame(gs);
      var arch = new T.Mesh(new T.TorusGeometry(HW + 0.3, 0.2, 8, 28, Math.PI), new T.MeshStandardMaterial({ color: archCols[idx2 % archCols.length], roughness: 0.3 }));
      arch.position.copy(gf.p);
      var an = new T.Vector3().crossVectors(gf.r, gf.u).normalize();
      arch.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(gf.r, gf.u, an));
      root.add(arch);
    });

    // 트랙 아래로 깔린 구름바다
    var CLOUDS = 40, PER = 5;
    var cloudGeo = new T.IcosahedronGeometry(1, 2);
    var cloudMat = new T.MeshStandardMaterial({ color: "#ffffff", roughness: 1, metalness: 0, emissive: "#eaf2ff", emissiveIntensity: 0.45 });
    var cinst = new T.InstancedMesh(cloudGeo, cloudMat, CLOUDS * PER);
    var mtxC = new T.Matrix4(), qC = new T.Quaternion(), scC = new T.Vector3(), posC = new T.Vector3(), eC = new T.Euler();
    var kc = 0;
    for (var ci = 0; ci < CLOUDS; ci++) {
      var cf = sampleFrame(rand());
      var side = rand() < 0.5 ? -1 : 1;
      var high = ci % 3 === 0;
      var off = high ? 110 + rand() * 210 : 58 + rand() * 140;
      var drop = high ? -(30 + rand() * 90) : 52 + rand() * 80;
      var bx = cf.p.x + cf.r.x * side * off + cf.t.x * (rand() - 0.5) * 50;
      var by = cf.p.y - drop;
      var bz = cf.p.z + cf.r.z * side * off + cf.t.z * (rand() - 0.5) * 50;
      for (var pj = 0; pj < PER; pj++) {
        posC.set(bx + (rand() - 0.5) * 22, by + (rand() - 0.5) * 6, bz + (rand() - 0.5) * 22);
        scC.set(6 + rand() * 9, 2.6 + rand() * 3, 6 + rand() * 9);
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

  // ---------------------------------------------------------------- 물리 세계
  function initWorld() {
    world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAV, 0), allowSleep: true });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.broadphase.axisIndex = 2;        // 트랙은 z축으로 길게 뻗어 있어 z 정렬이 가장 빠르다
    // cannon-es 기본 SAP는 정적 바디-정적 바디 쌍에서 continue를 해 z 정렬 이점을 잃고 O(n²)가 된다.
    // 바운드 검사를 먼저 해서 끊으면(같은 결과) 정적 트랙 900개가 있어도 쌍 찾기가 빠르다.
    var bp = world.broadphase;
    bp.collisionPairs = function (w, p1, p2) {
      var L = this.axisList, N = L.length, ax = this.axisIndex;
      if (this.dirty) { this.sortList(); this.dirty = false; }
      for (var i = 0; i < N; i++) {
        var bi = L[i];
        for (var j = i + 1; j < N; j++) {
          var bj = L[j];
          if (!CANNON.SAPBroadphase.checkBounds(bi, bj, ax)) break;
          if (!this.needBroadphaseCollision(bi, bj)) continue;
          this.intersectionTest(bi, bj, p1, p2);
        }
      }
    };
    world.solver.iterations = 14;
    world.solver.tolerance = 0.001;
    world.defaultContactMaterial.contactEquationStiffness = 2e7;
    world.defaultContactMaterial.contactEquationRelaxation = 3;

    // cannon-es 의 ArrayCollisionMatrix 는 바디 수의 제곱 크기 배열을 매 스텝 0으로 지운다.
    // 트랙 정적 바디가 많으면(1000개) 한 스텝에 50만 칸을 지우느라 물리가 느려진다.
    // 실제로 접촉한 칸만 기억했다가 지우도록 바꾼다(동작 결과는 같다).
    var ACM = world.collisionMatrix.constructor;
    ACM.prototype.setNumObjects = function (n) {
      var need = (n * (n - 1)) >> 1;
      if (this.matrix.length < need) this.matrix.length = need;
    };
    ACM.prototype.set = function (bi, bj, value) {
      var i = bi.index, j = bj.index;
      if (j > i) { var t = j; j = i; i = t; }
      var k = (i * (i + 1) >> 1) + j - 1;
      this.matrix[k] = value ? 1 : 0;
      if (value) (this._used || (this._used = [])).push(k);
    };
    ACM.prototype.reset = function () {
      var m = this.matrix, u = this._used;
      if (u) { for (var k = 0; k < u.length; k++) m[u[k]] = 0; u.length = 0; }
    };

    CANMAT = {
      ground: new CANNON.Material("ground"),
      rail: new CANNON.Material("rail"),
      obs: new CANNON.Material("obs"),
      ball: new CANNON.Material("ball")
    };
    // 바닥은 반발 거의 없이 착 붙어 굴러가게(마찰은 구르는 데 필요한 만큼만)
    world.addContactMaterial(new CANNON.ContactMaterial(CANMAT.ground, CANMAT.ball, { friction: 0.42, restitution: 0.02 }));
    // 벽·장애물은 튕겨 되돌리기보다 스쳐 흘러가게(마찰 낮게, 반발 낮게): 공이 튀어 오르거나 멈춰 서지 않는다
    world.addContactMaterial(new CANNON.ContactMaterial(CANMAT.rail, CANMAT.ball, { friction: 0.06, restitution: 0.1 }));
    world.addContactMaterial(new CANNON.ContactMaterial(CANMAT.obs, CANMAT.ball, { friction: 0.14, restitution: 0.14 }));
    world.addContactMaterial(new CANNON.ContactMaterial(CANMAT.ball, CANMAT.ball, { friction: 0.08, restitution: 0.03 }));

    buildTrackBodies();
  }

  function addStaticBox(pos, q, hx, hy, hz, mat, group) {
    var b = new CANNON.Body({
      mass: 0, type: CANNON.Body.STATIC, material: mat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      position: cv3(pos), quaternion: cq(q),
      collisionFilterGroup: group == null ? G_TRACK : group,
      collisionFilterMask: -1
    });
    world.addBody(b);
    return b;
  }

  function addPrismBody(v, mat, group) {
    // v: 8개 월드 점 [한쪽 면 4점 + 마주보는 면 4점] → 12개 삼각형 면의 볼록 다면체(바닥·레일 조각)
    var c = new THREE.Vector3();
    for (var i = 0; i < 8; i++) c.add(v[i]);
    c.multiplyScalar(1 / 8);
    var loc = v.map(function (p) { return new CANNON.Vec3(p.x - c.x, p.y - c.y, p.z - c.z); });
    var quads = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2]];
    var faces = [];
    quads.forEach(function (f) {
      [[f[0], f[1], f[2]], [f[0], f[2], f[3]]].forEach(function (tri) {
        var a = loc[tri[0]], b = loc[tri[1]], d = loc[tri[2]];
        var n = b.vsub(a).cross(d.vsub(a));
        var fx = a.x + b.x + d.x, fy = a.y + b.y + d.y, fz = a.z + b.z + d.z;
        if (n.x * fx + n.y * fy + n.z * fz < 0) faces.push([tri[0], tri[2], tri[1]]); else faces.push(tri);
      });
    });
    var shape = new CANNON.ConvexPolyhedron({ vertices: loc, faces: faces });
    var b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: mat, collisionFilterGroup: group == null ? G_TRACK : group, collisionFilterMask: -1 });
    b.addShape(shape);
    b.position.set(c.x, c.y, c.z);
    world.addBody(b);
    return b;
  }

  function buildTrackBodies() {
    // 바닥·레일은 트랙 메쉬와 꼭짓점을 그대로 공유하는 볼록 다면체 띠로 깐다.
    // 상자 조각을 이어 붙이면 급커브 바깥쪽 레일·바닥에 틈이나 단차가 생겨 공이 끼거나 떨어졌다.
    for (var i = 0; i < SAMPLES; i++) {
      var A = frames[i], B = frames[i + 1];
      // 바닥: 윗면 = 트랙 메쉬와 같은 두 삼각형(정점이 그대로 같다), 두께 0.6은 표면 아래로
      var fv = [
        A.p.clone().addScaledVector(A.r, -HW), A.p.clone().addScaledVector(A.r, HW),
        B.p.clone().addScaledVector(B.r, HW), B.p.clone().addScaledVector(B.r, -HW),
        A.p.clone().addScaledVector(A.r, -HW).addScaledVector(A.u, -0.6), A.p.clone().addScaledVector(A.r, HW).addScaledVector(A.u, -0.6),
        B.p.clone().addScaledVector(B.r, HW).addScaledVector(B.u, -0.6), B.p.clone().addScaledVector(B.r, -HW).addScaledVector(B.u, -0.6)
      ];
      var fb = addPrismBody(fv, CANMAT.ground, G_TRACK);
      trackBodies.push(fb); floorBodies.push(fb);
    }
    // 가드레일: 안쪽 면이 화면에 보이는 유리 레일(HW)과 같은 자리
    var RST = 2;
    for (var ri = 0; ri < SAMPLES; ri += RST) {
      var RA = frames[ri], RB = frames[Math.min(SAMPLES, ri + RST)];
      [-1, 1].forEach(function (side) {
        function qp(f, off, h) { return f.p.clone().addScaledVector(f.r, side * off).addScaledVector(f.u, h); }
        var v = [
          qp(RA, HW, 0), qp(RA, HW, RAIL_H), qp(RB, HW, RAIL_H), qp(RB, HW, 0),
          qp(RA, HW + 0.7, 0), qp(RA, HW + 0.7, RAIL_H), qp(RB, HW + 0.7, RAIL_H), qp(RB, HW + 0.7, 0)
        ];
        trackBodies.push(addPrismBody(v, CANMAT.rail, G_TRACK));
      });
    }
    // 출발 뒤 벽 / 결승 뒤 벽 (구슬이 트랙 끝으로 흘러내리지 않게)
    [[0.0005, 0], [0.9995, 0]].forEach(function (w) {
      var f = sampleFrame(w[0]);
      var q = quatOf(f);
      var p = f.p.clone().addScaledVector(f.u, RAIL_H / 2);
      trackBodies.push(addStaticBox(p, q, HW + 0.7, 0.5, 2.6, CANMAT.rail, G_WALL));
    });
  }

  // ---------------------------------------------------------------- 장애물 코스 설계
  // 순수 물리 장애물만 쓴다(가속 발판·순간 이동·함정 없음). 구간마다 다른 리듬이 번갈아 나오게:
  // 지그재그 깔때기 → 핀볼 숲 → 진자 해머 → 분기 레인 → 시소 → 계단 턱 → 회전 톱니(2·3날) →
  // 대각 바운스 월 → 프레스 → 분기 레인(롤러) → 스윙 도어 → 롱 스위퍼 → 해머+게이트 →
  // 점프 캐년 → 롤러 볼더 → 3레인 깔때기 → 시소+톱니 → 핀+둔덕 → 프레스 골목 → 도어+롤러 →
  // 분기 레인(해머) → 파이널 게이트 → 피날레
  var RT = 0.44;

  function buildCourse() {
    var obs = [], L = trackLen;
    var R = HW - 0.1;
    var RR = HW + 0.35;   // 벽 충돌면을 레일 안쪽까지 파묻어 벽과 레일 사이 좁은 틈(공 끼임·관통)을 없앨

    function add(o) {
      o.sMin = o.sMin == null ? o.s : o.sMin;
      o.sMax = o.sMax == null ? o.s : o.sMax;
      obs.push(o);
      return o;
    }
    function pin(s, u, r) { return add({ k: "pin", s: s, u: u, r: r || 0.55 }); }
    function hammer(s, u, amp, arm, w, ph) {
      return add({ k: "hammer", s: s, u: u, amp: amp, arm: arm, w: w, ph: ph == null ? rand() * 6.283 : ph });
    }
    function rotor(s, u, len, arms, w, ph) {
      return add({ k: "rotor", s: s, u: u, len: len, arms: arms || 1, w: w, ph: ph == null ? rand() * 6.283 : ph });
    }
    function seesaw(s, u, len, amp, w, ph) {
      return add({ k: "seesaw", s: s, u: u, len: len, amp: amp, w: w, ph: ph == null ? rand() * 6.283 : ph });
    }
    function door(s, side, len, w, ph) {
      return add({ k: "door", s: s, side: side, pu: side * (HW - 0.3), len: len, w: w, ph: ph == null ? rand() * 6.283 : ph });
    }
    function gate(s, half, amp, w, ph) {
      return add({ k: "gate", s: s, half: half, amp: amp, w: w, ph: ph == null ? rand() * 6.283 : ph });
    }
    function block(s, u, w, amp, spd, ph) {
      return add({ k: "block", s: s, u: u, w: w, amp: amp, spd: spd, ph: ph == null ? rand() * 6.283 : ph });
    }
    function roller(s, u, r, amp, spd, ph) {
      return add({ k: "roller", s: s, u: u, r: r, amp: amp, spd: spd, ph: ph == null ? rand() * 6.283 : ph });
    }
    function press(s, halfW, w, ph) {
      return add({ k: "press", s: s, halfW: halfW, w: w, ph: ph == null ? rand() * 6.283 : ph });
    }
    function wall(s1, u1, s2, u2, ht, th, mi) {
      var g1 = Math.abs(u1) > HW - 0.35 ? (u1 > 0 ? RR : -RR) : u1;
      var g2 = Math.abs(u2) > HW - 0.35 ? (u2 > 0 ? RR : -RR) : u2;
      return add({ k: "wall", s1: s1, u1: u1, s2: s2, u2: u2, ht: ht || 1.5, th: th || RT, mi: !!mi,
        g1: g1, g2: g2, sMin: Math.min(s1, s2), sMax: Math.max(s1, s2) });
    }
    function hump(s, ph) { return add({ k: "hump", s: s, u: 0, ph: ph == null ? rand() * 6.283 : ph }); }
    function ramp(s, w) { return add({ k: "ramp", s: s, u: 0, w: w }); }
    function step(s, u0, u1, dir) { return add({ k: "step", s: s, u0: u0, u1: u1, dir: dir || 1 }); }

    // 1. 지그재그 깔때기
    wall(0.040, -R, 0.049, -1.8); wall(0.058, R, 0.067, 1.8); wall(0.076, -R, 0.085, -1.5);

    // 2. 핀볼 숲
    pin(0.093, -3.6, 0.5); pin(0.093, -0.4, 0.5); pin(0.093, 3.0, 0.5);
    pin(0.102, -2.0, 0.5); pin(0.102, 1.4, 0.5);
    pin(0.111, -3.2, 0.5); pin(0.111, 0.2, 0.55); pin(0.111, 3.4, 0.5);
    pin(0.119, -1.0, 0.85);

    // 3. 진자 해머 3개 (엇박자)
    hammer(0.128, -1.0, 0.95, 4.2, 1.6); hammer(0.142, 1.2, 0.9, 4.0, 1.9); hammer(0.156, -1.4, 0.9, 4.1, 2.2);

    // 4. 분기 레인 1
    pin(0.177, 0, 0.6);
    wall(0.177, 0, 0.199, 0, 2.2, 0.6, true);
    rotor(0.190, -3.4, 2.8, 1, 2.6);
    pin(0.186, 2.6, 0.5); pin(0.196, 4.2, 0.45);
    pin(0.199, 0, 0.6);

    // 5. 시소 회랑
    seesaw(0.214, -2.0, 5.2, 0.5, 2.1); seesaw(0.232, 2.2, 5.2, 0.5, 2.3, Math.PI);

    // 6. 계단 턱 + 둔덕
    step(0.252, -HW, -0.6, 1); step(0.262, 0.2, HW, -1); step(0.272, -HW, -0.6, 1);
    hump(0.281);

    // 7. 회전 톱니 (십자 2날 → 3날 기어, 반대 회전) — 세 갈래 길이 열리게 짧게
    rotor(0.292, -2.7, 3.2, 2, 2.4); rotor(0.310, 2.7, 3.2, 3, -2.0);

    // 8. 대각선 바운스 월
    wall(0.334, -R, 0.352, 1.4);
    pin(0.358, 2.6, 0.8);
    wall(0.366, R, 0.380, -1.4);
    pin(0.386, -3.4, 0.55);

    // 9. 프레스
    press(0.396, 2.0, 0.55); press(0.414, 2.0, 0.62, 2.2);

    // 10. 분기 레인 2
    pin(0.435, 0, 0.6);
    wall(0.435, 0, 0.455, 0, 2.2, 0.6, true);
    roller(0.445, -3.2, 0.65, 1.1, 1.6);
    pin(0.440, 2.4, 0.5); pin(0.450, 3.8, 0.45);
    pin(0.455, 0, 0.6);

    // 11. 스윙 도어
    door(0.474, -1, 5.0, 1.5); door(0.492, 1, 5.0, 1.7, 2.4);

    // 12. 핀 격자 + 롱 스위퍼
    pin(0.506, -3.0, 0.45); pin(0.506, 1.0, 0.45); pin(0.514, -1.2, 0.45); pin(0.514, 3.4, 0.45);
    rotor(0.530, 0, 6.2, 1, 1.9);

    // 13. 해머 + 스윙 도어
    hammer(0.550, 1.0, 0.95, 4.4, 2.0); door(0.566, 1, 5.0, 1.9); hammer(0.580, -1.0, 0.85, 4.0, 2.3);

    // 14. 점프 캐년 — 중앙에 V자 갈림벽을 두어 좌우 넓은 길로 자연스럽게 갈라지게
    ramp(0.588, 7.2);
    wall(0.596, 0, 0.604, -2.4, 0.6, 0.4);
    wall(0.596, 0, 0.604, 2.4, 0.6, 0.4);
    pin(0.612, -4.2, 0.5); pin(0.612, 4.2, 0.5);

    // 15. 롤러 볼더
    roller(0.630, 0, 0.95, 3.2, 1.15);
    pin(0.644, -3.6, 0.5); pin(0.644, 3.6, 0.5);

    // 16. 좁아지는 다리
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
    press(0.758, 1.8, 0.6); block(0.774, 0, 2.6, 2.4, 2.0);

    // 20. 도어 + 롤러
    door(0.788, -1, 5.0, 2.0); roller(0.804, 0, 0.7, 2.2, 1.9);

    // 21. 분기 레인 3
    hammer(0.818, 0, 0.9, 4.0, 2.2);
    pin(0.826, 0, 0.6);
    wall(0.826, 0, 0.846, 0, 2.2, 0.6, true);
    rotor(0.836, -3.3, 2.4, 1, -2.6);
    pin(0.832, 2.6, 0.5); pin(0.842, 4.0, 0.45);
    pin(0.846, 0, 0.6);

    // 22. 파이널 스윙 도어 — 문이 막혀 길이 맔히지 않고 쓸어 넘긴다
    door(0.858, -1, 5.2, 2.0); door(0.874, 1, 5.2, 2.2, 1.1);

    // 23. 피날레
    hump(0.888);
    pin(0.898, -2.2, 0.5); pin(0.898, 2.2, 0.5);
    step(0.908, -HW, HW, 1);
    pin(0.920, 0, 0.7);
    seesaw(0.928, 0, 5.4, 0.5, 2.2);
    hammer(0.942, 0, 0.9, 4.2, 2.2, 1.4);

    return obs;
  }

  function createSim() {
    var n = names.length;
    var R = n <= 8 ? 0.5 : n <= 16 ? 0.44 : 0.37;
    var order = G.shuffle(names.map(function (_, i) { return i; }));
    var balls = [];
    // 출발선 좌우 폭 전체에 랜덤하게 흐터 놓는다(줄당 최대 10개, 줄마다 좌우를 뒤집고 미세 지터)
    var colsN = Math.min(10, n);
    var span = HW - R - 0.45;
    var spacing = colsN > 1 ? (span * 2) / (colsN - 1) : 0;
    order.forEach(function (who, k) {
      var colIdx = k % colsN, rowIdx = Math.floor(k / colsN);
      var u = colsN > 1 ? -span + colIdx * spacing : 0;
      u += (rand() - 0.5) * Math.min(0.4, spacing * 0.35);
      if (rowIdx % 2) u = -u;                      // 줄마다 좌우를 뒤집어 앞뒤 공이 같은 선로에 겹치지 않게
      var s = START_S - 0.004 - rowIdx * ((R * 2.9) / trackLen) - rand() * 0.0012;
      balls.push({
        who: who, name: names[who], col: cols[who], R: R,
        s: s, u: u, h: 0, vs: 0, vu: 0, body: null, f: null, idx: 0,
        // 공마다 다른 미세 초기 속도·공기 저항·감쇠: 같은 길로 뭉쳐 달리지 않게
        launch: 5.2 + rand() * 5.2, lat0: (rand() - 0.5) * 1.8,
        drag: DRAG * (0.82 + rand() * 0.36),
        ld: 0.0035 + rand() * 0.002, ad: 0.01 + rand() * 0.02,
        done: false, place: 0, time: 0, progS: s, progT: 0, stuckN: 0, safeS: s, safeU: u,
        lblSlot: 0, lastHit: null, hitT: {}
      });
    });
    return { balls: balls, obs: buildCourse(), finished: [], started: false, t: 0, hitCount: {}, respawns: [], peakH: 0 };
  }

  // ---------------------------------------------------------------- 장애물 메쉬 재질
  function mats() {
    var T = THREE;
    if (MATS) return MATS;
    MATS = {};
    MATS.hammerHead = new T.MeshPhysicalMaterial({ color: "#f04452", roughness: 0.25, clearcoat: 0.9 });
    MATS.hammerArm = new T.MeshStandardMaterial({ color: "#8b95a1", metalness: 0.7, roughness: 0.35 });
    MATS.hub = new T.MeshStandardMaterial({ color: "#4e5968", metalness: 0.7, roughness: 0.3 });
    MATS.barA = new T.MeshPhysicalMaterial({ color: "#7048e8", roughness: 0.25, clearcoat: 0.8 });
    MATS.barB = new T.MeshPhysicalMaterial({ color: "#15c47e", roughness: 0.25, clearcoat: 0.8 });
    MATS.bumper = new T.MeshPhysicalMaterial({ color: "#ff5c8d", roughness: 0.25, clearcoat: 1 });
    MATS.wall = new T.MeshPhysicalMaterial({ color: "#ffb020", roughness: 0.35, clearcoat: 0.5 });
    MATS.island = new T.MeshPhysicalMaterial({ color: "#4dabf7", roughness: 0.3, clearcoat: 0.6 });
    MATS.block = new T.MeshPhysicalMaterial({ color: "#fe9800", roughness: 0.3, clearcoat: 0.7 });
    MATS.ramp = new T.MeshPhysicalMaterial({ color: "#ff9500", roughness: 0.35, clearcoat: 0.6 });
    MATS.wave = new T.MeshPhysicalMaterial({ color: "#74c0fc", roughness: 0.35, clearcoat: 0.5 });
    MATS.plank = new T.MeshPhysicalMaterial({ color: "#12b886", roughness: 0.3, clearcoat: 0.7 });
    MATS.door = new T.MeshPhysicalMaterial({ color: "#9775fa", roughness: 0.3, clearcoat: 0.7 });
    MATS.press = new T.MeshPhysicalMaterial({ color: "#ff8787", roughness: 0.3, clearcoat: 0.6 });
    MATS.roller = new T.MeshPhysicalMaterial({ color: "#adb5bd", roughness: 0.45, metalness: 0.2, clearcoat: 0.5 });
    MATS.step = new T.MeshPhysicalMaterial({ color: "#f59f00", roughness: 0.35, clearcoat: 0.5 });
    MATS.gate = new T.MeshPhysicalMaterial({
      map: canvasTex(64, 64, function (g, w, h) {
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
        g.fillStyle = "#f04452";
        for (var i = -2; i < 4; i++) { g.save(); g.translate(i * 20, 0); g.rotate(-0.5); g.fillRect(0, -20, 10, 110); g.restore(); }
      }), roughness: 0.35, clearcoat: 0.5
    });
    return MATS;
  }
  function upGeo(geo) { geo.rotateX(Math.PI / 2); return geo; }   // 원기둥 축 Y → Z(위)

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

  // ---------------------------------------------------------------- 장애물: 그림 + 물리 바디
  function kinBody(pos, q) {
    var b = new CANNON.Body({
      mass: 0, type: CANNON.Body.KINEMATIC, material: CANMAT.obs,
      position: cv3(pos), quaternion: cq(q),
      collisionFilterGroup: G_OBS, collisionFilterMask: G_BALL | G_DONE
    });
    world.addBody(b);
    simBodies.push(b);
    return b;
  }
  function staticObs(pos, q, shape, offset) {
    var b = new CANNON.Body({
      mass: 0, type: CANNON.Body.STATIC, material: CANMAT.obs,
      position: cv3(pos), quaternion: cq(q),
      collisionFilterGroup: G_OBS, collisionFilterMask: G_BALL | G_DONE
    });
    b.addShape(shape, offset ? new CANNON.Vec3(offset.x, offset.y, offset.z) : undefined);
    world.addBody(b);
    simBodies.push(b);
    return b;
  }
  function boxShape(hx, hy, hz) { return new CANNON.Box(new CANNON.Vec3(hx, hy, hz)); }

  function buildObstacle(o) {
    var T = THREE, M = mats();
    var f = sampleFrame(o.s != null ? o.s : (o.s1 + o.s2) / 2);
    var q = quatOf(f);
    var mesh = null, extra = null, body = null;

    if (o.k === "pin") {
      mesh = new T.Mesh(upGeo(new T.CylinderGeometry(o.r, o.r * 1.04, 1.02, o.r < 0.6 ? 14 : 24)), M.bumper);
      mesh.position.copy(worldAt(o.s, o.u, 0.51));
      mesh.quaternion.copy(q);
      mesh.castShadow = true;
      body = staticObs(worldAt(o.s, o.u, o.r), q, new CANNON.Sphere(o.r));

    } else if (o.k === "hammer") {
      var pivotY = o.arm + 1.5;
      mesh = new T.Group();
      var arm = new T.Mesh(upGeo(new T.CylinderGeometry(0.11, 0.11, o.arm, 10)), M.hammerArm);
      arm.position.z = -o.arm / 2;
      var head = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 1.25, 20), M.hammerHead);
      head.rotation.z = Math.PI / 2;
      head.position.z = -o.arm;
      var cap = new T.Mesh(upGeo(new T.CylinderGeometry(0.6, 0.6, 0.16, 14)), M.hub);
      cap.position.set(0.64, 0, -o.arm);
      var cap2 = cap.clone(); cap2.position.x = -0.64;
      var mount = new T.Mesh(new T.BoxGeometry(0.6, 0.6, 0.5), M.hub);
      mount.position.z = 0.12;
      mesh.add(arm, head, cap, cap2, mount);
      var hp = worldAt(o.s, o.u, pivotY);
      mesh.position.copy(hp);
      mesh.quaternion.copy(q);
      extra = { q: q.clone() };
      body = kinBody(hp, q);
      body.addShape(new CANNON.Sphere(0.84), new CANNON.Vec3(0, 0, -o.arm));
      body.addShape(boxShape(0.14, 0.14, o.arm / 2), new CANNON.Vec3(0, 0, -o.arm / 2));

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
      var rp = worldAt(o.s, o.u, 0.02);
      mesh.position.copy(rp);
      mesh.quaternion.copy(q);
      extra = { q: q.clone() };
      body = kinBody(rp, q);
      for (var aj = 0; aj < o.arms; aj++) {
        var th0 = aj * Math.PI / o.arms;
        var qa = new CANNON.Quaternion(0, 0, Math.sin(th0 / 2), Math.cos(th0 / 2));
        body.addShape(boxShape(o.len / 2, 0.26, 0.17), new CANNON.Vec3(0, 0, 0.58), qa);
      }

    } else if (o.k === "seesaw") {
      mesh = new T.Group();
      var plank = new T.Mesh(new T.BoxGeometry(o.len, 0.5, 0.28), M.plank);
      plank.position.z = 0.42;
      var pv = new T.Mesh(upGeo(new T.CylinderGeometry(0.26, 0.26, 0.72, 12)), M.hub);
      pv.position.z = 0.36;
      var base2 = new T.Mesh(new T.BoxGeometry(1.5, 1.1, 0.14), M.hub);
      base2.position.z = 0.06;
      mesh.add(plank, pv, base2);
      var sp = worldAt(o.s, o.u, 0.02);
      mesh.position.copy(sp);
      mesh.quaternion.copy(q);
      extra = { q: q.clone(), worldUp: f.u.clone() };
      body = kinBody(sp, q);
      body.addShape(boxShape(o.len / 2, 0.25, 0.14), new CANNON.Vec3(0, 0, 0.42));

    } else if (o.k === "door") {
      mesh = new T.Group();
      var post = new T.Mesh(upGeo(new T.CylinderGeometry(0.18, 0.2, 1.35, 12)), M.hub);
      post.position.z = 0.66;
      var panel = new T.Mesh(new T.BoxGeometry(o.len, 0.3, 1.05), M.door);
      panel.position.set(o.len / 2, 0, 0.62);
      var hinge = new T.Mesh(upGeo(new T.CylinderGeometry(0.26, 0.26, 0.3, 10)), M.block);
      hinge.position.z = 1.18;
      mesh.add(post, panel, hinge);
      var dp = worldAt(o.s, o.pu, 0);
      mesh.position.copy(dp);
      mesh.quaternion.copy(q);
      extra = { q: q.clone() };
      body = kinBody(dp, q);
      body.addShape(boxShape(o.len / 2, 0.15, 0.52), new CANNON.Vec3(o.len / 2, 0, 0.62));

    } else if (o.k === "block") {
      mesh = new T.Mesh(new T.BoxGeometry(o.w, 0.85, 1.05), M.block);
      mesh.position.copy(worldAt(o.s, o.u, 0.55));
      mesh.quaternion.copy(q);
      mesh.castShadow = true;
      extra = { f: f, base: mesh.position.clone() };
      body = kinBody(mesh.position, q);
      body.addShape(boxShape(o.w / 2, 0.425, 0.525));
      body._isBlock = true;
      body._baseQ = q.clone();

    } else if (o.k === "roller") {
      mesh = new T.Mesh(new T.IcosahedronGeometry(o.r, 2), M.roller);
      mesh.position.copy(worldAt(o.s, o.u, o.r));
      mesh.quaternion.copy(q);
      mesh.castShadow = true;
      extra = { f: f, base: mesh.position.clone() };
      body = kinBody(mesh.position, q);
      body.addShape(new CANNON.Sphere(o.r));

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
      var pp = worldAt(o.s, 0, 0);
      mesh.position.copy(pp);
      mesh.quaternion.copy(q);
      extra = { plate: plate, q: q.clone(), f: f };
      body = kinBody(worldAt(o.s, 0, 2.8), q);
      body.addShape(boxShape(o.halfW, 0.5, 0.21));
      body._prevY = -1;

    } else if (o.k === "gate") {
      mesh = new T.Group();
      var g1 = new T.Mesh(new T.BoxGeometry(1, 0.42, 1.0), M.gate);
      var g2 = new T.Mesh(new T.BoxGeometry(1, 0.42, 1.0), M.gate);
      mesh.add(g1, g2);
      mesh.position.copy(f.p);
      mesh.quaternion.copy(q);
      extra = { bars: [g1, g2], q: q.clone(), f: f };
      body = kinBody(f.p, q);
      body.addShape(boxShape(14, 0.21, 0.5), new CANNON.Vec3(0, 0, 0.5));   // 왼쪽 문(오른쪽 끝이 gap 왼쪽)
      body.addShape(boxShape(14, 0.21, 0.5), new CANNON.Vec3(0, 0, 0.5));   // 오른쪽 문(왼쪽 끝이 gap 오른쪽)
      body._gate = true;

    } else if (o.k === "hump") {
      // 낮은 둔턱: 원기둥을 바닥 아래로 박아 표면에 살짝만 솟은 돔만 남긴다(공이 그냥 굴러 넘는다)
      var geo = new T.CylinderGeometry(0.55, 0.55, HW * 2, 18);
      geo.rotateZ(Math.PI / 2);
      mesh = new T.Mesh(geo, M.wave);
      mesh.position.copy(worldAt(o.s, 0, -0.33));
      mesh.quaternion.copy(q);
      extra = { base: mesh.position.clone() };
      var hq = q.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2));
      body = staticObs(mesh.position, hq, new CANNON.Cylinder(0.55, 0.55, HW * 2, 12));

    } else if (o.k === "ramp") {
      // 완만한 점프 턱: 표면 위로 0.2 정도만 솟은 낮은 발판
      mesh = new T.Mesh(new T.BoxGeometry(o.w, 1.2, 0.5), M.ramp);
      mesh.position.copy(worldAt(o.s, 0, -0.42));
      mesh.quaternion.copy(q);
      mesh.rotateX(-0.2);
      var rq = q.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.2));
      body = staticObs(worldAt(o.s, 0, -0.42), rq, boxShape(o.w / 2, 0.6, 0.25));

    } else if (o.k === "step") {
      var sc = (o.u0 + o.u1) / 2, sw = Math.abs(o.u1 - o.u0);
      mesh = new T.Mesh(new T.BoxGeometry(sw, 0.16, 0.22), M.step);
      mesh.position.copy(worldAt(o.s, sc, 0.06));
      mesh.quaternion.copy(q);
      mesh.rotateX(-0.12);
      var sq = q.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.12));
      body = staticObs(worldAt(o.s, sc, 0.06), sq, boxShape(sw / 2, 0.08, 0.11));

    } else if (o.k === "wall") {
      var len = Math.hypot((o.s2 - o.s1) * trackLen, o.u2 - o.u1);
      var nChunks = Math.max(1, Math.ceil(len / 6));
      var mat = o.mi ? M.island : M.wall;
      for (var ci = 0; ci < nChunks; ci++) {
        var t0 = ci / nChunks, t1 = (ci + 1) / nChunks;
        // 그림은 보이는 좌표(u1→u2) 그대로
        var xa = o.s1 + (o.s2 - o.s1) * t0, ua = o.u1 + (o.u2 - o.u1) * t0;
        var xb = o.s1 + (o.s2 - o.s1) * t1, ub = o.u1 + (o.u2 - o.u1) * t1;
        var sm = (xa + xb) / 2, um = (ua + ub) / 2;
        var wf = sampleFrame(sm);
        var dir = new T.Vector3().addScaledVector(wf.t, (xb - xa) * trackLen).addScaledVector(wf.r, ub - ua).normalize();
        var segL = len / nChunks;
        var wm = new T.Mesh(new T.BoxGeometry(segL * 1.02, o.ht, o.th), mat);
        wm.position.copy(wf.p).addScaledVector(wf.u, o.ht / 2).addScaledVector(wf.r, um);
        var wq = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(dir, wf.u, new T.Vector3().crossVectors(dir, wf.u).normalize()));
        wm.quaternion.copy(wq);
        wm.castShadow = true;
        scene.add(wm);
        obsMeshes.push({ o: o, mesh: wm });
        // 충돌면은 레일에 닿는 끝을 레일 안쪽까지 파묻은 좌표(g1→g2)로 잡고,
        // 조각의 중심·방향·길이를 모두 같은 두 끝점에서 구해 이음매에 단차(공이 걸리는 턱)가 생기지 않게 한다
        var ga = o.g1 + (o.g2 - o.g1) * t0, gb = o.g1 + (o.g2 - o.g1) * t1;
        var pA = worldAt(xa, ga, 0), pB = worldAt(xb, gb, 0);
        var upm = wf.u;
        var cdir = pB.clone().sub(pA); cdir.addScaledVector(upm, -cdir.dot(upm));
        var halfLen = cdir.length() / 2;
        cdir.normalize();
        var cside = new T.Vector3().crossVectors(cdir, upm).normalize();
        var cc = pA.clone().add(pB).multiplyScalar(0.5).addScaledVector(upm, o.ht / 2);
        var cq2 = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(cdir, upm, cside));
        var wb = new CANNON.Body({
          mass: 0, type: CANNON.Body.STATIC, material: CANMAT.obs,
          position: cv3(cc), quaternion: cq(cq2),
          collisionFilterGroup: G_OBS, collisionFilterMask: G_BALL | G_DONE
        });
        wb.addShape(new CANNON.Box(new CANNON.Vec3(halfLen * 1.03, o.ht / 2, o.th / 2)));
        world.addBody(wb);
        simBodies.push(wb);
        wb._kind = "wall";
        obsByBody[wb.id] = "wall";
      }
      return;
    }

    if (!mesh || !body) return;
    scene.add(mesh);
    obsMeshes.push({ o: o, mesh: mesh, extra: extra });
    o._body = body;
    o._frame = f;
    o._q = q.clone();
    body._kind = o.k;
    obsByBody[body.id] = o.k;
  }

  // ---------------------------------------------------------------- 구슬
  function buildBall(B) {
    var T = THREE;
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

    var p = worldAt(B.s, B.u, B.R + 0.002);
    var body = new CANNON.Body({
      mass: 1, material: CANMAT.ball, shape: new CANNON.Sphere(B.R),
      position: cv3(p),
      linearDamping: B.ld, angularDamping: B.ad,
      collisionFilterGroup: G_BALL,
      collisionFilterMask: G_TRACK | G_OBS | G_WALL | G_BALL
    });
    body.allowSleep = false;
    world.addBody(body);
    simBodies.push(body);
    B.body = body;
    B.body.addEventListener("collide", function (ev) {
      var kind = ev.body._kind || obsByBody[ev.body.id];
      if (!kind) return;
      var rel = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (rel < 1.4) return;
      var now = sim.t, k = B.hitT || (B.hitT = {});
      if (now - (k[kind] || -9) < 0.8) return;
      k[kind] = now;
      sim.hitCount[kind] = (sim.hitCount[kind] || 0) + 1;
    });
    computeTrack(B);
  }

  // ---------------------------------------------------------------- 물리 → 트랙 좌표
  function computeTrack(B) {
    var p = B.body.position, best = 1e18, bi = B.idx;
    var i0 = Math.max(0, B.idx - 26), i1 = Math.min(SAMPLES, B.idx + 26);
    for (var i = i0; i <= i1; i++) {
      var fr = frames[i];
      var dx = p.x - fr.p.x, dy = p.y - fr.p.y, dz = p.z - fr.p.z;
      var d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; bi = i; }
    }
    B.idx = bi;
    var f = frames[bi];
    var ex = p.x - f.p.x, ey = p.y - f.p.y, ez = p.z - f.p.z;
    var along = ex * f.t.x + ey * f.t.y + ez * f.t.z;
    B.s = clamp(bi / SAMPLES + along / trackLen, 0, 1);
    B.u = ex * f.r.x + ey * f.r.y + ez * f.r.z;
    B.h = ex * f.u.x + ey * f.u.y + ez * f.u.z - B.R;
    B.f = f;
    var v = B.body.velocity;
    B.vs = v.x * f.t.x + v.y * f.t.y + v.z * f.t.z;
    B.vu = v.x * f.r.x + v.y * f.r.y + v.z * f.r.z;
  }

  // ---------------------------------------------------------------- 장애물 움직임(운동학)
  var AXIS_Z = null, Q_TMP = null;
  function setBodyQ(b, baseQ, ang) {
    if (!Q_TMP) { AXIS_Z = new THREE.Vector3(0, 0, 1); Q_TMP = new THREE.Quaternion(); }
    Q_TMP.setFromAxisAngle(AXIS_Z, ang);
    var qq = baseQ.clone().multiply(Q_TMP);
    b.quaternion.set(qq.x, qq.y, qq.z, qq.w);
    b.aabbNeedsUpdate = true;
  }

  function updateObs(t) {
    var obs = sim.obs, i;
    for (i = 0; i < obs.length; i++) {
      var o = obs[i], b = o._body;
      if (!b || b.type !== CANNON.Body.KINEMATIC) continue;
      var f = o._frame, up = f.u;

      if (o.k === "hammer") {
        var ph = t * o.w + o.ph;
        o.ang = Math.sin(ph) * o.amp;
        var dang = Math.cos(ph) * o.amp * o.w;
        setBodyQ(b, o._q, o.ang);
        b.angularVelocity.set(up.x * dang, up.y * dang, up.z * dang);

      } else if (o.k === "rotor") {
        o.ang = t * o.w + o.ph;
        setBodyQ(b, o._q, o.ang);
        b.angularVelocity.set(up.x * o.w, up.y * o.w, up.z * o.w);

      } else if (o.k === "seesaw") {
        o.th = o.amp * Math.sin(t * o.w + o.ph);
        var dth = o.amp * o.w * Math.cos(t * o.w + o.ph);
        setBodyQ(b, o._q, o.th);
        b.angularVelocity.set(up.x * dth, up.y * dth, up.z * dth);

      } else if (o.k === "door") {
        var cyc = (t * o.w + o.ph) % 6.2831853;
        o.th = 0.75 + 0.68 * Math.sin(cyc);
        var dth2 = 0.68 * o.w * Math.cos(cyc);
        setBodyQ(b, o._q, o.th);
        b.angularVelocity.set(up.x * dth2, up.y * dth2, up.z * dth2);

      } else if (o.k === "block") {
        o.curU = o.u + Math.sin(t * o.spd + o.ph) * o.amp;
        var bv = o.amp * o.spd * Math.cos(t * o.spd + o.ph);
        var dm = (o.curU - o.u);
        b.position.set(f.p.x + f.r.x * dm + f.u.x * 0.55, f.p.y + f.r.y * dm + f.u.y * 0.55, f.p.z + f.r.z * dm + f.u.z * 0.55);
        b.velocity.set(f.r.x * bv, f.r.y * bv, f.r.z * bv);
        b.aabbNeedsUpdate = true;

      } else if (o.k === "roller") {
        o.curU = o.u + Math.sin(t * o.spd + o.ph) * o.amp;
        o.curV = o.amp * o.spd * Math.cos(t * o.spd + o.ph);
        var dm2 = (o.curU - o.u);
        b.position.set(f.p.x + f.r.x * dm2 + f.u.x * o.r, f.p.y + f.r.y * dm2 + f.u.y * o.r, f.p.z + f.r.z * dm2 + f.u.z * o.r);
        b.velocity.set(f.r.x * o.curV, f.r.y * o.curV, f.r.z * o.curV);
        b.aabbNeedsUpdate = true;

      } else if (o.k === "press") {
        var c2 = (t * o.w + o.ph) % 1;
        var py = c2 < 0.34 ? 2.5 * (1 - c2 / 0.34) + 0.12
          : c2 < 0.48 ? 0.12
            : 0.12 + 2.5 * ((c2 - 0.48) / 0.52);
        o.plateY = py;
        b.position.set(f.p.x + up.x * (py + 0.21), f.p.y + up.y * (py + 0.21), f.p.z + up.z * (py + 0.21));
        var vy = b._prevY == null ? 0 : (py - b._prevY) / Math.max(1e-4, STEP);
        b.velocity.set(up.x * vy, up.y * vy, up.z * vy);
        b._prevY = py;
        b.aabbNeedsUpdate = true;

      } else if (o.k === "gate") {
        o.g = clamp(o.amp * Math.sin(t * o.w + o.ph), -HW + o.half + 0.1, HW - o.half - 0.1);
        o.gv = o.amp * o.w * Math.cos(t * o.w + o.ph);
        var gl = o.g - o.half, gr = o.g + o.half;
        b.shapeOffsets[0].set(gl - 14, 0, 0.5);
        b.shapeOffsets[1].set(gr + 14, 0, 0.5);
        b.velocity.set(f.r.x * o.gv, f.r.y * o.gv, f.r.z * o.gv);
        b.aabbNeedsUpdate = true;
      }
    }
  }

  // ---------------------------------------------------------------- 물리 스텝
  function simStep(dt) {
    sim.t += dt;
    updateObs(sim.t);
    if (!sim.started) return;

    var balls = sim.balls, i;
    // 선두에서 너무 멀어진 공은 아주 약하게 따라가게 민다(경로는 그대로, 무리만 한 화면에 묶는다)
    var leadS = 0;
    for (i = 0; i < balls.length; i++) { if (!balls[i].done && balls[i].s > leadS) leadS = balls[i].s; }
    for (i = 0; i < balls.length; i++) {
      var B = balls[i];
      if (B.done || !B.body) continue;
      var f = B.f || sampleFrame(B.s);
      var v = B.body.velocity;
      // 공기 저항(속도² 비례): 급경사에서도 너무 빨라지지 않게, 느린 공은 그대로 가속되게
      var spd = v.length();
      if (spd > 0.01) {
        var dk = -B.drag * spd;
        B.body.applyForce(new CANNON.Vec3(v.x * dk, v.y * dk, v.z * dk));
      }
      // 추진력(목표 속도 맞춤) 없이 내리막 중력으로만 굴러간다.
      // 거의 멈춘 공만 아주 약하게 밀어 정체를 막는다(모두 같은 속도로 달리게 하지 않음).
      var along = v.x * f.t.x + v.y * f.t.y + v.z * f.t.z;
      if (along < NUDGE_SPEED && B.h < 0.35) {
        var k = NUDGE_FORCE * (1 - Math.max(0, along) / NUDGE_SPEED);
        B.body.applyForce(new CANNON.Vec3(f.t.x * k, f.t.y * k, f.t.z * k));
      }
      // 무리 따라붙기: 선두보다 많이 뒤진 공만 부드럽게 민다(방향·경로는 물리에 맡긴다)
      var gap = (leadS - B.s) * trackLen;
      if (gap > CATCH_GAP && !B.done) {
        var ck = Math.min(CATCH_MAX, (CATCH_MAX / 3) + (gap - CATCH_GAP) * 0.9);
        B.body.applyForce(new CANNON.Vec3(f.t.x * ck, f.t.y * ck, f.t.z * ck));
      }
    }

    world.step(dt);

    // 무리 가운데 위치(선두 눌러 주기 기준)
    var liveS = [];
    for (i = 0; i < balls.length; i++) { if (!balls[i].done) liveS.push(balls[i].s); }
    if (liveS.length) { liveS.sort(function (a, b) { return a - b; }); sim.midS = liveS[Math.floor(liveS.length / 2)]; }

    for (i = 0; i < balls.length; i++) {
      var B2 = balls[i];
      if (!B2.body) continue;
      var vv = B2.body.velocity;
      var sp = vv.length();
      if (sp > 46) vv.scale(46 / sp, vv);
      computeTrack(B2);
      if (B2.h > (sim.peakH || 0)) sim.peakH = B2.h;
      // 바닥에 붙어 있을 때는 위로 튀어 오르는 속도를 죽여 공이 허공에 뜨지 않게 한다
      var fu = B2.f.u;
      var upv = vv.x * fu.x + vv.y * fu.y + vv.z * fu.z;
      if (B2.h < 0.16 && upv > 0.3) {
        var cut = upv * 0.92;
        vv.x -= fu.x * cut; vv.y -= fu.y * cut; vv.z -= fu.z * cut;
      } else if (upv > 5.5) {
        var cut2 = upv - 5.5;
        vv.x -= fu.x * cut2; vv.y -= fu.y * cut2; vv.z -= fu.z * cut2;
      }
      // 선두 혼자 너무 앞서가면 살짝만 눌러 무리가 한 화면에 모이게 한다(공을 세우지 않을 만큼만)
      if (B2.s - (sim.midS || 0) > BRAKE_GAP / trackLen) {
        var brk = Math.max(0.9, 1 - 0.012);
        vv.scale(brk, vv);
      }
      // 가드레일 안전장치: 장애물에 밀려 유리 레일을 파고들거나 넘어가지 않게 안쪽으로 되돌린다
      var lim = HW - B2.R;
      if (Math.abs(B2.u) > lim) {
        var sgn = B2.u > 0 ? 1 : -1, over = Math.abs(B2.u) - lim, f3 = B2.f, v3 = B2.body.velocity;
        B2.body.position.x -= f3.r.x * over * sgn;
        B2.body.position.y -= f3.r.y * over * sgn;
        B2.body.position.z -= f3.r.z * over * sgn;
        var vr = v3.x * f3.r.x + v3.y * f3.r.y + v3.z * f3.r.z;
        if (vr * sgn > 0) { v3.x -= 1.15 * vr * f3.r.x; v3.y -= 1.15 * vr * f3.r.y; v3.z -= 1.15 * vr * f3.r.z; }
        B2.u = sgn * lim;
      }
      if (B2.body.position.y < -3000 || B2.h < -3) { respawn(B2); continue; }
      // 바닥 안전장치: 장애물·핀에 눌려 표면 아래로 깊게 파고든 공만 표면 위로 꺼낸다(공중에 띄우지 않음)
      if (B2.h < -0.08 && B2.h > -2.0) {
        var fg = B2.f, pg = B2.body.position, vg = B2.body.velocity;
        pg.x -= fg.u.x * B2.h; pg.y -= fg.u.y * B2.h; pg.z -= fg.u.z * B2.h;
        var vng = vg.x * fg.u.x + vg.y * fg.u.y + vg.z * fg.u.z;
        if (vng < 0) { vg.x -= vng * fg.u.x; vg.y -= vng * fg.u.y; vg.z -= vng * fg.u.z; }
        B2.h = 0;
      }
      if (B2.done) continue;

      if (B2.h > -0.25 && B2.h < 0.9 && Math.abs(B2.u) < HW - B2.R + 0.3) {
        B2.safeS = B2.s;
        B2.safeU = clamp(B2.u, -HW + B2.R + 0.15, HW - B2.R - 0.15);
      }

      // 정체 탈출: 3초 동안 2유닛도 못 나아가면 바닥을 따라 옆으로 살짝 밀어 준다(위로 띄우지 않는다)
      B2.progT += dt;
      if (B2.progT > 3) {
        if (B2.s - B2.progS < 2.0 / trackLen) {
          B2.stuckN = (B2.stuckN || 0) + 1;
          var ff = B2.f;
          B2.body.wakeUp();
          if (B2.stuckN >= 3) {
            // 세 번 밀어도 못 나오면 안전한 바닥 자리로 조용히 옮긴다(높이 띄우지 않음)
            var rs = Math.min(0.995, B2.safeS + 6 / trackLen);
            var rp = worldAt(rs, clamp(B2.safeU * 0.6, -HW + B2.R + 0.3, HW - B2.R - 0.3), B2.R + 0.005);
            var rf = sampleFrame(rs);
            B2.body.position.set(rp.x, rp.y, rp.z);
            B2.body.velocity.set(rf.t.x * 4.5, rf.t.y * 4.5, rf.t.z * 4.5);
            B2.body.angularVelocity.set(0, 0, 0);
            B2.idx = Math.round(rs * SAMPLES);
            B2.s = rs; B2.h = 0; B2.f = rf; B2.stuckN = 0; B2.progS = rs;
          } else {
            var dir = B2.u > 0.5 ? -1 : 1;       // 레일에 붙어 있으면 중앙 쪽으로
            var sv = B2.body.velocity, a0 = sv.x * ff.t.x + sv.y * ff.t.y + sv.z * ff.t.z;
            var want = Math.max(a0, 4.5);
            sv.x = ff.t.x * want + ff.r.x * dir * 2.5;
            sv.y = ff.t.y * want;
            sv.z = ff.t.z * want + ff.r.z * dir * 2.5;
            B2.body.angularVelocity.set(0, 0, 0);
          }
        } else { B2.stuckN = 0; }
        B2.progS = B2.s; B2.progT = 0;
      }

      if (B2.s >= FIN_S) {
        B2.done = true; B2.place = sim.finished.length + 1; B2.time = sim.t;
        sim.finished.push(B2.who);
        B2.body.collisionFilterGroup = G_DONE;
        B2.body.collisionFilterMask = G_TRACK | G_OBS | G_WALL | G_DONE;
        B2.body.allowSleep = true;
      }
    }
  }

  function respawn(B) {
    if (!B.body) return;
    sim.respawns = sim.respawns || [];
    if (sim.respawns.length < 40) sim.respawns.push({ n: B.name, s: +B.s.toFixed(3), u: +B.u.toFixed(2), h: +B.h.toFixed(2), t: +sim.t.toFixed(1), x: +B.body.position.x.toFixed(1), y: +B.body.position.y.toFixed(1), z: +B.body.position.z.toFixed(1), vy: +B.body.velocity.y.toFixed(1) });
    var p = worldAt(B.safeS, B.safeU, B.R + 0.005);
    var f = sampleFrame(B.safeS);
    B.body.position.set(p.x, p.y, p.z);
    B.body.velocity.set(f.t.x * 4.5, f.t.y * 4.5, f.t.z * 4.5);
    B.body.angularVelocity.set(0, 0, 0);
    B.body.quaternion.set(0, 0, 0, 1);
    B.body.wakeUp();
    B.idx = Math.round(B.safeS * SAMPLES);
    B.s = B.safeS; B.u = B.safeU; B.h = 0; B.vs = 4.5; B.vu = 0; B.f = frames[B.idx];
    B.stuckN = 0; B.progS = B.safeS; B.progT = 0;
  }

  function standings() {
    var live = sim.balls.filter(function (B) { return !B.done; }).sort(function (a, b) { return b.s - a.s; });
    return sim.finished.concat(live.map(function (B) { return B.who; }));
  }

  // ---------------------------------------------------------------- 카메라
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
        if (up < RAIL_H + 0.55) return true;
      }
    }
    return false;
  }

  function sync3D(dt) {
    if (!THREE || !sim) return;
    if (gateMesh) {
      if (sim.started) { gateMesh.material.opacity = Math.max(0, gateMesh.material.opacity - 3 * dt); gateMesh.visible = gateMesh.material.opacity > 0.02; }
      else { gateMesh.visible = true; gateMesh.material.opacity = 0.75; }
    }
    // 장애물 그림자를 물리 바디와 같은 자세로
    obsMeshes.forEach(function (om) {
      var o = om.o, m = om.mesh, ex = om.extra;
      if (!ex) return;
      if (o.k === "hammer" || o.k === "rotor") {
        m.quaternion.copy(ex.q);
        m.rotateZ(o.ang || 0);
      } else if (o.k === "seesaw" || o.k === "door") {
        m.quaternion.copy(ex.q);
        m.rotateZ(o.th || 0);
      } else if (o.k === "block") {
        m.position.copy(ex.base).addScaledVector(ex.f.r, (o.curU || 0) - o.u);
      } else if (o.k === "roller") {
        m.position.copy(ex.base).addScaledVector(ex.f.r, (o.curU || 0) - o.u);
        m.rotateY(((o.curV || 0) * dt) / o.r);
      } else if (o.k === "press") {
        ex.plate.position.z = (o.plateY || 2.6) + 0.21;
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
    // 구슬: 물리 바디 위치·회전 그대로
    ballMeshes.forEach(function (bm) {
      var B = bm.B;
      if (!B.body) return;
      bm.mesh.position.set(B.body.position.x, B.body.position.y, B.body.position.z);
      bm.mesh.quaternion.set(B.body.quaternion.x, B.body.quaternion.y, B.body.quaternion.z, B.body.quaternion.w);
    });

    // ---- 드론 카메라: 무리 전체(선두~45유닛)를 담고, 마지막 공 뒤로 여유 있게 물러난다
    var live = sim.balls.filter(function (B) { return !B.done; });
    var focusS = START_S, focusU = 0, focusSpd = 0, camBack = 18, height = 10, lookAhead = 8, endMode = false;
    if (live.length) {
      var lead = live.reduce(function (p, q) { return q.s > p.s ? q : p; });
      var tail = live.reduce(function (p, q) { return q.s < p.s ? q : p; });
      endMode = (mode === "last" && sim.finished.length > 0);
      var anchor = endMode ? tail : lead;
      var minS = 1, maxS = 0, usum = 0, nn = 0;
      live.forEach(function (B) {
        if (endMode || B.s >= anchor.s - 70 / trackLen) {
          if (B.s < minS) minS = B.s;
          if (B.s > maxS) maxS = B.s;
          usum += B.u; nn++;
        }
      });
      if (!nn) { minS = maxS = anchor.s; usum = anchor.u; nn = 1; }
      var spreadU = Math.max(0, (maxS - minS) * trackLen);
      // 카메라는 무리 뒤쪽(꼬리에서 40% 지점)을 잡고, 무리가 퍼지면 뒤로 물러나 모두 한 화면에 담는다
      focusS = endMode ? tail.s : (minS + (maxS - minS) * 0.4);
      focusU = usum / nn;
      camBack = Math.min(50, 16 + spreadU * 0.45);
      height = Math.min(22, 9.5 + spreadU * 0.16 + (live.length > 16 ? 1.2 : 0));
      lookAhead = endMode ? 7 : 12;
      focusSpd = anchor.vs;
    } else {
      focusS = FIN_S - 0.006;
      focusU = 0; camBack = 15; height = 9; lookAhead = 6;
    }

    var curve = curveAhead(focusS, 34);
    var tight = Math.min(1, curve.a / 0.011);
    var sideSign = curve.m > 0.0015 ? -1 : curve.m < -0.0015 ? 1 : 0;
    var idle = phase === "idle" || phase === "count";
    var sideOut = idle || !live.length ? 0 : sideSign * 1.8;

    camDbg.dist = camBack; camDbg.height = height; camDbg.zoom = tight;

    // 공들이 달리는 방향의 '뒤'에 띄운다(스플라인을 거꾸로 따라가면 헤어핀에서 다른 구간이 잡힌다)
    var ff0 = sampleFrame(focusS);
    var centerP = ff0.p.clone().addScaledVector(ff0.r, focusU * 0.45);
    var targetPos = centerP.clone().addScaledVector(ff0.t, -camBack).addScaledVector(ff0.u, height).addScaledVector(ff0.r, sideOut);
    var targetLook = centerP.clone().addScaledVector(ff0.t, lookAhead).addScaledVector(ff0.u, 1.1).addScaledVector(ff0.r, focusU * 0.2);

    if (!idle) {
      var sFrom = clamp(focusS - (camBack + 6) / trackLen, 0, 1);
      var sTo = clamp(focusS + (lookAhead + 6) / trackLen, 0, 1);
      for (var it = 0; it < 6 && rayBlocked(targetPos, targetLook, sFrom, sTo); it++) {
        targetPos.addScaledVector(ff0.u, 2.5);
      }
    }

    if (!camPos || !camReady) { camPos = targetPos.clone(); camLook = targetLook.clone(); camReady = true; }
    var kp = 1 - Math.exp(-7.5 * Math.min(dt, 0.05));
    var kl = 1 - Math.exp(-10 * Math.min(dt, 0.05));
    camPos.lerp(targetPos, kp);
    camLook.lerp(targetLook, kl);
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    var wantFov = (idle ? 58 : 60) + Math.min(5, Math.abs(focusSpd) * 0.22) + (tight > 0.5 ? 2.5 : 0);
    camFov += (wantFov - camFov) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - camFov) > 0.05) { camera.fov = camFov; camera.updateProjectionMatrix(); }

    renderer.render(scene, camera);
  }

  // ---------------------------------------------------------------- 이름표 + 미니맵
  function drawOverlay() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (!THREE || !sim) return;

    // 모든 구슬 이름표: 화면에서 절대 사라지지 않는다. 배경 없이 얇은 외곽선 + 진한 글씨.
    // 공 바로 위/옆 8방향의 가까운 자리에 붙이고(자리 기억으로 떨림 없이), 자리가 겹치면
    // 공 둘레를 조금씩 넓혀 빈자리를 찾는다. 화면 밖·카메라 뒤로 간 공은 화면 가장자리로 끌어와
    // 거기에 이름표를 붙인다(공 색 점 + 바깥 방향 표시).
    var v = new THREE.Vector3(), vUp = new THREE.Vector3(), vw = new THREE.Vector3();
    var camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    var TOP = 46, RIGHT = 18, SIDE = 3, BOT = 5;
    var items = [], circles = [], offs = [];
    ballMeshes.forEach(function (bm) {
      var B = bm.B;
      var pos = bm.mesh.position;
      vw.copy(pos).applyMatrix4(camera.matrixWorldInverse);
      var behind = vw.z > -0.35;
      var x = 0, y = 0, rpx = 0, onScreen = false;
      if (!behind) {
        v.copy(pos).project(camera);
        x = (v.x + 1) * 0.5 * cssW; y = (1 - v.y) * 0.5 * cssH;
        vUp.copy(pos).addScaledVector(camUp, B.R).project(camera);
        rpx = Math.max(2, Math.abs(vUp.y - v.y) * 0.5 * cssH);
        onScreen = v.z < 1 && x > 6 && x < cssW - 6 && y > TOP && y < cssH - BOT - 4;
      }
      var d = camera.position.distanceTo(pos);
      if (onScreen) {
        circles.push({ x: x, y: y, r: rpx });
        items.push({ B: B, x: x, y: y, r: rpx, d: d });
      } else {
        // 화면 밖/카메라 뒤: 아래쪽 이름 띰에 모아 둔다(공이 화면에 없어도 이름은 반듬 보인다)
        offs.push({ B: B, d: d });
      }
    });
    items.sort(function (a, b) { return b.d - a.d; });   // 먼 것부터 그려 가까운 이름표가 위로
    function hitsBall(x0, y0, x1, y1, c) {
      var nx = Math.max(x0, Math.min(c.x, x1)), ny = Math.max(y0, Math.min(c.y, y1));
      var dx = c.x - nx, dy = c.y - ny;
      return dx * dx + dy * dy < c.r * c.r;
    }
    function clampRect(cx, cy, bw, bh) {
      cx = clamp(cx, RIGHT + bw / 2, cssW - RIGHT - bw / 2);
      cy = clamp(cy, TOP + bh / 2, cssH - BOT - bh / 2);
      return { x0: cx - bw / 2, y0: cy - bh / 2, x1: cx + bw / 2, y1: cy + bh / 2, cx: cx, cy: cy };
    }
    var placed = [];
    function isFree(rc) {
      for (var q = 0; q < placed.length; q++) {
        var pr = placed[q];
        if (rc.x0 < pr.x1 + 1 && rc.x1 > pr.x0 - 1 && rc.y0 < pr.y1 + 1 && rc.y1 > pr.y0 - 1) return false;
      }
      for (var c2 = 0; c2 < circles.length; c2++) if (hitsBall(rc.x0, rc.y0, rc.x1, rc.y1, circles[c2])) return false;
      return true;
    }
    // 공 주위 8방향: 위 → 위양옆 → 좌우 → 아래 순으로 가까운 자리부터
    var DIRS = [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1]];

    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    labelStats = [];
    items.forEach(function (it) {
      var B = it.B;
      var fs = clamp(12.5 - it.d * 0.011, 10.5, 12.2);
      ctx.font = "800 " + fs.toFixed(1) + "px Pretendard Variable,Pretendard,sans-serif";
      var m = ctx.measureText(B.name);
      var tw = m.width;
      var asc = m.actualBoundingBoxAscent || fs * 0.78, desc = m.actualBoundingBoxDescent || fs * 0.22;
      var fh = asc + desc;
      var bw = tw + 4, bh = fh + 2;
      // 기억한 자리부터 8방향을 차례로 시도한다
      var pref = (B.lblSlot || 0) % DIRS.length, order = [];
      for (var k = 0; k < DIRS.length; k++) order.push(k === 0 ? pref : (k <= pref ? k - 1 : k));
      var chosen = -1, rect = null;
      for (var oi = 0; oi < order.length; oi++) {
        var si = order[oi], dxx = DIRS[si][0], dyy = DIRS[si][1];
        var cx = it.x + dxx * (it.r + 2.5 + (dxx ? bw / 2 : 0));
        var cy = it.y + dyy * (it.r + 2.5 + (dyy ? bh / 2 : 0));
        var rc = clampRect(cx, cy, bw, bh);
        if (isFree(rc)) { chosen = si; rect = rc; break; }
      }
      if (!rect) {
        // 공 바로 옆이 붐비면 공 둘레를 조금씩 넓혀 가며 화면 안의 빈자리를 찾는다 (16방향)
        var r0 = Math.max(bw, bh) / 2 + it.r + 4;
        var found = false;
        for (var rr = r0; rr <= 460 && !found; rr += 4) {
          for (var a = 0; a < 16; a++) {
            var ang = a * Math.PI / 8;
            var rc2 = clampRect(it.x + Math.cos(ang) * rr, it.y + Math.sin(ang) * rr, bw, bh);
            if (isFree(rc2)) { rect = rc2; found = true; break; }
          }
        }
      }
      if (!rect) {
        // 그래도 자리가 없을 만큼 붐비면 숨기지 않고 기억한 자리에 그린다
        var si2 = (B.lblSlot || 0) % DIRS.length;
        var d2x = DIRS[si2][0], d2y = DIRS[si2][1];
        rect = clampRect(it.x + d2x * (it.r + 2.5 + (d2x ? bw / 2 : 0)), it.y + d2y * (it.r + 2.5 + (d2y ? bh / 2 : 0)), bw, bh);
        chosen = si2;
      }
      if (chosen >= 0) B.lblSlot = chosen;
      placed.push(rect);

      // 공에서 이름표까지 가는 가는 지시선(멀리 밀렸을 때만)
      var ex = rect.cx - it.x, ey = rect.cy - it.y, el = Math.sqrt(ex * ex + ey * ey) || 1;
      if (el > it.r + 7) {
        ctx.strokeStyle = "rgba(20,32,48,0.3)"; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(it.x + (ex / el) * (it.r + 1.5), it.y + (ey / el) * (it.r + 1.5));
        ctx.lineTo(it.x + (ex / el) * (el - bh * 0.35), it.y + (ey / el) * (el - bh * 0.35));
        ctx.stroke();
      }
      var tx = rect.cx, ty = rect.y0 + 1 + asc;
      ctx.lineWidth = 3.0; ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.strokeText(B.name, tx, ty);
      ctx.lineWidth = 1.0; ctx.strokeStyle = "rgba(20,32,48,0.5)";
      ctx.strokeText(B.name, tx, ty);
      ctx.fillStyle = "#141f2e";
      ctx.fillText(B.name, tx, ty);
      labelStats.push(B.name);
    });

    // 화면에 없는 공(카메라 뒤·화면 밖)은 아래쪽 띠에 이름 칩으로 모아 보여 준다 — 하나도 숨기지 않는다
    if (offs.length) {
      offs.sort(function (a, b) { return b.B.s - a.B.s; });
      var fs2 = 11, padX = 7, dotR = 3.4, gapC = 5, chipH = 19;
      ctx.font = "800 " + fs2 + "px Pretendard Variable,Pretendard,sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      var rows = [], cur = [], curW = 0, maxW = cssW - RIGHT - SIDE - 8;
      offs.forEach(function (o) {
        var w = padX * 2 + dotR * 2 + gapC + ctx.measureText(o.B.name).width;
        if (curW + w > maxW && cur.length) { rows.push(cur); cur = []; curW = 0; }
        cur.push({ o: o, w: w });
        curW += w + 4;
      });
      if (cur.length) rows.push(cur);
      // 한 줄 총폭이 화면을 넘으면 반으로 쪼갠다(칩이 화면 밖으로 잘리지 않게)
      var rowTot = function (r) { var t = 0; r.forEach(function (c) { t += c.w + 4; }); return t - 4; };
      for (var gi = rows.length - 1; gi >= 0; gi--) {
        if (rowTot(rows[gi]) > maxW && rows[gi].length > 1) {
          var half = Math.ceil(rows[gi].length / 2);
          rows.splice(gi, 1, rows[gi].slice(half), rows[gi].slice(0, half));
        }
      }
      // 안내 알약(아래 16px)이 있을 때는 그 위로 비켜 그린다
      var baseY = cssH - ((phase === "idle" || phase === "count") ? 58 : 5) - chipH / 2;
      for (var ri2 = rows.length - 1, yy = baseY; ri2 >= 0; ri2--, yy -= chipH + 4) {
        var row = rows[ri2], total = 0;
        row.forEach(function (c) { total += c.w + 4; });
        total -= 4;
        var xx = clamp(cssW / 2 - total / 2, RIGHT + 4, Math.max(RIGHT + 4, cssW - RIGHT - total));
        row.forEach(function (c) {
          var B3 = c.o.B;
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          roundRect(xx, yy - chipH / 2, c.w, chipH, 9); ctx.fill();
          ctx.strokeStyle = "rgba(20,32,48,0.14)"; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); ctx.arc(xx + padX + dotR, yy, dotR, 0, 6.2832);
          ctx.fillStyle = B3.col; ctx.fill();
          ctx.fillStyle = "#141f2e";
          ctx.fillText(B3.name, xx + padX + dotR * 2 + gapC, yy + 0.5);
          labelStats.push(B3.name);
          xx += c.w + 4;
        });
      }
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    }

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
  var rankNameSig = "", rankEms = [];
  function updateRank(now) {
    if (now - rankAt < 150 || phase !== "run") return;
    rankAt = now;
    var s = standings(), n = s.length, items = [];
    for (var k = 0; k < Math.min(3, n); k++) items.push([k + 1 + "", s[k]]);
    if (mode === "last" && n > 3) items.push(["꼴찌", s[n - 1]]);
    var str = items.map(function (x) { return x[0] + ":" + x[1]; }).join("|");
    if (str === rankStr) return;
    rankStr = str;
    var nameSig = items.map(function (x) { return x[1]; }).join("|");
    if (nameSig === rankNameSig && rankEms.length === items.length) {
      // 같은 멤버가 계속 상위권이면 숫자만 바꾼다(알약이 다시 나타나는 애니메이션으로 깜빡이지 않게)
      for (var q = 0; q < items.length; q++) if (rankEms[q].textContent !== items[q][0]) rankEms[q].textContent = items[q][0];
      return;
    }
    rankNameSig = nameSig;
    rankEl.innerHTML = items.map(function (x) {
      return '<span class="' + (x[0] === "꼴찌" ? "last" : "") + '"><em>' + x[0] + '</em><i style="background:' + cols[x[1]] + '"></i>' + esc(names[x[1]]) + "</span>";
    }).join("");
    rankEms = Array.prototype.slice.call(rankEl.querySelectorAll("em"));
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
    if (sim && !paused) {
      acc += dt;
      var k = 0;
      while (acc >= STEP && k < 6) { simStep(STEP); acc -= STEP; k++; }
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

  // ---------------------------------------------------------------- 씬 구성(레이스마다)
  function build() {
    assign();
    sim = createSim();
    decided = null; finCount = 0; confetti = []; camPos = null; camLook = null; camReady = false;
    camBias = 0; camBiasTarget = 0; camBiasT = 0;
    rebuildMeshes();
    updateObs(0);
  }

  function clearDynamic() {
    obsMeshes.forEach(function (om) { scene.remove(om.mesh); disposeGeo(om.mesh, false); });
    ballMeshes.forEach(function (bm) { scene.remove(bm.mesh); disposeGeo(bm.mesh, true); });
    obsMeshes = []; ballMeshes = []; obsByBody = {};
    simBodies.forEach(function (b) { world.removeBody(b); });
    simBodies = [];
  }

  function rebuildMeshes() {
    if (!THREE || !scene || !sim || !world) return;
    clearDynamic();
    sim.obs.forEach(function (o) { buildObstacle(o); });
    sim.balls.forEach(buildBall);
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
    resEl.innerHTML = ""; actEl.hidden = true; hintEl.hidden = true; rankEl.innerHTML = ""; rankStr = ""; rankNameSig = ""; rankEms = [];
    var top = stage.getBoundingClientRect().top;
    if (top < 90 || top > window.innerHeight * 0.35) stage.scrollIntoView({ behavior: "smooth", block: "start" });
    wake(1e9);
    ["3", "2", "1", "GO!"].forEach(function (s, k) {
      setTimeout(function () {
        cntEl.textContent = s; cntEl.className = "rcount on" + (s === "GO!" ? " go" : "");
        buzz(s === "GO!" ? 60 : 15);
        if (s === "GO!") {
          sim.started = true; phase = "run";
          sim.balls.forEach(function (B) {
            var f = sampleFrame(B.s);
            B.body.wakeUp();
            // 공마다 다른 미세 초기 속도 + 약간의 좌우 기울기
            B.body.velocity.set(f.t.x * B.launch + f.r.x * B.lat0, f.t.y * B.launch, f.t.z * B.launch + f.r.z * B.lat0);
          });
        }
      }, 200 + k * 700);
    });
    setTimeout(function () { cntEl.className = "rcount"; }, 200 + 3 * 700 + 550);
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

  // ---------------------------------------------------------------- 검증용 훅
  function summary() {
    if (!sim) return null;
    var live = sim.balls.filter(function (B) { return !B.done; });
    var hs = sim.balls.map(function (B) { return B.h; });
    return {
      t: +sim.t.toFixed(2), started: sim.started, finished: sim.finished.length, live: live.length,
      times: sim.balls.filter(function (B) { return B.done; }).map(function (B) { return { n: B.name, t: +B.time.toFixed(1) }; })
        .sort(function (a, b) { return a.t - b.t; }),
      minH: +Math.min.apply(null, hs).toFixed(2), maxH: +Math.max.apply(null, hs).toFixed(2),
      peakH: +(sim.peakH || 0).toFixed(2),
      offTrack: sim.balls.filter(function (B) { return B.h < -1 || Math.abs(B.u) > HW; }).map(function (B) { return B.name; }),
      respawns: sim.respawns,
      hits: sim.hitCount
    };
  }
  window.__droneRace = {
    sim: function () { return sim; },
    phase: function () { return phase; },
    cam: function () { return { fov: camera ? camera.fov : 0, dist: camDbg.dist, height: camDbg.height, zoom: camDbg.zoom }; },
    stats: function () { return sim ? sim.hitCount : {}; },
    tracks: function () { return trackLen; },
    labels: function () { return { at: sim ? +sim.t.toFixed(2) : 0, n: labelStats.length, names: labelStats.slice() }; },
    bodies: function () { return world ? world.bodies.length : 0; },
    pause: function (v) { paused = !!v; if (!v) wake(1200); return paused; },
    cameraPos: function () {
      if (!camera) return null;
      var v = new THREE.Vector3();
      return {
        pos: [+camera.position.x.toFixed(1), +camera.position.y.toFixed(1), +camera.position.z.toFixed(1)],
        look: camLook ? [+camLook.x.toFixed(1), +camLook.y.toFixed(1), +camLook.z.toFixed(1)] : null,
        fov: +camera.fov.toFixed(1)
      };
    },
    screen: function () {
      if (!camera || !sim) return [];
      var v = new THREE.Vector3();
      return sim.balls.map(function (B) {
        v.set(B.body.position.x, B.body.position.y, B.body.position.z);
        var d = camera.position.distanceTo(v);
        v.project(camera);
        return { n: B.name, x: +((v.x + 1) * 0.5 * cssW).toFixed(0), y: +((1 - v.y) * 0.5 * cssH).toFixed(0), d: +d.toFixed(1), s: +B.s.toFixed(3) };
      });
    },
    renderOnce: function () { if (THREE && sim) { sync3D(1 / 60); drawOverlay(); } return sim ? +sim.t.toFixed(2) : 0; },
    summary: summary,
    tune: function (o) {
      if (o && o.grav != null) { GRAV = o.grav; if (world) world.gravity.set(0, GRAV, 0); }
      if (o && o.drag != null && sim) sim.balls.forEach(function (B) { B.drag = o.drag; });
      if (o && o.nudge != null) NUDGE_SPEED = o.nudge;
      if (o && o.nf != null) NUDGE_FORCE = o.nf;
      if (o && o.ld != null && sim) sim.balls.forEach(function (B) { B.ld = o.ld; B.body.linearDamping = o.ld; });
      if (o && o.cgap != null) CATCH_GAP = o.cgap;
      if (o && o.cmax != null) CATCH_MAX = o.cmax;
      if (o && o.bgap != null) BRAKE_GAP = o.bgap;
      if (o && o.ad != null && sim) sim.balls.forEach(function (B) { B.ad = o.ad; B.body.angularDamping = o.ad; });
      return { grav: GRAV, drag: sim && sim.balls[0] ? sim.balls[0].drag : 0, nudge: NUDGE_SPEED, nf: NUDGE_FORCE };
    },
    trackCheck: function () {
      if (!THREE || !floorBodies.length || !frames.length) return null;
      // 각 프레임의 트랙 표면점이 바닥 볼록 다면체 표면(최대 면 거리 ≈ 0) 위에 있는지 확인한다
      var maxOutside = 0, maxBelow = 0, at = -1;
      for (var i = 0; i < SAMPLES; i += 3) {
        var fr = frames[i];
        var bb = floorBodies[i], sh = bb.shapes[0];
        var lx = fr.p.x - bb.position.x, ly = fr.p.y - bb.position.y, lz = fr.p.z - bb.position.z;
        var top = -1e9, bottom = 1e9;
        for (var f = 0; f < sh.faces.length; f++) {
          var n = sh.faceNormals[f], v0 = sh.vertices[sh.faces[f][0]];
          var dist = n.x * (lx - v0.x) + n.y * (ly - v0.y) + n.z * (lz - v0.z);
          if (dist > top) top = dist;
          if (dist < bottom) bottom = dist;
        }
        if (top > maxOutside) { maxOutside = top; at = i; }
        if (-bottom > maxBelow) maxBelow = -bottom;
      }
      return { maxOutside: +maxOutside.toFixed(4), maxDepth: +maxBelow.toFixed(4), atS: +(at / SAMPLES).toFixed(3), floors: floorBodies.length, rails: trackBodies.length - floorBodies.length };
    },
    advance: function (sec) {
      if (!sim) return null;
      var n = Math.round(sec / STEP);
      for (var i = 0; i < n; i++) simStep(STEP);
      return +sim.t.toFixed(2);
    },
    sample: function () {
      if (!sim) return [];
      return sim.balls.map(function (B) { return { n: B.name, s: +B.s.toFixed(4), u: +B.u.toFixed(2), h: +B.h.toFixed(2), vs: +B.vs.toFixed(1), done: B.done }; });
    },
    headless: function (sec) {
      if (!sim) return null;
      sim.started = true;
      sim.balls.forEach(function (B) {
        var f = sampleFrame(B.s);
        B.body.wakeUp();
        B.body.velocity.set(f.t.x * B.launch + f.r.x * B.lat0, f.t.y * B.launch, f.t.z * B.launch + f.r.z * B.lat0);
      });
      var n = Math.round(sec / STEP);
      for (var i = 0; i < n; i++) simStep(STEP);
      return summary();
    }
  };

  // ---------------------------------------------------------------- 부팅: three.js + cannon-es (전부 로컬 파일)
  var SELF = (document.currentScript && document.currentScript.src) || "";
  var JSBASE = SELF ? SELF.replace(/[?#].*$/, "").replace(/[^\/]*$/, "") : "";
  Promise.all([
    import(JSBASE + "vendor/three.module.js"),
    import(JSBASE + "vendor/cannon-es.js")
  ]).then(function (mods) {
    var T = mods[0], C = mods[1];
    THREE = T; CANNON = C;
    glc = document.createElement("canvas"); glc.className = "rgl"; glc.setAttribute("aria-hidden", "true");
    stage.insertBefore(glc, cv);
    renderer = new T.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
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
    glc.addEventListener("webglcontextlost", function (e) { e.preventDefault(); }, false);
    glc.addEventListener("webglcontextrestored", function () {
      try {
        renderer.setClearColor("#eef3fa");
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.shadowMap.enabled = true;
        camReady = false; camPos = null; camLook = null;
        if (trackRoot) { scene.remove(trackRoot); disposeGeo(trackRoot, false); trackRoot = null; }
        MATS = null; gateMesh = null;
        buildTrackGeometry();
        fit(); wake(1500);
      } catch (err) {}
    }, false);
    buildSpline(T);
    buildTrackGeometry();
    initWorld();
    fit();
    build();
    wake(1500);
  }).catch(function (err) {
    if (window.console) console.error("드론 레이스 3D 로드 실패", err);
    var hint = el.querySelector(".rhint");
    if (hint) hint.textContent = "3D 화면을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.";
  });
})();
