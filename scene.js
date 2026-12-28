import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { buildRoadside } from './roadside.js';

const FONT = '/vendor/three/helvetiker_bold.typeface.json';

const LIVERY = {
  blue: { main: '#0b4fb0', trim: '#c4183f', pump: '#ef7414', post: '#ead2a8', foot: '#0b4fb0', wall: '#efe3cc', name: 'MOSBOLARINDE', drop: '#c4183f' },
  road: { main: '#0b4fb0', trim: '#c4183f', pump: '#f2b81e', post: '#f6f4ee', foot: '#0b4fb0', wall: '#f4ead6', name: 'MOSBOLARINDE', drop: '#c4183f' },
  green: { main: '#0a6148', trim: '#d3202b', pump: '#d3202b', post: '#f2f2ee', foot: '#d3202b', wall: '#41684f', name: 'Efunwape', drop: '#cbd63b' },
};

// eye, target, field of view
const STOPS = [
  { eye: [13.6, 1.25, 14.2], at: [.6, 3.75, .4], fov: 47, shift: .07 },
  { eye: [-1.1, 1.75, 6.9], at: [-3.9, 1.62, 2.2], fov: 34 },
  { eye: [9.6, 1.6, 20.6], at: [16, 3.35, 11.6], fov: 40 },
  { eye: [2, 1.65, -4.2], at: [-.6, 2.3, -12.4], fov: 52, via: [-3, 3.2, 12] },
  { eye: [-5.2, 1.35, 13.4], at: [-13, 2.05, 3.2], fov: 44, via: [-.5, 3, 4] },
];

// upright screens see a narrow slice, so they stand somewhere else
const TALL = [
  { eye: [15, 1.45, 15.6], at: [1.6, 3.5, .8], fov: 72 },
  { eye: [1.5, 1.7, 8.2], at: [-1.9, 1.35, 2.2], fov: 52 },
  { eye: [9.4, 1.6, 21.4], at: [15.8, 1.9, 11.6], fov: 58 },
  { eye: [2, 1.65, -4.2], at: [-.6, 2.3, -12.4], fov: 72, via: [-3, 3.2, 12] },
  { eye: [-4.4, 1.35, 15.2], at: [-12.6, 1.9, 3.2], fov: 58, via: [-.5, 3, 4] },
];

const load = (loader, url) => new Promise((ok, no) => loader.load(url, ok, undefined, no));

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let seed = 11;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

function speckle(g, w, h, n, tones, size) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = tones[i % tones.length];
    const s = size * (.4 + rnd());
    g.fillRect(rnd() * w, rnd() * h, s, s);
  }
}
function blot(g, x, y, r, rgb, a) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, `rgba(${rgb},${a})`);
  f.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = f;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

function dropPath(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y - s * 1.45);
  g.bezierCurveTo(x + s * .25, y - s * .7, x + s, y - s * .2, x + s, y + s * .45);
  g.arc(x, y + s * .45, s, 0, Math.PI);
  g.bezierCurveTo(x - s, y - s * .2, x - s * .25, y - s * .7, x, y - s * 1.45);
  g.fill();
}

