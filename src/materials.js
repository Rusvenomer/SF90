// Ortak malzeme kütüphanesi. M.h.* = gövde (kesit/röntgenden etkilenir), M.* = iç/hareketli parça.
import * as THREE from 'three';
export const CLIP = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6);     // dünya uzayı (desimetre)
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(42);
function tex(w, h, fn, srgb, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const noise = (g, w, h, lo, hi, s = 1) => { const n = document.createElement('canvas'); n.width = w / s; n.height = h / s; const q = n.getContext('2d'), d = q.createImageData(n.width, n.height);
  for (let i = 0; i < d.data.length; i += 4) { const v = lo + rnd() * (hi - lo); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } q.putImageData(d, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(n, 0, 0, w, h); };
export function createMaterials() {
  // UV'ler: geo.js yardımcıları mm cinsinden kutu-projeksiyon UV üretir (1 UV = 100 mm).
  const cast = tex(256, 256, (g, w, h) => { noise(g, w, h, 95, 165, 1); g.globalAlpha = 0.5; noise(g, w, h, 90, 170, 4); }, false, 3, 3);
  const crackle = tex(512, 512, (g, w, h) => { g.fillStyle = '#777'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const x = rnd() * w, y = rnd() * h, r = 3 + rnd() * 7, a = rnd() * 6.3; g.strokeStyle = rnd() > .5 ? '#ddd' : '#222'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, a, a + 1.5 + rnd() * 2); g.stroke(); } }, false, 5, 5);
  const twill = srgb => tex(64, 64, (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const o = ((x - y) % 4 + 4) % 4 < 2; const l = g.createLinearGradient(x * 8, y * 8, o ? x * 8 + 8 : x * 8, o ? y * 8 : y * 8 + 8);
    const [a, b] = srgb ? (o ? ['#26272a', '#3a3c40'] : ['#101113', '#1b1c1f']) : ['#555', '#aaa']; l.addColorStop(0, a); l.addColorStop(.5, b); l.addColorStop(1, a); g.fillStyle = l; g.fillRect(x * 8, y * 8, 8, 8); } }, srgb, 7, 7);
  const dimple = tex(128, 128, (g, w, h) => { g.fillStyle = '#404040'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) { const cx = (x + (y % 2 ? .5 : 0)) * 32 + 16, cy = y * 32; for (const X of [cx, cx - 128]) { const l = g.createRadialGradient(X, cy, 1, X, cy, 15); l.addColorStop(0, '#fff'); l.addColorStop(1, '#404040'); g.fillStyle = l; g.beginPath(); g.arc(X, cy, 15, 0, 7); g.fill(); } } }, false, 4, 4);
  const brush = tex(256, 256, (g, w, h) => { g.fillStyle = '#888'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.strokeStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},.12)`; const y = rnd() * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }, false, 2, 2);
  const heat = tex(256, 16, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, 0); [['#8d6b4f', 0], ['#7a5a78', .12], ['#4f6288', .24], ['#8d7a62', .4], ['#a08a6c', .7], ['#8b8580', 1]].forEach(([c, s]) => l.addColorStop(s, c)); g.fillStyle = l; g.fillRect(0, 0, w, h); }, true);
  const P = (color, metalness, roughness, x = {}) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...x });
  const M = {
    steel: P('#b9bcc0', 1, .28), steelDark: P('#6d7176', 1, .42), polished: P('#dfe2e6', 1, .1), brushed: P('#c3c6ca', 1, .34, { bumpMap: brush, bumpScale: .25 }),
    crank: P('#8f9398', 1, .33, { bumpMap: cast, bumpScale: .15 }), journal: P('#e4e6e9', 1, .08), rod: P('#a3a19c', 1, .36), piston: P('#d3d5d6', 1, .3), pistonCrown: P('#8d8a85', .9, .5), graphite: P('#2b2c2e', .3, .55), ring: P('#50545a', 1, .25),
    alu: P('#c9ccce', 1, .42, { bumpMap: cast, bumpScale: .35 }), aluMach: P('#dcdfe1', 1, .22), bronze: P('#b98a4a', 1, .3), brass: P('#c9a552', 1, .28), copper: P('#c0744a', 1, .28), titanium: P('#8f8a85', 1, .38),
    valveI: P('#c5c9ce', 1, .2), valveE: P('#8c7f74', 1, .35), spring: P('#4c5a78', .9, .3), chain: P('#7b756a', 1, .32), black: P('#141516', .1, .5), rubber: P('#101011', 0, .82), plastic: P('#1d1e20', 0, .6), orange: P('#f26a12', 0, .45), ceramic: P('#efece4', 0, .3), bolt: P('#a5a8ab', 1, .3), boltBlack: P('#26282a', .8, .4),
    gold: P('#d9b45a', 1, .3), magnet: P('#3c4046', 1, .35),
  };
  const H = {
    alu: P('#bfc3c6', 1, .46, { bumpMap: cast, bumpScale: .55 }), aluDark: P('#8d9194', 1, .5, { bumpMap: cast, bumpScale: .5 }), aluMach: P('#d6d9db', 1, .24), iron: P('#5b5956', .9, .62, { bumpMap: cast, bumpScale: .8 }), liner: P('#a9acb0', 1, .2),
    red: P('#a30410', 0, .62, { bumpMap: crackle, bumpScale: .9, clearcoat: .12, clearcoatRoughness: .5, envMapIntensity: .8 }),                       // foto: külbütör kapakları
    blackCrackle: P('#1b1c1e', .2, .62, { bumpMap: crackle, bumpScale: .6 }), carbon: P('#ffffff', .25, .38, { map: twill(true), bumpMap: twill(false), bumpScale: .2, clearcoat: 1, clearcoatRoughness: .06 }), // foto: yağ tankı kapağı
    carbonMatt: P('#ffffff', .2, .55, { map: twill(true), bumpMap: twill(false), bumpScale: .3 }),                                  // foto: plenum
    shield: P('#d8d6cf', 1, .26, { bumpMap: dimple, bumpScale: 2.2 }),                                                              // foto: kabartmalı ısı kalkanı
    inconel: P('#ffffff', 1, .3, { map: heat }), inconelPlain: P('#9b8b78', 1, .32), black: P('#17181a', .15, .5), rubber: P('#111112', 0, .8), plastic: P('#1f2022', 0, .55),
  };
  for (const [k, m] of Object.entries(H)) {
    m.name = 'h.' + k; m.userData.housing = true;
    m.userData.cut = { value: 0 };
    m.onBeforeCompile = s => { s.uniforms.uCut = m.userData.cut; // kesit yüzeyi: müze kesit motorlarındaki gibi düz boya
      s.fragmentShader = 'uniform float uCut;\n' + s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n if(uCut>.5 && !gl_FrontFacing) gl_FragColor = vec4(uCut>1.5?vec3(.02,.022,.025):vec3(.30,.006,.014), 1.);'); };
  }
  M.h = H;
  const HARD = ['bolt', 'boltBlack', 'rubber'].map(k => M[k]);  // sabit bağlantı elemanları: kesitte dolgu olmadan kırpılır
  M.setMode = (mode, cutTone = 1) => {
    for (const m of HARD) { m.clippingPlanes = mode === 'kesit' ? [CLIP] : null; m.needsUpdate = true; }      // 'tam' | 'kesit' | 'rontgen'
    for (const m of Object.values(H)) {
      const cut = mode === 'kesit', xr = mode === 'rontgen';
      m.clippingPlanes = cut ? [CLIP] : null; m.clipShadows = cut; m.side = cut ? THREE.DoubleSide : THREE.FrontSide; m.userData.cut.value = cut ? cutTone : 0;
      m.transparent = xr; m.opacity = xr ? .1 : 1; m.depthWrite = !xr; m.needsUpdate = true;
    }
  };
  for (const [k, m] of Object.entries(M)) if (m.isMaterial) m.name = k;
  return M;
}
