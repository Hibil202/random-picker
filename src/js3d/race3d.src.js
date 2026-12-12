// 골라줘 구슬 레이스 3D 화면 (three.js). 물리는 race-core.js(2D)가 맡고, 여기서는 입체로 그리기만 함.
// 빌드: python3 build.py 가 esbuild 로 묶어 src/js/race3d.js 를 만듦 (window.GollaRace3D)
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Object3D, Color, Vector3, Quaternion,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PlaneGeometry, BoxGeometry, CylinderGeometry, SphereGeometry,
  TorusGeometry, CircleGeometry, Shape, ExtrudeGeometry, CanvasTexture, RepeatWrapping, SRGBColorSpace, PCFSoftShadowMap,
  NeutralToneMapping, HemisphereLight, DirectionalLight, PMREMGenerator, DoubleSide
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

var D = 24;          // 장애물 두께(앞뒤 깊이)
var FOV = 40, PITCH = 0.2, HALFW = 190;

export function create(canvas) {
  var renderer;
  try {
    renderer = new WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: "high-performance" });
    if (!renderer.getContext()) return null;
  } catch (e) { return null; }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  var scene = new Scene();
  var pm = new PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  pm.dispose();

  var cam = new PerspectiveCamera(FOV, 1, 20, 5000);
  var hemi = new HemisphereLight(0xffffff, 0x9aa3b2, 0.7);
  var sun = new DirectionalLight(0xffffff, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  var sc = sun.shadow.camera;
  sc.left = -300; sc.right = 300; sc.top = 420; sc.bottom = -420; sc.near = 50; sc.far = 1500;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = 4;
  scene.add(hemi, sun, sun.target);

  var W = 1, H = 1, course = null, race = null, theme = {}, mats = null;
  var tmpO = new Object3D(), tmpV = new Vector3(), tmpQ = new Quaternion(), axis = new Vector3(), ident = new Quaternion();

  function X(x) { return x - 180; }
  function Y(y) { return -y; }
  function std(c, o) { return new MeshStandardMaterial(Object.assign({ color: new Color(c), roughness: 0.42, metalness: 0 }, o || {})); }
  function shadowy(m) { m.castShadow = true; m.receiveShadow = true; return m; }
  function canvasTex(w, h, fn) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    fn(c.getContext("2d"), w, h);
    var t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
  }

  function makeMats(th) {
    var dark = th.dark;
    return {
      board: std(dark ? "#18191d" : "#eef1f5", { roughness: 0.95 }),
      piece: std(dark ? "#3d414c" : "#ffffff", { roughness: 0.32 }),
      wall: std(dark ? "#2a2d35" : "#e3e7ec", { roughness: 0.6 }),
      peg: std(dark ? "#8b93a1" : "#c3cad3", { roughness: 0.22, metalness: 0.75 }),
      bumper: new MeshPhysicalMaterial({ color: new Color("#ff5c8d"), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }),
      ring: new MeshStandardMaterial({ color: new Color("#ffffff"), emissive: new Color("#ffffff"), emissiveIntensity: 0.2, roughness: 0.3 }),
      mill: new MeshPhysicalMaterial({ color: new Color(th.brand || "#3182f6"), roughness: 0.3, clearcoat: 0.8 }),
      hub: std(dark ? "#e5e8eb" : "#ffffff", { roughness: 0.3 }),
      paddle: new MeshPhysicalMaterial({ color: new Color("#ff9500"), roughness: 0.3, clearcoat: 0.8 }),
      seesaw: new MeshPhysicalMaterial({ color: new Color("#12b5a5"), roughness: 0.3, clearcoat: 0.8 }),
      jump: new MeshPhysicalMaterial({ color: new Color("#ff9500"), roughness: 0.35, clearcoat: 0.6, emissive: new Color("#ff7a00"), emissiveIntensity: 0 }),
      steel: std("#4e5968", { roughness: 0.28, metalness: 0.8 }),
      head: new MeshPhysicalMaterial({ color: new Color("#7048e8"), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 }),
      band: std("#ffd43b", { roughness: 0.35, metalness: 0.2 }),
      gate: new MeshStandardMaterial({ color: new Color(dark ? "#9aa0ab" : "#8b95a1"), transparent: true, opacity: 0.55, roughness: 0.4 }),
      wedge: std(dark ? "#3d414c" : "#ffffff", { roughness: 0.32 })
    };
  }

  function dispose(obj) {
    obj.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      var m = o.material;
      if (m) (Array.isArray(m) ? m : [m]).forEach(function (mm) { if (mm.map) mm.map.dispose(); if (!mats || Object.keys(mats).every(function (k) { return mats[k] !== mm; })) mm.dispose(); });
    });
  }

  function rbox(w, h, d, r, mat) {
    return shadowy(new Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.max(0.5, Math.min(r, w / 2 - 0.1, h / 2 - 0.1, d / 2 - 0.1))), mat));
  }

  // ---------------------------------------------------------------- 코스 만들기
  function build(r, th, info) {
    if (course) { scene.remove(course.root); dispose(course.root); Object.keys(mats).forEach(function (k) { mats[k].dispose(); }); }
    race = r; theme = th; mats = makeMats(th);
    var FIN = r.FINISH, R = r.R;
    var root = new Group();
    var C = { root: root, bumpers: [], mills: [], movers: [], boosts: [], jumps: [], portals: [], balls: [], gate: null };
    renderer.setClearColor(mats.board.color);

    var board = new Mesh(new PlaneGeometry(1400, FIN + 1600), mats.board);
    board.position.set(0, Y(FIN / 2), 0); board.receiveShadow = true; root.add(board);

    // 결승 체크 무늬와 글씨
    var fin = new Mesh(new PlaneGeometry(344, 24), new MeshBasicMaterial({ map: canvasTex(688, 48, function (g) {
      for (var i = 0; i < 29; i++) for (var j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? (th.dark ? "#e5e8eb" : "#191f28") : (th.dark ? "#18191d" : "#ffffff"); g.fillRect(i * 24, j * 24, 24, 24); }
    }) }));
    fin.position.set(0, Y(FIN), 0.4); root.add(fin);
    var ft = new Mesh(new PlaneGeometry(120, 24), new MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(480, 96, function (g, w, h) {
      g.font = "800 56px Pretendard Variable,Pretendard,-apple-system,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = th.dark ? "#8b95a1" : "#8b95a1"; g.fillText("FINISH", w / 2, h / 2 + 2);
    }) }));
    ft.position.set(0, Y(FIN + 28), 0.4); root.add(ft);
    // 도착한 공이 놓이는 선반
    var per = Math.floor((r.W - 30) / (R * 2 + 4)), rows = Math.ceil(r.balls.length / per);
    var tray = rbox(344, 6, D, 3, mats.wall);
    tray.position.set(0, Y(FIN + 52 + (rows - 1) * (R * 2 + 4) + R + 4), D / 2); root.add(tray);

    var pegs = [];
    r.shapes.forEach(function (s) {
      if (s.k === "seg" || s.k === "lip" || s.k === "wall") {
        var dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.sqrt(dx * dx + dy * dy);
        var wall = s.k === "wall";
        var m = rbox(len + s.th, s.th, wall ? D + 8 : D, wall ? 3 : s.th / 2, wall ? mats.wall : mats.piece);
        m.position.set(X((s.x1 + s.x2) / 2), Y((s.y1 + s.y2) / 2), (wall ? D + 8 : D) / 2);
        m.rotation.z = -Math.atan2(dy, dx);
        root.add(m);
      } else if (s.k === "peg") pegs.push(s);
      else if (s.k === "bumper") {
        var g = new Group();
        var body = shadowy(new Mesh(new CylinderGeometry(s.r, s.r, D + 4, 36), mats.bumper));
        body.rotation.x = Math.PI / 2; body.position.z = (D + 4) / 2;
        var ring = new Mesh(new TorusGeometry(s.r * 0.58, s.r * 0.13, 10, 32), mats.ring.clone());
        ring.position.z = D + 4.2;
        g.add(body, ring);
        g.position.set(X(s.x), Y(s.y), 0);
        root.add(g);
        C.bumpers.push({ s: s, g: g, ring: ring });
      } else if (s.k === "gate") {
        var gm = new Mesh(new BoxGeometry(r.W - 20, 4, D), mats.gate);
        gm.position.set(0, Y(s.y), D / 2); root.add(gm); C.gate = gm;
      } else if (s.k === "wedge") {
        var sh = new Shape();
        s.pts.forEach(function (p, i) { if (i) sh.lineTo(X(p[0]), Y(p[1])); else sh.moveTo(X(p[0]), Y(p[1])); });
        var wg = new ExtrudeGeometry(sh, { depth: D - 4, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 2 });
        var wm = shadowy(new Mesh(wg, mats.wedge)); wm.position.z = 2; root.add(wm);
      } else if (s.k === "pivot") {
        if (s.big) {
          var hub = shadowy(new Mesh(new CylinderGeometry(9, 9, D + 12, 28), mats.steel));
          hub.rotation.x = Math.PI / 2; hub.position.set(X(s.x), Y(s.y), (D + 12) / 2); root.add(hub);
          var cap = new Mesh(new CylinderGeometry(4, 4, 1, 20), mats.band);
          cap.rotation.x = Math.PI / 2; cap.position.set(X(s.x), Y(s.y), D + 12.5); root.add(cap);
        } else {
          var ps = new Shape(); ps.moveTo(0, 0); ps.lineTo(-10, -18); ps.lineTo(10, -18); ps.lineTo(0, 0);
          var pm2 = shadowy(new Mesh(new ExtrudeGeometry(ps, { depth: D - 6, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.5, bevelSegments: 2 }), mats.wall));
          pm2.position.set(X(s.x), Y(s.y), 3); root.add(pm2);
        }
      }
    });
    // 못: 한 번에 그림
    var pg = new CylinderGeometry(1, 1, 1, 18);
    var im = new InstancedMesh(pg, mats.peg, pegs.length);
    pegs.forEach(function (s, i) {
      tmpO.position.set(X(s.x), Y(s.y), D / 2); tmpO.rotation.set(Math.PI / 2, 0, 0); tmpO.scale.set(s.r, D, s.r); tmpO.updateMatrix();
      im.setMatrixAt(i, tmpO.matrix);
    });
    im.castShadow = true; im.receiveShadow = true; root.add(im);

    // 움직이는 장애물
    r.movers.forEach(function (m) {
      var g = new Group(), o = { m: m, g: g };
      if (m.k === "mill") {
        for (var i = 0; i < m.arms; i++) {
          var arm = rbox(m.r * 2, 10, D - 2, 4.5, mats.mill);
          arm.rotation.z = -Math.PI * i / m.arms; arm.position.z = D / 2; g.add(arm);
        }
        var hb = shadowy(new Mesh(new CylinderGeometry(7, 7, D + 6, 24), mats.hub));
        hb.rotation.x = Math.PI / 2; hb.position.z = (D + 6) / 2; g.add(hb);
        g.position.set(X(m.x), Y(m.y), 0);
      } else if (m.k === "paddle") {
        var pd = rbox(m.len, 10, D, 4.5, mats.paddle); pd.position.z = D / 2; g.add(pd);
        g.position.set(0, Y(m.y), 0);
      } else if (m.k === "seesaw") {
        var bar = rbox(m.len, 10, D - 2, 4.5, mats.seesaw); bar.position.z = D / 2 + 1; g.add(bar);
        g.position.set(X(m.x), Y(m.y), 0);
      } else if (m.k === "hammer") {
        var rod = rbox(9, m.len, D - 4, 4, mats.steel); rod.position.set(0, -m.len / 2, D / 2 + 2); g.add(rod);
        var hw = m.hr * 2.6, hh = m.hr * 1.7;
        var head = rbox(hw, hh, D + 8, 7, mats.head); head.position.set(0, -m.len, (D + 8) / 2); g.add(head);
        [-1, 1].forEach(function (sd) {
          var b = rbox(hw * 0.13, hh + 1, D + 9, 1.2, mats.band); b.position.set(sd * hw * 0.3, -m.len, (D + 8) / 2); g.add(b);
        });
        g.position.set(X(m.x), Y(m.y), 0);
      }
      root.add(g); C.movers.push(o);
    });

    // 부스터(초록 화살표), 점프대, 구멍
    var chev = function () {
      return canvasTex(64, 32, function (g) {
        g.strokeStyle = "#15c47e"; g.lineWidth = 7; g.lineCap = "round"; g.lineJoin = "round";
        g.beginPath(); g.moveTo(22, 6); g.lineTo(40, 16); g.lineTo(22, 26); g.stroke();
      });
    };
    r.sensors.forEach(function (s) {
      if (s.k === "boost") {
        var t = chev(); t.wrapS = RepeatWrapping; t.repeat.set(Math.max(1, Math.round(s.len / 20)), 1);
        var mat = new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.9 });
        var nx = s.uy, ny = -s.ux; if (ny > 0) { nx = -nx; ny = -ny; }
        var pl = new Mesh(new PlaneGeometry(s.len, 14), mat);
        pl.position.set(X((s.x1 + s.x2) / 2 + nx * 13), Y((s.y1 + s.y2) / 2 + ny * 13), 0.6);
        pl.rotation.z = -Math.atan2(s.uy, s.ux);
        root.add(pl); C.boosts.push({ s: s, t: t, mat: mat });
      } else if (s.k === "jump") {
        var js = new Shape(), d = s.dir;
        js.moveTo(-12 * d, -8); js.quadraticCurveTo(6 * d, -6, 12 * d, 6); js.lineTo(12 * d, -8); js.lineTo(-12 * d, -8);
        var jm = shadowy(new Mesh(new ExtrudeGeometry(js, { depth: D - 4, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.5, bevelSegments: 2 }), mats.jump.clone()));
        jm.position.set(X(s.x), Y(s.y), 2); root.add(jm); C.jumps.push({ s: s, mesh: jm });
      } else if (s.k === "portal") {
        var col = s.kind === "back" ? "#f04452" : "#7048e8";
        [[s.x, s.y, 1], [s.tx, s.ty, 0.3]].forEach(function (p, idx) {
          var pg2 = new Group();
          var disc = new Mesh(new CircleGeometry(s.r + 5, 32), new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: p[2], map: canvasTex(64, 64, function (g) {
            var gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "#1b1340"); gr.addColorStop(0.55, col); gr.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
          }) }));
          disc.position.z = 0.5; pg2.add(disc);
          var rings = [];
          for (var k = 0; k < 2; k++) {
            var rg = new Mesh(new TorusGeometry(s.r + 2 - k * 4, 1.3, 8, 40, Math.PI * 1.4), new MeshStandardMaterial({ color: new Color(col), emissive: new Color(col), emissiveIntensity: 0.6, transparent: p[2] < 1, opacity: p[2] }));
            rg.position.z = 2 + k; pg2.add(rg); rings.push(rg);
          }
          pg2.position.set(X(p[0]), Y(p[1]), 0); root.add(pg2);
          C.portals.push({ s: s, rings: rings, dir: s.kind === "back" ? -1 : 1, main: idx === 0 });
        });
      }
    });

    // 공
    var sg = new SphereGeometry(R, 36, 24);
    r.balls.forEach(function (B) {
      var col = info.col(B), letter = info.name(B).charAt(0);
      var tex = canvasTex(256, 128, function (g) {
        g.fillStyle = col; g.fillRect(0, 0, 256, 128);
        [64, 192].forEach(function (cx) {
          g.beginPath(); g.arc(cx, 64, 30, 0, 6.2832); g.fillStyle = "#ffffff"; g.fill();
          g.fillStyle = col; g.font = "800 36px Pretendard Variable,Pretendard,-apple-system,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText(letter, cx, 66);
        });
        g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(0, 2, 256, 6); g.fillRect(0, 120, 256, 6);
      });
      var mat = new MeshPhysicalMaterial({ map: tex, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
      var mesh = new Mesh(sg, mat); mesh.castShadow = true;
      root.add(mesh);
      C.balls.push({ B: B, mesh: mesh, lx: NaN, ly: NaN });
    });

    scene.add(root);
    course = C;
  }

  // ---------------------------------------------------------------- 카메라
  var view = { cx: 180, cy: 300, lx: 180, zoom: 1, d: 600, pitch: PITCH };
  function placeCamera(v) {
    var asp = W / H, tn = Math.tan(FOV * Math.PI / 360);
    var d = HALFW / (tn * Math.max(0.45, Math.min(asp, 1.25))) / (v.zoom || 1);
    view.d = d;
    cam.aspect = asp; cam.updateProjectionMatrix();
    var p = v.pitch == null ? PITCH : v.pitch;
    cam.position.set(X(v.cx), Y(v.cy) + d * Math.sin(p), d * Math.cos(p));
    cam.lookAt(X(v.lx), Y(v.cy), 0);
    sun.position.set(X(v.cx) - 170, Y(v.cy) + 330, 520);
    sun.target.position.set(X(v.cx), Y(v.cy) - 40, 0);
  }

  function render(v) {
    if (!course) return;
    var t = race.time(), R = race.R, FIN = race.FINISH;
    placeCamera(v);
    // 출발 문
    if (course.gate) {
      if (race.started()) { course.gate.material.opacity = Math.max(0, course.gate.material.opacity - 0.06); course.gate.visible = course.gate.material.opacity > 0.01; course.gate.position.y += 0; }
      else { course.gate.visible = true; course.gate.material.opacity = 0.55; }
    }
    course.bumpers.forEach(function (o) {
      var age = t - o.s.hit, k = age < 260 ? 1 - age / 260 : 0;
      var s = 1 + 0.22 * k * k;
      o.g.scale.set(s, s, 1 + 0.15 * k);
      o.ring.material.emissiveIntensity = 0.2 + 2.2 * k;
    });
    course.movers.forEach(function (o) {
      var m = o.m, a = m.rang != null ? m.rang : m.body.angle;
      if (m.k === "mill" || m.k === "seesaw" || m.k === "hammer") o.g.rotation.z = -a;
      if (m.k === "paddle") o.g.position.x = X(m.rpx != null ? m.rpx : m.body.position.x);
    });
    course.boosts.forEach(function (o) {
      o.t.offset.x = -((t / 300) % 1);
      var hot = t - (o.s.hit || -1e9) < 160;
      o.mat.opacity = hot ? 1 : 0.75;
    });
    course.jumps.forEach(function (o) {
      var age = t - (o.s.hit || -1e9);
      o.mesh.material.emissiveIntensity = age < 250 ? 1.4 * (1 - age / 250) : 0;
    });
    course.portals.forEach(function (o) {
      o.rings.forEach(function (rg, k) { rg.rotation.z = o.dir * t / (k ? -210 : 300); });
    });
    var per = Math.floor((race.W - 30) / (R * 2 + 4));
    course.balls.forEach(function (o) {
      var B = o.B, x, y;
      if (B.done) {
        x = 18 + R + ((B.place - 1) % per) * (R * 2 + 4); y = FIN + 52 + Math.floor((B.place - 1) / per) * (R * 2 + 4);
        o.mesh.quaternion.slerp(ident, 0.12);
      } else {
        x = B.rx != null ? B.rx : B.body.position.x; y = B.ry != null ? B.ry : B.body.position.y;
        // 굴러가는 회전: 움직인 거리만큼 공을 굴림
        var dx = x - o.lx, dy = -(y - o.ly);
        if (dx === dx && Math.abs(dx) + Math.abs(dy) < 60) {
          axis.set(-0.55 * dy, 0.55 * dx, -dx);
          var len = axis.length();
          if (len > 1e-4) { tmpQ.setFromAxisAngle(axis.multiplyScalar(1 / len), len / R * 0.9); o.mesh.quaternion.premultiply(tmpQ); }
        }
      }
      o.lx = x; o.ly = y;
      o.mesh.position.set(X(x), Y(y), D / 2);
    });
    renderer.render(scene, cam);
  }

  function resize(w, h, dpr) {
    W = Math.max(1, w); H = Math.max(1, h);
    renderer.setPixelRatio(Math.min(2, dpr || 1));
    renderer.setSize(W, H, false);
  }
  // 월드 좌표(2D 코스 기준)를 화면 좌표로
  function project(x, y, z) {
    tmpV.set(X(x), Y(y), z == null ? D / 2 : z).project(cam);
    if (tmpV.z > 1) return null;
    return [(tmpV.x + 1) / 2 * W, (1 - tmpV.y) / 2 * H];
  }
  // 화면에 보이는 코스 높이(대략)
  function viewHeight() { var tn = Math.tan(FOV * Math.PI / 360); return 2 * tn * (HALFW / (tn * Math.max(0.45, Math.min(W / H, 1.25)))); }

  return { build: build, render: render, resize: resize, project: project, viewHeight: viewHeight, D: D };
}
