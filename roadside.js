import * as THREE from 'three';

// Sotubo: arched canopy on splayed legs, railing instead of a wall, office with a water tower
export const ARCH = { half: 9.6, depth: 11, low: 4.55, rise: 1.9 };
const lift = x => ARCH.low + ARCH.rise * (1 - (x / ARCH.half) ** 2);

export function buildRoadside({ M, box, cyl, std, canvas, speckle, blot, rnd, letters, dropGeo, dropMat, contact }) {
  const all = new THREE.Group();
  const mesh = (geo, mat, parent = all) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const rod = (from, to, r, mat, parent = all) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), m = mesh(new THREE.CylinderGeometry(r, r * 1.25, a.distanceTo(b), 20), mat, parent);
    m.position.copy(a).lerp(b, .5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    return m;
  };

  // canopy: bands that follow one curve, stretched front to back
  const band = (from, to, depth, mat, z) => {
    const s = new THREE.Shape(), n = 40, h = ARCH.half;
    for (let i = 0; i <= n; i++) { const x = -h + 2 * h * i / n; i ? s.lineTo(x, lift(x) + to) : s.moveTo(x, lift(x) + to); }
    for (let i = n; i >= 0; i--) { const x = -h + 2 * h * i / n; s.lineTo(x, lift(x) + from); }
    const m = mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), mat);
    m.position.z = z;
    return m;
  };
  const D = ARCH.depth;
  band(.12, .5, D - .3, M.soffit, -D / 2 + .15);
  band(.5, .62, D - .2, M.white, -D / 2 + .1);
  for (const z of [D / 2 - .1, -D / 2 - .1]) { band(.02, 1.02, .2, M.main, z); band(-.1, .1, .28, M.trim, z - .04); band(1.0, 1.08, .3, M.white, z - .05); }
  for (const s of [1, -1]) { box(.2, 1.02, D, M.main, s * ARCH.half, ARCH.low + .52, 0, .04, all); box(.28, .2, D + .1, M.trim, s * ARCH.half, ARCH.low, 0, .04, all); }
  for (const x of [-7.2, -4.4, -1.5, 1.5, 4.4, 7.2]) for (const z of [-3.4, 0, 3.4]) {
    const tilt = Math.atan(-2 * ARCH.rise * x / ARCH.half ** 2);
    for (const [w, mat, d] of [[.92, M.frame, .1], [.76, M.lamp, .075]]) { const l = box(w, .03, .5, mat, x, lift(x) + d, z, 0, all); l.rotation.z = tilt; l.castShadow = false; }
  }
  for (const z of [2.2, -2.6]) for (const x of [-4.2, 4.2]) {
    box(1.15, .85, .8, M.foot, x, .6, z, .06, all);
    box(1.2, .09, .86, M.white, x, 1.05, z, .03, all);
    for (const s of [1, -1]) rod([x + s * .3, 1, z], [x + s * 1.75, lift(x + s * 1.75) + .15, z], .13, M.white);
  }

  // the name bends with the canopy
  const sign = new THREE.Group(), name = letters('MOSBOLARINDE', .52, .07, M.letter), start = .55 - name.userData.w / 2;
  for (const m of name.children) {
    const x = start + m.position.x;
    m.position.set(x, lift(x) + .3, 0);
    m.rotation.z = Math.atan(-2 * ARCH.rise * x / ARCH.half ** 2);
  }
  const logo = (x, y, z, size, parent) => {
    const g = new THREE.Group(), outer = new THREE.Mesh(dropGeo, M.letter), inner = new THREE.Mesh(dropGeo, dropMat);
    outer.scale.setScalar(size); inner.scale.setScalar(size * .65); inner.position.set(0, -.07 * size, .05);
    outer.castShadow = true;
    g.add(outer, inner); g.position.set(x, y, z); parent.add(g);
    return g;
  };
  sign.add(name);
  logo(start - .62, lift(start - .62) + .56, 0, .86, sign);
  sign.position.z = D / 2 + .11;
  all.add(sign);
  const side = letters('MOSBOLARINDE', .46, .06, M.letter);
  side.rotation.y = Math.PI / 2;
  side.position.set(ARCH.half + .1, ARCH.low + .29, side.userData.w / 2);
  all.add(side);

  // interlocking paving
  const paving = canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#8f8a83'; g.fillRect(0, 0, w, h);
    const s = 64, tones = ['#b9aea0', '#aea396', '#c3b8aa', '#a89c8e', '#b4a99b'], red = ['#a8674f', '#b2705a', '#9c5c46'];
    for (let j = -1; j < h / s + 1; j++) for (let i = -2; i < w / s + 2; i++) {
      const k = ((i - j) % 4 + 4) % 4, edge = j % 8 === 0;
      const paint = (x, y, bw, bh) => { g.fillStyle = (edge ? red : tones)[rnd() * (edge ? 3 : 5) | 0]; g.fillRect(x + 2, y + 2, bw - 4, bh - 4); };
      if (k === 0) paint(i * s, j * s, s * 2, s);
      else if (k === 2) paint(i * s, j * s, s, s * 2);
    }
    speckle(g, w, h, 26000, ['rgba(255,250,240,.16)', 'rgba(60,50,40,.16)'], 3);
    for (let i = 0; i < 9; i++) blot(g, rnd() * w, rnd() * h, 90 + rnd() * 130, '70,58,46', .1);
  });
  paving.wrapS = paving.wrapT = THREE.RepeatWrapping;
  paving.repeat.set(11, 9.35);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 34), std('#fff', .9, 0, { map: paving }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, .004, -.5);
  ground.receiveShadow = true;
  all.add(ground);

  // low wall with a railing
  const bars = [], run = (len, x, z, turn) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = turn; all.add(g);
    box(len, .75, .24, M.wall, 0, .375, 0, 0, g); box(len + .04, .22, .28, M.main, 0, .11, 0, 0, g); box(len + .1, .08, .34, M.kerb, 0, .79, 0, 0, g);
    box(len, .06, .06, M.main, 0, 1.78, 0, 0, g); box(len, .05, .05, M.main, 0, 1.0, 0, 0, g);
    for (let i = -len / 2; i <= len / 2 + .01; i += len / Math.round(len / 4.6)) { box(.36, 2.05, .36, M.wall, i, 1.02, 0, .02, g); box(.44, .1, .44, M.main, i, 2.08, 0, .02, g); }
    g.updateMatrixWorld();
    for (let i = -len / 2 + .3; i < len / 2; i += .3) bars.push(new THREE.Vector3(i, 1.38, 0).applyMatrix4(g.matrixWorld));
  };
  run(40, 0, -17.4, 0); run(27, -19.9, -4, Math.PI / 2); run(24, 19.9, -5.4, Math.PI / 2);
  const rail = new THREE.InstancedMesh(new THREE.CylinderGeometry(.018, .018, .78, 8), M.main, bars.length), at = new THREE.Matrix4();
  bars.forEach((p, i) => rail.setMatrixAt(i, at.makeTranslation(p.x, p.y, p.z)));
  rail.castShadow = true;
  all.add(rail);

  // office
  const Z = -12.2, shell = std('#f4ead6', .85), wood = std('#8a5a38', .7);
  box(10.6, 3.7, 5, shell, 2.2, 1.85, Z - 2.6, 0, all).name = 'office';
  box(3.1, 6.2, 4.4, M.main, -4.7, 3.1, Z - 1.9, .06, all);
  box(.14, 6.2, 4.46, M.trim, -6.2, 3.1, Z - 1.9, .02, all);
  logo(-4.7, 4.75, Z + .33, 1.7, all);
  box(12.4, .62, 7.2, M.main, 2.6, 4.06, Z - 1.6, .04, all); box(12.2, .06, 7, M.soffit, 2.6, 3.73, Z - 1.6, 0, all);
  box(12.5, .09, .1, M.trim, 2.6, 3.79, Z + 2.0, .02, all); box(.1, .09, 7.3, M.trim, 8.8, 3.79, Z - 1.6, .02, all); box(12.6, .07, 7.4, M.white, 2.6, 4.4, Z - 1.6, .02, all);
  const room = canvas(1536, 512, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#fff1d2'); f.addColorStop(1, '#d7b98c');
    g.fillStyle = f; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0b4fb0'; g.fillRect(0, 0, w, 60);
    g.fillStyle = '#7a4c2d'; g.fillRect(820, 290, 520, 170); g.fillStyle = '#f7ecd6'; g.fillRect(800, 268, 560, 26);
    g.fillStyle = '#14203a'; g.fillRect(1010, 196, 120, 74); g.fillRect(1062, 268, 16, 6);
    for (const x of [120, 260, 400]) { g.fillStyle = '#0b4fb0'; g.fillRect(x, 300, 104, 78); g.fillRect(x, 386, 104, 26); g.fillStyle = '#4b5568'; g.fillRect(x + 8, 412, 8, 52); g.fillRect(x + 88, 412, 8, 52); }
    for (const [x, c] of [[150, '#f2b81e'], [330, '#2f8a4c'], [560, '#c4183f']]) { g.fillStyle = '#fff'; g.fillRect(x, 110, 110, 142); g.fillStyle = c; g.fillRect(x + 10, 120, 90, 78); g.fillStyle = '#8d97a8'; g.fillRect(x + 10, 212, 74, 8); g.fillRect(x + 10, 228, 54, 8); }
    g.fillStyle = 'rgba(80,50,20,.25)'; g.fillRect(0, 462, w, 50);
  });
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.7), new THREE.MeshBasicMaterial({ map: room, color: '#fff2dc' }));
  inside.position.set(.4, 1.6, Z - .06);
  all.add(inside);
  const pane = box(6.3, 2.8, .03, M.glass, .4, 1.6, Z + .16, 0, all);
  pane.castShadow = false;
  for (const x of [-2.75, -1.2, .4, 2, 3.55]) box(.08, 2.9, .12, M.frame, x, 1.6, Z + .18, 0, all);
  for (const y of [.16, 2.3, 3.02]) box(6.4, .08, .14, M.frame, .4, y, Z + .18, 0, all);
  for (let x = 4.2; x < 7.5; x += .3) box(.1, 3.3, .34, wood, x, 1.85, Z + .12, 0, all);
  const word = letters('Office', .36, .05, M.letter);
  word.position.set(.4 - word.userData.w / 2, 3.93, Z + 2.01);
  all.add(word);
  for (const x of [-2.4, 8.4]) cyl(.09, 3.8, M.white, x, 1.9, Z + 1.7, all);
  const cells = canvas(256, 256, (g, w) => { g.fillStyle = '#142c52'; g.fillRect(0, 0, w, w); g.strokeStyle = '#6f8fbd'; g.lineWidth = 3; for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(i * w / 6, 0); g.lineTo(i * w / 6, w); g.moveTo(0, i * w / 6); g.lineTo(w, i * w / 6); g.stroke(); } });
  const panel = std('#fff', .2, .3, { map: cells });
  for (const x of [-.6, 1.5, 3.6, 5.7]) { const p = box(1.9, .07, 2.3, panel, x, 4.95, Z - 2.4, 0, all); p.rotation.x = .42; box(.06, .9, .06, M.steel, x, 4.65, Z - 3.2, 0, all); }
  contact(13, 2, 1.4, Z + .4, .4);

  // water tower
  const X = 12.6, T = -13.6, tankBlue = std('#1c4f9c', .45);
  for (const x of [-1, 1]) for (const z of [-1, 1]) rod([X + x * 1.05, 0, T + z * 1.05], [X + x * .85, 5.4, T + z * .85], .07, M.steel);
  for (const y of [1.9, 3.7]) for (const s of [1, -1]) { rod([X - .98, y, T + s * .98], [X + .98, y, T + s * .98], .035, M.steel); rod([X + s * .98, y, T - .98], [X + s * .98, y, T + .98], .035, M.steel); rod([X - 1, y - 1.7, T + s * .98], [X + .95, y, T + s * .95], .025, M.steel); }
  box(2.5, .14, 2.5, M.dark, X, 5.46, T, .02, all);
  const outline = [[0, 0], [1.08, 0], [1.12, .1]];
  for (let i = 0; i < 6; i++) outline.push([1.12, .16 + i * .28], [1.05, .24 + i * .28], [1.05, .32 + i * .28], [1.12, .4 + i * .28]);
  outline.push([1.1, 1.86], [.75, 2.2], [.34, 2.3], [.34, 2.42], [0, 2.44]);
  mesh(new THREE.LatheGeometry(outline.map(p => new THREE.Vector2(...p)), 40), tankBlue).position.set(X, 5.53, T);
  contact(2.6, 2.6, X, T, .4);

  // palms
  const leaf = canvas(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = '#6f8f3c'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 0); g.stroke();
    for (let y = 8; y < h - 20; y += 9) for (const s of [1, -1]) { const len = 58 * Math.sin(Math.PI * Math.min((h - y) / h * .9 + .12, 1)); g.strokeStyle = ['#4f7a2c', '#5f8d35', '#3f6824'][y % 3]; g.lineWidth = 5.5; g.beginPath(); g.moveTo(w / 2, y + 18); g.lineTo(w / 2 + s * len, y - 8); g.stroke(); }
  });
  const green = std('#fff', .8, 0, { map: leaf, alphaTest: .4, side: THREE.DoubleSide }), bark = std('#8b6f50', .95);
  const palm = (x, z, h, bend) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); all.add(g);
    const line = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0, h * .6, 0), new THREE.Vector3(bend, h, bend * .4));
    mesh(new THREE.TubeGeometry(line, 24, .15, 10), bark, g);
    for (let i = 0; i < 15; i++) {
      const geo = new THREE.PlaneGeometry(.95, 3.1, 2, 10), p = geo.attributes.position, droop = .1 + (i % 3) * .075;
      for (let k = 0; k < p.count; k++) { const u = p.getY(k) + 1.55, w = p.getX(k); p.setXYZ(k, w, .55 * u - droop * 1.9 * u * u - Math.abs(w) * .35, u * .92); }
      geo.computeVertexNormals();
      const f = mesh(geo, green, g);
      f.position.set(bend, h, bend * .4);
      f.rotation.y = i / 15 * Math.PI * 2 + (i % 2) * .2;
    }
  };
  palm(-15.6, -14.6, 7.2, .7); palm(-10.4, -15.6, 5.9, -.5); palm(17, -10.6, 6.4, -.7);

  // sign on two poles
  const totem = new THREE.Group();
  for (const s of [1, -1]) { cyl(.13, 7.1, M.white, s * 1.32, 3.55, 0, totem); mesh(new THREE.SphereGeometry(.19, 20, 14), M.trim, totem).position.set(s * 1.32, 7.15, 0); }
  box(2.42, 5.5, .4, M.main, 0, 3.85, 0, .12, totem); box(2.5, .14, .46, M.trim, 0, 6.55, 0, .04, totem); box(2.5, .14, .46, M.trim, 0, 1.12, 0, .04, totem);
  return { all, totem, inside };
}