export async function createStation(el, first) {
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const tl = new THREE.TextureLoader();
  const [sky, light, font] = await Promise.all([
    load(tl, 'sky.jpg'), load(tl, 'light.jpg'), load(new FontLoader(), FONT),
    document.fonts.load('700 40px Geologica', '₦0A'),
  ]);

  const scene = new THREE.Scene();
  for (const t of [sky, light]) {
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.colorSpace = THREE.SRGBColorSpace;
  }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromEquirectangular(light).texture;
  scene.environmentIntensity = 1.25;
  scene.background = sky;
  scene.backgroundIntensity = 1.12;
  scene.environmentRotation.y = scene.backgroundRotation.y = -.25;

  const sun = new THREE.DirectionalLight('#ffd9a6', 3.6);
  sun.position.set(20, 15, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 90 });
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .03;
  sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  sun.target.position.set(0, 0, -2);

  const std = (color, rough = .6, metal = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...more });
  const paint = color => new THREE.MeshPhysicalMaterial({ color, roughness: .38, clearcoat: .6, clearcoatRoughness: .25 });

  const M = {
    main: paint('#fff'), trim: paint('#fff'), pump: paint('#fff'), post: std('#fff', .55), foot: std('#fff', .5), wall: std('#fff', .9),
    white: std('#f3f2ee', .45), soffit: std('#f5f4f0', .5), steel: std('#c9ccce', .28, .95), dark: std('#25272b', .45, .2),
    rubber: std('#17181a', .75), kerb: std('#c3bfb5', .9), frame: std('#dfe2e4', .35, .7),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.05, 1.8) }),
    letter: std('#ffffff', .4, 0, { emissive: '#fff', emissiveIntensity: .35 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#b9ccd4', roughness: .04, metalness: 0, transparent: true, opacity: .32, envMapIntensity: 1.6 }),
    tint: std('#26343f', .08, .6),
    roof: std('#6a3a2a', .7), roofDark: std('#33373b', .75), cream: std('#efe6d4', .85), storey: std('#3f6a50', .85),
  };

  // everything Ibadan and Sagamu share, hidden when Sotubo is showing
  const plain = new THREE.Group();
  scene.add(plain);

  const box = (w, h, d, mat, x, y, z, r = 0, parent = scene) => {
    const geo = r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cyl = (r, h, mat, x, y, z, parent = scene) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const face = (w, h, map, x, y, z, parent = scene, more = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: .5, ...more }));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // ground
  const earth = new THREE.Mesh(new THREE.CircleGeometry(150, 64), std('#a0714c', 1, 0, {
    transparent: true, depthWrite: false,
    map: (() => {
      const t = canvas(1024, 1024, (g, w, h) => {
        g.fillStyle = '#d8c6b0'; g.fillRect(0, 0, w, h);
        speckle(g, w, h, 60000, ['#c9b59b', '#e6d8c5', '#b79f82', '#d1bda3'], 3);
        for (let i = 0; i < 60; i++) blot(g, rnd() * w, rnd() * h, 60 + rnd() * 90, '120,96,60', .16);
      });
      return t;
    })(),
    alphaMap: canvas(512, 512, (g, w) => {
      const f = g.createRadialGradient(w / 2, w / 2, w * .13, w / 2, w / 2, w * .34);
      f.addColorStop(0, '#fff'); f.addColorStop(1, '#000');
      g.fillStyle = f; g.fillRect(0, 0, w, w);
    }),
  }));
  earth.rotation.x = -Math.PI / 2;
  earth.position.y = -.03;
  earth.receiveShadow = true;
  scene.add(earth);

  const slab = canvas(2048, 2048, (g, w, h) => {
    g.fillStyle = '#b7b1a6'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 90000, ['#aca69b', '#c2bcb1', '#b1aa9e', '#a39c90'], 3);
    for (let i = 0; i < 46; i++) blot(g, rnd() * w, rnd() * h, 90 + rnd() * 200, i % 3 ? '150,120,88' : '88,84,80', .14);
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = `rgba(${rnd() > .5 ? '255,250,240' : '90,82,72'},${rnd() * .09})`;
      g.fillRect(i * s, j * s, s, s);
    }
    g.strokeStyle = 'rgba(70,64,56,.75)'; g.lineWidth = 4;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
    for (const [x, y] of [[.3, .47], [.36, .6], [.63, .5], [.7, .62], [.5, .56]]) blot(g, x * w, y * h, 70 + rnd() * 60, '40,36,32', .42);
    g.strokeStyle = 'rgba(50,46,42,.13)'; g.lineWidth = 26;
    for (const y of [.42, .455, .655, .69]) { g.beginPath(); g.moveTo(0, y * h); g.bezierCurveTo(w * .3, (y + .015) * h, w * .7, (y - .015) * h, w, y * h); g.stroke(); }
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 34), std('#fff', .82, 0, { map: slab }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -.5);
  floor.receiveShadow = true;
  plain.add(floor);
  box(40.3, .16, .3, M.kerb, 0, .02, 16.6);

  // contact shadows, cheap stand-in for ambient occlusion
  const soft = canvas(256, 256, (g, w) => { g.filter = 'blur(26px)'; g.fillStyle = '#000'; g.fillRect(52, 52, w - 104, w - 104); });
  const contact = (w, d, x, z, a = .6) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.7, d * 1.7), new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity: a, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, .02, z);
    scene.add(m);
  };

  // perimeter wall
  const wall = (w, d, x, z) => { box(w, 1.9, d, M.wall, x, .95, z, 0, plain); box(w + .04, .55, d + .04, M.main, x, .275, z, 0, plain); box(w + .1, .1, d + .1, M.kerb, x, 1.95, z, 0, plain); };
  wall(40, .22, 0, -17.4);
  wall(.22, 27, -19.9, -4);
  wall(.22, 24, 19.9, -5.4);
  for (let x = -19; x <= 19; x += 4.75) { box(.42, 2.15, .42, M.wall, x, 1.07, -17.4, 0, plain); }
  for (let z = -15; z <= 8; z += 4.6) { box(.42, 2.15, .42, M.wall, -19.9, 1.07, z, 0, plain); if (z < 6) box(.42, 2.15, .42, M.wall, 19.9, 1.07, z, 0, plain); }

  // canopy
  const W = 17, D = 11, Y = 5.1, H = 1.15;
  box(W - .3, .5, D - .3, M.soffit, 0, Y + .3, 0, 0, plain);
  box(W, H, .18, M.main, 0, Y + H / 2, D / 2, .05, plain); box(W, H, .18, M.main, 0, Y + H / 2, -D / 2, .05, plain);
  box(.18, H, D, M.main, W / 2, Y + H / 2, 0, .05, plain); box(.18, H, D, M.main, -W / 2, Y + H / 2, 0, .05, plain);
  for (const s of [1, -1]) {
    box(W + .1, .17, .24, M.trim, 0, Y + .12, s * D / 2, .04, plain); box(.24, .17, D + .1, M.trim, s * W / 2, Y + .12, 0, .04, plain);
    box(W + .08, .06, .3, M.white, 0, Y + H + .02, s * D / 2, 0, plain); box(.3, .06, D + .08, M.white, s * W / 2, Y + H + .02, 0, 0, plain);
  }
  const seam = std('#000', 1, 0, { transparent: true, opacity: .28 });
  for (let x = -W / 2 + 2.12; x < W / 2 - .5; x += 2.12) { const m = box(.012, H - .22, .004, seam, x, Y + .68, D / 2 + .092, 0, plain); m.castShadow = false; }
  for (let z = -D / 2 + 2.2; z < D / 2 - .5; z += 2.2) { const m = box(.004, H - .22, .012, seam, W / 2 + .092, Y + .68, z, 0, plain); m.castShadow = false; }
  for (let x = -7.6; x <= 7.6; x += .95) { const m = box(.014, .006, D - .5, seam, x, Y + .048, 0, 0, plain); m.castShadow = false; }
  for (const x of [-6.2, -2.1, 2.1, 6.2]) for (const z of [-3.3, 0, 3.3]) {
    box(.78, .04, .78, M.frame, x, Y + .04, z, .015, plain).castShadow = false;
    box(.64, .02, .64, M.lamp, x, Y + .012, z, 0, plain).castShadow = false;
  }
  const glow = [];
  for (const [x, z] of [[-4.2, 0], [4.2, 0]]) {
    const p = new THREE.PointLight('#ffeed2', 26, 13, 1.8);
    p.position.set(x, Y - .4, z);
    scene.add(p);
    glow.push(p);
  }

  // islands, posts, pumps
  const drop = new THREE.Shape();
  drop.moveTo(0, .62); drop.bezierCurveTo(.1, .3, .4, .1, .4, -.18); drop.absarc(0, -.18, .4, 0, Math.PI, true); drop.bezierCurveTo(-.4, .1, -.1, .3, 0, .62);
  const pumpDrop = new THREE.ShapeGeometry(drop, 20).scale(.34, .34, 1);
  const drawScreen = (g, w, h, naira = 0, litres = 0) => {
    g.fillStyle = '#10261f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8f2d2'; g.font = '600 34px Geologica'; g.textAlign = 'left';
    g.fillText('Naira', 34, 66); g.fillText('Litres', 34, 226);
    g.font = '700 92px Geologica'; g.textAlign = 'right';
    g.fillText(naira ? Math.floor(naira).toLocaleString('en-NG') : '0.00', w - 34, 146); g.fillText(litres.toFixed(2), w - 34, 306);
  };
  const screen = canvas(512, 384, drawScreen);
  const grades = ['Petrol', 'Diesel', 'Kerosene'];
  const tag = i => canvas(256, 128, (g, w, h) => {
    g.fillStyle = ['#c4183f', '#1d1f23', '#0b4fb0'][i]; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = '700 50px Geologica'; g.textAlign = 'center'; g.fillText(grades[i], w / 2, 82);
  });
  const tags = grades.map((_, i) => tag(i));

  function pump(x, z, turn, kinds) {
    const g = new THREE.Group();
    g.position.set(x, .2, z);
    g.rotation.y = turn;
    scene.add(g);
    box(1.02, .12, .62, M.dark, 0, .06, 0, .02, g);
    box(.98, 1.08, .56, M.white, 0, .66, 0, .04, g);
    for (const s of [1, -1]) box(.88, .5, .012, M.main, 0, .47, s * .284, 0, g).castShadow = false;
    const mark = new THREE.Mesh(pumpDrop, M.white);
    mark.position.set(0, .5, .292);
    const back = mark.clone(); back.position.z = -.292; back.rotation.y = Math.PI;
    g.add(mark, back);
    box(1.02, .74, .58, M.dark, 0, 1.56, 0, .05, g);
    box(1.16, .3, .72, M.pump, 0, 2.08, 0, .07, g);
    for (const s of [1, -1]) {
      const f = new THREE.Group();
      f.rotation.y = s > 0 ? 0 : Math.PI;
      g.add(f);
      face(.6, .45, screen, 0, 1.6, .296, f, { emissive: '#fff', emissiveMap: screen, emissiveIntensity: .5, roughness: .15 });
      kinds.forEach((k, i) => {
        const px = kinds.length === 1 ? 0 : i ? .27 : -.27;
        face(.34, .17, tags[k], px, .98, .287, f);
      });
    }
    // nozzles hang on both ends
    for (const s of [1, -1]) for (const dz of kinds.length === 1 ? [0] : [-.13, .13]) {
      const n = new THREE.Group();
      n.position.set(s * .53, 1.12, dz);
      n.scale.x = s;
      g.add(n);
      box(.05, .3, .15, M.dark, .02, .06, 0, .02, n);
      box(.1, .1, .07, M.pump, .1, .17, 0, .025, n);
      const grip = box(.07, .24, .055, M.rubber, .12, .05, 0, .025, n); grip.rotation.z = -.22;
      const spout = cyl(.013, .24, M.steel, .07, -.12, 0, n); spout.rotation.z = .2;
      const hose = new THREE.CatmullRomCurve3([[.15, -.06, 0], [.27, -.4, .02], [.3, -.78, .04], [.17, -.86, .05], [.09, -.5, .05], [.05, .3, .06], [.02, .72, .06]].map(p => new THREE.Vector3(...p)));
      const h = new THREE.Mesh(new THREE.TubeGeometry(hose, 48, .017, 10), M.rubber);
      h.castShadow = true;
      n.add(h);
    }
    contact(1.1, .7, x, z, .5);
  }

  for (const z of [2.2, -2.6]) for (const x of [-4.2, 4.2]) {
    box(5.6, .2, 1.25, M.kerb, x, .1, z, .08);
    box(5.62, .09, 1.27, M.trim, x, .1, z, .04);
    contact(5.8, 1.4, x, z, .55);
    box(.56, Y, .56, M.post, x, Y / 2, z, .03, plain);
    box(.6, 1.35, .6, M.foot, x, .87, z, .03, plain);
    box(.62, .07, .62, M.white, x, 1.57, z, .02, plain);
    pump(x - 1.35, z, 0, [0, 1]);
    pump(x + 1.35, z, 0, x < 0 ? [0] : [2]);
    for (const s of [1, -1]) {
      const rail = new THREE.CatmullRomCurve3([[0, 0, -.42], [0, .78, -.42], [0, .92, -.28], [0, .92, .28], [0, .78, .42], [0, 0, .42]].map(p => new THREE.Vector3(x + s * 2.58, .2 + p[1], z + p[2])), false, 'catmullrom', .12);
      const m = new THREE.Mesh(new THREE.TubeGeometry(rail, 60, .05, 14), M.steel);
      m.castShadow = true;
      scene.add(m);
    }
  }

  // shop
  const shelves = canvas(2048, 512, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#fff3d8'); f.addColorStop(1, '#c9a97a');
    g.fillStyle = f; g.fillRect(0, 0, w, h);
    const c = ['#c4183f', '#0b4fb0', '#f2b81e', '#2f8a4c', '#ffffff', '#ef7414', '#6a3fa0', '#1f9bb5'];
    for (let r = 0; r < 4; r++) {
      const y = 100 + r * 104;
      for (let x = 20; x < w - 20;) {
        const bw = 16 + rnd() * 26, bh = 44 + rnd() * 34, k = 2 + rnd() * 5 | 0, col = c[rnd() * c.length | 0];
        for (let i = 0; i < k; i++, x += bw + 3) { g.fillStyle = col; g.fillRect(x, y - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + 3, y - bh * .66, bw - 6, bh * .24); }
      }
      g.fillStyle = '#8d8578'; g.fillRect(0, y, w, 10);
      g.fillStyle = 'rgba(60,40,20,.28)'; g.fillRect(0, y + 10, w, 16);
    }
  });
  const Z = -12.2, SW = 15;
  const shop = new THREE.Group();
  plain.add(shop);
  const shell = std('#fff', .85);
  box(SW, 3.5, .25, shell, 0, 1.75, Z - 4.4, 0, shop);
  box(.3, 3.5, 4.6, shell, -SW / 2, 1.75, Z - 2.1, 0, shop); box(.3, 3.5, 4.6, shell, SW / 2, 1.75, Z - 2.1, 0, shop);
  box(SW, .4, 4.6, shell, 0, 3.4, Z - 2.1, 0, shop);
  box(SW + .06, .32, .38, M.main, 0, .16, Z, 0, shop);
  box(3.4, 3.2, .3, shell, -5.9, 1.6, Z, 0, shop); box(3.4, 3.2, .3, shell, 5.9, 1.6, Z, 0, shop);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 3), new THREE.MeshBasicMaterial({ map: shelves, color: '#fff2dc' }));
  inside.position.set(0, 1.65, Z - 1.7);
  shop.add(inside);
  const pane = box(8.4, 2.85, .03, M.glass, 0, 1.75, Z, 0, shop);
  pane.castShadow = false;
  for (const x of [-4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2]) box(.075, 2.95, .1, M.frame, x, 1.72, Z + .02, 0, shop);
  box(8.5, .08, .12, M.frame, 0, 3.16, Z + .02, 0, shop); box(8.5, .07, .11, M.frame, 0, 2.42, Z + .02, 0, shop);
  for (const x of [-.12, .12]) cyl(.018, .9, M.steel, x, 1.25, Z + .12, shop);
  for (const x of [-5.9, 5.9]) {
    box(1.9, 1.35, .06, M.tint, x, 1.95, Z + .15, 0, shop);
    box(2.02, .08, .12, M.frame, x, 2.66, Z + .17, 0, shop); box(2.02, .08, .16, M.frame, x, 1.24, Z + .17, 0, shop);
    for (const d of [-.98, 0, .98]) box(.06, 1.42, .1, M.frame, x + d, 1.95, Z + .17, 0, shop);
  }
  box(SW + .5, .74, 1.5, M.main, 0, 3.72, Z + .42, .06, shop);
  box(SW + .54, .1, 1.54, M.trim, 0, 3.38, Z + .42, .03, shop);
  const spill = new THREE.PointLight('#ffdca6', 16, 9, 1.8);
  spill.position.set(0, 2.5, Z + 1.6);
  scene.add(spill);
  glow.push(spill);

  const letters = (text, size, depth, mat) => {
    const g = new THREE.Group(), em = size / font.data.resolution;
    let x = 0;
    for (const c of text) {
      if (c !== ' ') {
        const m = new THREE.Mesh(new TextGeometry(c, { font, size, depth, curveSegments: 8 }), mat);
        m.position.x = x;
        m.castShadow = true;
        g.add(m);
      }
      x += font.data.glyphs[c].ha * em + size * .09;
    }
    g.userData.w = x;
    return g;
  };
  const mart = letters('Super Mart', .36, .05, M.letter);
  mart.position.set(-mart.userData.w / 2, 3.58, Z + 1.18);
  shop.add(mart);

  // single storey, tiled roof
  const low = new THREE.Group();
  shop.add(low);
  const slope = (w, d, rise, mat, y, parent) => {
    const s = new THREE.Shape([[-d / 2, 0], [d / 2, 0], [d * .08, rise], [-d * .08, rise]].map(p => new THREE.Vector2(...p)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = Math.PI / 2;
    m.position.set(-w / 2, y, Z - 2.1);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
  };
  slope(SW + 1, 5.6, 1.35, M.roof, 4.05, low);

  // two storeys, dark hipped roof
  const high = new THREE.Group();
  shop.add(high);
  box(SW + .1, 3.1, 4.7, M.storey, 0, 5.6, Z - 2, 0, high);
  for (let x = -6; x <= 6; x += 2.4) {
    box(1.62, 1.75, .08, M.tint, x, 5.75, Z + .36, 0, high);
    for (const d of [-.8, -.27, .27, .8]) box(.05, 1.8, .1, M.white, x + d, 5.75, Z + .4, 0, high);
    box(1.72, .07, .14, M.white, x, 6.66, Z + .4, 0, high); box(1.72, .07, .2, M.white, x, 4.84, Z + .4, 0, high);
  }
  slope(SW + 1.6, 6.6, 1.9, M.roofDark, 7.15, high);
  box(SW + 1.7, .16, 6.7, M.white, 0, 7.12, Z - 2.1, 0, high);

  // canopy sign and logo
  const dropGeo = new THREE.ExtrudeGeometry(drop, { depth: .06, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 2, curveSegments: 24 });
  const dropMat = paint('#fff');
  const signs = {};
  for (const [k, v] of Object.entries(LIVERY).filter(([k]) => k !== 'road')) {
    const s = signs[k] = new THREE.Group();
    const size = k === 'blue' ? .5 : .56;
    const make = () => {
      const g = new THREE.Group(), t = letters(v.name, size, .07, M.letter);
      const outer = new THREE.Mesh(dropGeo, M.letter), inner = new THREE.Mesh(dropGeo, dropMat);
      outer.scale.setScalar(.86); inner.scale.setScalar(.56); inner.position.set(0, -.06, .05);
      outer.castShadow = true;
      t.position.set(.62, -size / 2, 0);
      g.add(outer, inner, t);
      g.userData.w = t.userData.w + 1;
      return g;
    };
    const a = make(); a.position.set(-a.userData.w / 2 + .35, Y + .7, D / 2 + .1);
    const b = make(); b.rotation.y = Math.PI / 2; b.position.set(W / 2 + .1, Y + .7, b.userData.w / 2 - .35);
    s.add(a, b);
    scene.add(s);
  }

  // price totem
  const TX = 16.2, TZ = 11.6;
  const totem = new THREE.Group();
  totem.position.set(TX, 0, TZ);
  totem.rotation.y = -.42;
  scene.add(totem);
  box(3, .28, 1.2, M.kerb, 0, .14, 0, .06, totem);
  const pylon = new THREE.Group();
  totem.add(pylon);
  box(2.3, 6.3, .42, M.main, 0, 3.4, 0, .1, pylon);
  box(.1, 6.3, .46, M.trim, -1.16, 3.4, 0, .03, pylon);
  contact(3, 1.3, TX, TZ, .55);
  const roadside = buildRoadside({ M, box, cyl, std, canvas, speckle, blot, rnd, letters, dropGeo, dropMat, contact: () => {} });
  scene.add(roadside.all);
  totem.add(roadside.totem);
  const board = document.createElement('canvas');
  board.width = 1024; board.height = 2560;
  const boardMap = new THREE.CanvasTexture(board);
  boardMap.colorSpace = THREE.SRGBColorSpace;
  boardMap.anisotropy = 8;
  const boardFaces = [];
  for (const s of [1, -1]) {
    const f = face(2.04, 5.1, boardMap, 0, 3.85, s * .222, totem, { transparent: true, emissive: '#fff', emissiveMap: boardMap, emissiveIntensity: .28, roughness: .35 });
    boardFaces.push(f.material);
    if (s < 0) f.rotation.y = Math.PI;
  }

  function drawBoard(v, prices, stock = {}) {
    const g = board.getContext('2d'), w = board.width;
    g.clearRect(0, 0, w, board.height);
    g.fillStyle = '#fff'; dropPath(g, w / 2, 330, 178);
    g.fillStyle = v.drop; dropPath(g, w / 2, 350, 112);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    let px = 150; g.font = `700 ${px}px Geologica`;
    const label = v.name === 'MOSBOLARINDE' ? 'Mosbolarinde' : v.name;
    while (g.measureText(label).width > w - 60) g.font = `700 ${px -= 4}px Geologica`;
    g.fillText(label, w / 2, 780);
    Object.entries(prices).forEach(([k, p], i) => {
      const y = 960 + i * 330;
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(20, y, w - 40, 280, 22); g.fill();
      g.fillStyle = '#161a20'; g.textAlign = 'left'; g.font = '600 84px Geologica'; g.fillText(k, 66, y + 168);
      g.textAlign = 'right';
      if (stock[k] === 'no') { g.fillStyle = '#a30f31'; g.font = '700 104px Geologica'; g.fillText('Finished', w - 66, y + 178); }
      else { g.font = '700 150px Geologica'; g.fillText(p.toLocaleString('en-NG'), w - 66, y + 192); }
    });
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 78px Geologica';
    const foot = v === LIVERY.road ? ['Open every day', '8 am to 10 pm'] : ['Lubricants', 'Super Mart'];
    foot.forEach((t, i) => g.fillText(t, w / 2, 2130 + i * 120));
    boardMap.needsUpdate = true;
  }

  // tanker
  const truck = new THREE.Group();
  truck.position.set(-13.4, 0, 2.6);
  truck.rotation.y = .1;
  scene.add(truck);
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(1.12, 5.3, 12, 48), M.white);
  tank.rotation.x = Math.PI / 2;
  tank.scale.set(1.06, 1, .94);
  tank.position.set(0, 2.28, -1.7);
  tank.castShadow = tank.receiveShadow = true;
  truck.add(tank);
  for (const z of [-4.2, -2.55, -.85, .8]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.13, .028, 10, 64), M.steel);
    ring.scale.set(1.06, .94, 1);
    ring.position.set(0, 2.28, z);
    truck.add(ring);
  }
  box(.95, .07, 5.6, M.steel, 0, 3.36, -1.7, .02, truck);
  for (const z of [-3.4, -1.7, 0]) cyl(.27, .16, M.dark, 0, 3.45, z, truck);
  box(1.1, .28, 9.2, M.dark, 0, .95, -.4, .03, truck);
  box(2.3, .1, 5.4, M.main, 0, 1.22, -1.8, .03, truck);
  box(2.42, 2.05, 1.95, M.main, 0, 1.9, 3.2, .16, truck);
  box(2.3, .3, 1.7, M.main, 0, 2.98, 3.02, .12, truck);
  box(2.14, .86, .06, M.tint, 0, 2.3, 4.17, .03, truck);
  box(2.46, .72, .8, M.tint, 0, 2.3, 3.45, .04, truck);
  box(2.44, .14, 1.97, M.trim, 0, 1.6, 3.2, .03, truck);
  box(2.46, .44, .3, M.dark, 0, .74, 4.14, .06, truck);
  box(1.5, .42, .06, M.dark, 0, 1.28, 4.18, .03, truck);
  for (const y of [1.18, 1.28, 1.38]) box(1.42, .025, .03, M.steel, 0, y, 4.22, 0, truck);
  const head = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff2d0', emissiveIntensity: .4, roughness: .15 });
  for (const s of [1, -1]) {
    box(.34, .2, .05, head, s * .95, 1.2, 4.19, .04, truck);
    box(.12, .42, .2, M.dark, s * 1.42, 2.35, 4.05, .03, truck);
    box(.2, .04, .04, M.dark, s * 1.32, 2.5, 4.05, 0, truck);
    box(.05, .5, 4.4, M.steel, s * 1.1, .95, -1.6, .01, truck);
    for (const z of [3.1, -.9, -3.1, -4.2]) {
      const tyre = cyl(.52, z > 0 ? .32 : .6, M.rubber, s * (z > 0 ? 1.02 : .9), .52, z, truck);
      const hub = cyl(.28, .02, M.steel, s * (z > 0 ? 1.19 : 1.21), .52, z, truck);
      tyre.rotation.z = hub.rotation.z = Math.PI / 2;
    }
  }
  const tail = std('#a01020', .3, 0, { emissive: '#ff2030', emissiveIntensity: .3 });
  for (const s of [1, -1]) box(.3, .14, .05, tail, s * .85, .98, -5.02, .02, truck);
  contact(2.7, 10, -13.4, 2.4, .7);
  const plates = {};
  for (const [k, v] of Object.entries(LIVERY)) {
    const g = plates[k] = new THREE.Group();
    for (const s of [1, -1]) {
      const t = letters(v.name, .5, .03, M.main);
      t.rotation.y = s * Math.PI / 2;
      t.position.set(s * 1.175, 2.1, -1.7 + s * t.userData.w / 2);
      g.add(t);
    }
    truck.add(g);
  }

  // forecourt lights
  for (const [x, z, t] of [[-18.6, 6, 0], [-18.6, -8, 0], [18.6, -4, Math.PI], [18.6, -14, Math.PI]]) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = t;
    scene.add(g);
    cyl(.07, 6.6, M.steel, 0, 3.3, 0, g);
    const arm = cyl(.04, 1.6, M.steel, .75, 6.65, 0, g); arm.rotation.z = Math.PI / 2 + .12;
    box(.75, .07, .3, M.dark, 1.6, 6.78, 0, .02, g);
    box(.6, .015, .2, M.lamp, 1.6, 6.74, 0, 0, g).castShadow = false;
  }

  // view
  const cam = new THREE.PerspectiveCamera(40, 1, .3, 400);
  const eye = new THREE.Vector3(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), end = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const state = { at: 0, want: 0, yaw: 0, wantYaw: 0 };
  let W2 = 1, H2 = 1, raf = 0, quality = 1, last = 0, slow = 0, seen = 0, ratio = 0, rest = 0;

  function place() {
    const stops = W2 / H2 < .8 ? TALL : STOPS, i = Math.min(Math.floor(state.at), stops.length - 2), k = state.at - i, e = k * k * (3 - 2 * k);
    const p = stops[i], q = stops[i + 1];
    eye.fromArray(p.eye);
    if (q.via) eye.lerp(a.fromArray(q.via), e).lerp(b.fromArray(q.via).lerp(end.fromArray(q.eye), e), e);
    else eye.lerp(a.fromArray(q.eye), e);
    at.fromArray(p.at).lerp(a.fromArray(q.at), e);
    cam.fov = p.fov + (q.fov - p.fov) * e;
    const s0 = p.shift ?? .17, shift = s0 + ((q.shift ?? .17) - s0) * e;
    eye.sub(at).applyAxisAngle(up, state.yaw).add(at);
    eye.y = Math.max(eye.y, .6);
    cam.position.copy(eye);
    cam.lookAt(at);
    cam.aspect = W2 / H2;
    if (W2 > 900) cam.setViewOffset(W2, H2, -W2 * shift, H2 * (.02 + (.17 - shift) * .7), W2, H2);
    else cam.setViewOffset(W2, H2, 0, H2 * .17, W2, H2);
    cam.updateProjectionMatrix();
  }
  // drop the resolution a step when a device can't keep up
  function pace(now) {
    const gap = now - last;
    last = now;
    if (gap > 200) return;
    seen++;
    if (gap > 24) slow++;
    if (seen < 24) return;
    if (slow > 10 && quality > .65) quality *= .85;
    seen = slow = 0;
  }
  function size(want) {
    if (want === ratio) return;
    ratio = want;
    renderer.setPixelRatio(want);
    renderer.setSize(W2, H2, false);
  }
  // lighter while the camera moves, then one full-sharpness frame once it rests
  const moving = () => Math.min(devicePixelRatio, W2 < 700 ? 1.9 : 1.5) * quality;
  const resting = () => Math.max(Math.min(devicePixelRatio, 3, Math.sqrt(5e6 / (W2 * H2))), moving());
  function settle() {
    if (raf) return;
    size(resting());
    renderer.render(scene, cam);
    last = 0;
  }
  function tick(now) {
    raf = 0;
    clearTimeout(rest);
    const gap = Math.min(last ? now - last : 16, 250), ease = k => 1 - Math.exp(-gap * k);
    pace(now);
    size(moving());
    state.at += (state.want - state.at) * ease(.007);
    state.yaw += (state.wantYaw - state.yaw) * ease(.009);
    const still = Math.abs(state.want - state.at) < .001 && Math.abs(state.wantYaw - state.yaw) < .001;
    if (still) { state.at = state.want; state.yaw = state.wantYaw; }
    place();
    renderer.render(scene, cam);
    if (still) { last = 0; rest = setTimeout(settle, 160); } else wake();
  }
  const wake = () => { raf ||= requestAnimationFrame(tick); };

  function resize() {
    W2 = el.clientWidth; H2 = el.clientHeight;
    ratio = 0;
    wake();
  }

  function livery(id, prices, stock) {
    const v = LIVERY[id];
    for (const k of ['main', 'trim', 'pump', 'post', 'foot', 'wall']) M[k].color.set(v[k]);
    dropMat.color.set(v.drop);
    shell.color.set(id === 'blue' ? '#f1e8d6' : '#477257');
    const road = id === 'road';
    plain.visible = pylon.visible = !road;
    roadside.all.visible = roadside.totem.visible = road;
    for (const k in signs) signs[k].visible = k === id;
    for (const k in plates) plates[k].visible = k === id;
    low.visible = id === 'blue'; high.visible = id === 'green';
    drawBoard(v, prices, stock);
    renderer.shadowMap.needsUpdate = true;
    wake();
  }

  const BASE = glow.map(p => p.intensity);
  function night(on) {
    scene.backgroundIntensity = on ? .13 : 1.12;
    scene.environmentIntensity = on ? .2 : 1.25;
    sun.color.set(on ? '#8fb0ff' : '#ffd9a6');
    sun.intensity = on ? .35 : 3.6;
    glow.forEach((p, i) => { p.intensity = BASE[i] * (on ? 3.4 : 1); });
    M.letter.emissiveIntensity = on ? 1.5 : .35;
    head.emissiveIntensity = on ? 3 : .4;
    boardFaces.forEach(m => { m.emissiveIntensity = on ? .85 : .28; });
    for (const m of [inside, roadside.inside]) m.material.color.set(on ? '#fff' : '#fff2dc');
    wake();
  }

  let dialRaf = 0;
  function dial(naira, litres, ms = 0) {
    cancelAnimationFrame(dialRaf);
    const g = screen.image.getContext('2d'), t0 = performance.now();
    const step = t => {
      const k = ms ? Math.min(Math.max((t - t0) / ms, 0), 1) : 1;
      drawScreen(g, 512, 384, naira * k, litres * k);
      screen.needsUpdate = true;
      wake();
      if (k < 1) dialRaf = requestAnimationFrame(step);
    };
    step(t0);
  }

  livery(first.livery, first.prices, first.stock);
  new ResizeObserver(resize).observe(el);
  resize();
  size(moving());
  place();
  renderer.render(scene, cam);

  return {
    livery, night, dial,
    go(p, now) { state.want = Math.min(Math.max(p, 0), STOPS.length - 1); if (now) state.at = state.want; wake(); },
    turn(d) { state.wantYaw = Math.min(Math.max(state.wantYaw + d, -.55), .55); wake(); },
    face() { state.wantYaw = 0; wake(); },
  };
}
