// Monta a cena a partir do apto.json: paredes, vãos, luzes, colisões e móveis do catálogo.
// x = para a direita na planta, z = para baixo na planta, y = altura. Metros.
import * as THREE from 'three';
import { catalogo } from './moveis.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), EPS = 1e-4;
const RY = { cima: 0, baixo: Math.PI, esq: Math.PI / 2, dir: -Math.PI / 2 };   // para onde olha quem está encostado nesse lado
const clone = o => JSON.parse(JSON.stringify(o));

// desloca para começar em (esp, esp), espelha se pedido e padroniza os retângulos
function normaliza(D) {
  D = clone(D); D.esp ??= .15; D.pe ??= 2.6; D.aberturas ??= []; D.moveis ??= [];
  for (const c of D.comodos) { c.r = Array.isArray(c.r[0]) ? c.r : [c.r]; c.id ??= c.nome.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); }
  const R = D.comodos.flatMap(c => c.r), x0 = Math.min(...R.map(r => r[0])), x1 = Math.max(...R.map(r => r[2])), z0 = Math.min(...R.map(r => r[1])), z1 = Math.max(...R.map(r => r[3])), e = D.esp;
  const fx = D.espelhar === 'x', fz = D.espelhar === 'z', X = x => fx ? x1 - x + e : x - x0 + e, Z = z => fz ? z1 - z + e : z - z0 + e;
  const lado = l => fx && l === 'esq' ? 'dir' : fx && l === 'dir' ? 'esq' : fz && l === 'cima' ? 'baixo' : fz && l === 'baixo' ? 'cima' : l;
  for (const c of D.comodos) { c.r = c.r.map(([a, b, d, f]) => [Math.min(X(a), X(d)), Math.min(Z(b), Z(f)), Math.max(X(a), X(d)), Math.max(Z(b), Z(f))]); if (c.rotulo) c.rotulo = [X(c.rotulo[0]), Z(c.rotulo[1])]; if (c.cotas) c.cotas = c.cotas.map(([a, b, d, f]) => [Math.min(X(a), X(d)), Math.min(Z(b), Z(f)), Math.max(X(a), X(d)), Math.max(Z(b), Z(f))]); if (c.pisos) c.pisos = c.pisos.map(([m, a, b, d, f, y, y2]) => { const r = [m, Math.min(X(a), X(d)), Math.min(Z(b), Z(f)), Math.max(X(a), X(d)), Math.max(Z(b), Z(f)), y]; if (y2 !== undefined) r.push(fx ? y2 : y, fx ? y : y2); return r; }); if (c.ver) c.ver = [X(c.ver[0]), Z(c.ver[1]), X(c.ver[2]), Z(c.ver[3])]; }
  for (const o of [...D.aberturas, ...D.moveis]) { if (o.em !== undefined) o.em = o.lado === 'cima' || o.lado === 'baixo' ? X(o.em) : Z(o.em); if (o.p) o.p = [X(o.p[0]), Z(o.p[1])]; if (o.lado) o.lado = lado(o.lado); if (o.frente) o.frente = lado(o.frente); o.flip = fx || fz; }
  D.vistas = (D.vistas || []).map(([n, a, b, d, f]) => [n, X(a), Z(b), X(d), Z(f)]); if (D.sol) D.sol = [fx ? -D.sol[0] : D.sol[0], D.sol[1], fz ? -D.sol[2] : D.sol[2]];
  D.W = x1 - x0 + 2 * e; D.D = z1 - z0 + 2 * e; D.ix = x => fx ? x1 - x + e : x + x0 - e; D.iz = z => fz ? z1 - z + e : z + z0 - e; return D;   // ix/iz: de volta para as cotas da planta
}

export function build(D0, rs = 1) {
  const D = normaliza(D0), H = D.pe, avisos = [], RS = rs * Math.min(1, Math.sqrt(45 / D.comodos.flatMap(c => c.r).reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0)));
  const EXT = D.comodos.find(c => c.externo), rects = D.comodos.filter(c => !c.externo).flatMap(c => c.r.map(r => ({ c, r }))), within = (r, x, z, t = 0) => x > r[0] - t && x < r[2] + t && z > r[1] - t && z < r[3] + t;
  const roomIn = (x, z) => rects.find(q => within(q.r, x, z))?.c, roomAt = (x, z) => roomIn(x, z) || (EXT && EXT.r.some(r => within(r, x, z)) && !rects.some(q => within(q.r, x, z, D.esp - .001)) ? EXT : undefined);
  // altura do chão na área externa: vale o último piso que cobre o ponto; dentro é sempre 0
  const chao = (x, z) => { if (!EXT || roomAt(x, z) !== EXT) return 0; let y = 0; for (const [, a, b, d, f, y0, ya, yb] of EXT.pisos || []) if (x >= a && x <= d && z >= b && z <= f) y = ya === undefined ? y0 : ya + (yb - ya) * (x - a) / (d - a); return y; };
  const roomOf = p => { if (EXT && !rects.some(q => within(q.r, p.x, p.z, D.esp + .01))) return EXT.id; let b, bd = 1e9; for (const { c, r } of rects) { const d = Math.hypot(Math.max(r[0] - p.x, 0, p.x - r[2]), Math.max(r[1] - p.z, 0, p.z - r[3])); if (d < bd) { bd = d; b = c.id; } } return b; };
  let seed = 7;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const rr = (a, b) => a + (b - a) * rnd();
  const pieces = [], lights = [], colliders = [], groups = {}, mirrors = [], caps = [];
  let M = new THREE.Matrix4(), group = null;
  const at = (x, y, z, ry, fn) => { const s = M.clone(); M.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); fn(); M = s; };
  const inGroup = (id, def, fn) => { groups[id] = def; group = id; fn(); group = null; };

  const light = l => { const P = v => V(...v).applyMatrix4(M).toArray(); l.n = V(...l.n).transformDirection(M).toArray(); if (l.p) l.p = P(l.p); else { l.a = P(l.a); l.b = P(l.b); } lights.push(l); };
  // ---------- primitivas ----------
  function quad(mat, o, du, dv, { res = 40, fit, grain, off = 0 } = {}) {
    o = o.clone().applyMatrix4(M); du = du.clone().transformDirection(M).multiplyScalar(du.length()); dv = dv.clone().transformDirection(M).multiplyScalar(dv.length());
    const n = du.clone().cross(dv).normalize(), lu = du.length(), lv = dv.length();
    if (lu < 1e-4 || lv < 1e-4) return;
    const P = [o, o.clone().add(du), o.clone().add(du).add(dv), o.clone().add(dv)];
    const u0 = o.dot(du) / lu + off, v0 = o.dot(dv) / lv + off * 1.7;
    let uv = fit ? [0, 0, 1, 0, 1, 1, 0, 1] : [u0, v0, u0 + lu, v0, u0 + lu, v0 + lv, u0, v0 + lv];
    if (grain === 'h') uv = [uv[1], uv[0], uv[3], uv[2], uv[5], uv[4], uv[7], uv[6]];
    const c = o.clone().addScaledVector(du, .5).addScaledVector(dv, .5);
    pieces.push({ kind: 'map', mat, group, room: roomOf(c.clone().addScaledVector(n, .04)), fit,
      pos: P.flatMap(p => p.toArray()), nor: [0, 1, 2, 3].flatMap(() => n.toArray()), uv, idx: [0, 1, 2, 0, 2, 3],
      chart: { o: o.toArray(), du: du.toArray(), dv: dv.toArray(), n: n.toArray(), w: Math.min(400, Math.max(2, Math.ceil(lu * res * RS) + 1)), h: Math.min(400, Math.max(2, Math.ceil(lv * res * RS) + 1)) } });
  }
  // faces: R +x, L -x, F +z, B -z, T +y, D -y
  function box(mat, x0, y0, z0, x1, y1, z1, opt = {}) {
    const f = opt.faces || 'RLFBTD', dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, m = k => (opt.mats && opt.mats[k]) || mat;
    if (f.includes('R')) quad(m('R'), V(x1, y0, z1), V(0, 0, -dz), V(0, dy, 0), opt);
    if (f.includes('L')) quad(m('L'), V(x0, y0, z0), V(0, 0, dz), V(0, dy, 0), opt);
    if (f.includes('F')) quad(m('F'), V(x0, y0, z1), V(dx, 0, 0), V(0, dy, 0), opt);
    if (f.includes('B')) quad(m('B'), V(x1, y0, z0), V(-dx, 0, 0), V(0, dy, 0), opt);
    if (f.includes('T')) quad(m('T'), V(x0, y1, z1), V(dx, 0, 0), V(0, 0, -dz), opt);
    if (f.includes('D')) quad(m('D'), V(x0, y0, z0), V(dx, 0, 0), V(0, 0, dz), opt);
  }
  function mesh(mat, geo, { two, noSmooth } = {}) {   // malha com luz por vértice
    if (!geo.index) { const n = geo.attributes.position.count; geo.setIndex([...Array(n).keys()]); }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(M);
    geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(V());
    pieces.push({ kind: 'vert', mat, group, two, room: roomOf(c), pos: Array.from(geo.attributes.position.array), nor: Array.from(geo.attributes.normal.array),
      uv: geo.attributes.uv ? Array.from(geo.attributes.uv.array) : new Array(geo.attributes.position.count * 2).fill(0), idx: Array.from(geo.index.array) });
  }
  function weld(geo) {   // normais suaves entre costuras
    geo.computeVertexNormals(); const p = geo.attributes.position, n = geo.attributes.normal, m = new Map();
    const k = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 5e3)).join();
    for (let i = 0; i < p.count; i++) { const q = k(i), a = m.get(q) || V(0, 0, 0); a.add(V(n.getX(i), n.getY(i), n.getZ(i))); m.set(q, a); }
    for (let i = 0; i < p.count; i++) { const a = m.get(k(i)).clone().normalize(); n.setXYZ(i, a.x, a.y, a.z); }
    return geo;
  }
  function rbox(mat, cx, cy, cz, w, h, d, r = .03, { seg = 4, k = 3, def, rx = 0, ry = 0, rz = 0 } = {}) {
    r = Math.min(r, w / 2, h / 2, d / 2);
    const ax = (L, s) => { const a = [], q = L / 2; for (let i = 0; i < k; i++) a.push(-q + r * i / k * 1); for (let i = 0; i <= s; i++) a.push(-q + r + (L - 2 * r) * i / s); for (let i = 1; i <= k; i++) a.push(q - r + r * i / k); return a; };
    const S = { x: ax(w, seg), y: ax(h, Math.max(1, Math.round(seg * h / Math.max(w, d)))), z: ax(d, seg) }, hf = { x: w / 2, y: h / 2, z: d / 2 };
    const pos = [], nor = [], uv = [], idx = [];
    for (const [u, v, n, s] of [['z', 'y', 'x', -1], ['z', 'y', 'x', 1], ['x', 'y', 'z', 1], ['x', 'y', 'z', -1], ['x', 'z', 'y', -1], ['x', 'z', 'y', 1]]) {
      const b = pos.length / 3, A = S[u], B = S[v];
      for (const bv of B) for (const au of A) {
        const p = { [u]: au, [v]: bv, [n]: s * hf[n] }, c = {}; let l = 0;
        for (const q of 'xyz') { c[q] = Math.max(-hf[q] + r, Math.min(hf[q] - r, p[q])); l += (p[q] - c[q]) ** 2; }
        l = Math.sqrt(l) || 1; const N = V((p.x - c.x) / l, (p.y - c.y) / l, (p.z - c.z) / l), P = V(c.x + N.x * r, c.y + N.y * r, c.z + N.z * r);
        if (def) def(P, N); pos.push(P.x, P.y, P.z); nor.push(N.x, N.y, N.z); uv.push(au, bv);
      }
      const W = A.length, up = V(+(u === 'x'), 0, +(u === 'z')).cross(V(0, +(v === 'y'), +(v === 'z')))[n] * s > 0;
      for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = b + j * W + i; up ? idx.push(a, a + 1, a + W + 1, a, a + W + 1, a + W) : idx.push(a, a + W + 1, a + 1, a, a + W, a + W + 1); }
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    if (def) weld(g);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(cx, cy, cz)); mesh(mat, g);
  }
  function cyl(mat, x, y, z, r0, r1, h, { axis = 'y', seg = 28, hs = 1, open = false } = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, hs, open); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); g.translate(x, y, z); mesh(mat, g);
  }
  function tube(mat, pts, r, { fillet = .03, closed = false, seg = 8 } = {}) {
    pts = pts.map(p => V(...p)); const c = []; const N = pts.length;
    for (let i = 0; i < N; i++) {
      if (!closed && (i === 0 || i === N - 1)) { c.push(pts[i]); continue; }
      const a = pts[(i + N - 1) % N], b = pts[i], d = pts[(i + 1) % N], f = Math.min(fillet, a.distanceTo(b) / 2.2, b.distanceTo(d) / 2.2);
      const p = b.clone().add(a.clone().sub(b).setLength(f)), q = b.clone().add(d.clone().sub(b).setLength(f));
      for (let t = 0; t <= 4; t++) { const s = t / 4; c.push(p.clone().multiplyScalar((1 - s) ** 2).add(b.clone().multiplyScalar(2 * s * (1 - s))).add(q.clone().multiplyScalar(s * s))); }
    }
    if (closed) c.push(c[0].clone());
    const f = []; for (let i = 0; i < c.length - 1; i++) { const n = Math.max(1, Math.ceil(c[i].distanceTo(c[i + 1]) / .12)); for (let j = 0; j < n; j++) f.push(c[i].clone().lerp(c[i + 1], j / n)); } f.push(c.at(-1));
    const pos = [], nor = [], idx = []; let up = V(0, 0, 0);
    f.forEach((p, i) => { const T = f[Math.min(i + 1, f.length - 1)].clone().sub(f[Math.max(0, i - 1)]).normalize(); if (!i) up = Math.abs(T.y) > .9 ? V(1, 0, 0) : V(0, 1, 0); const B = T.clone().cross(up).normalize(); up = B.clone().cross(T).normalize();
      for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, n = B.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); nor.push(...n.toArray()); pos.push(...p.clone().addScaledVector(n, r).toArray()); }
      if (i) for (let j = 0; j < seg; j++) { const a = (i - 1) * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); mesh(mat, g);
  }
  function lathe(mat, x, y, z, prof, seg = 32) { const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), seg); g.translate(x, y, z); mesh(mat, g); }
  function loft(mat, rings, seg = 36) {   // seções elípticas empilhadas; frente e fundo com raios próprios
    const pos = [], uv = [], idx = [];
    for (const [y, cx, cz, rx, rf, rb, e = 2] of rings) for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = v => Math.sign(v) * Math.abs(v) ** (2 / e); pos.push(cx + rx * q(c), y, cz + (s > 0 ? rf : rb) * q(s)); uv.push(j / seg, y); }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); mesh(mat, weld(g));
  }
  const spotAt = (x, y, z, I = 9, mat = 'black') => { cyl(mat, x, y - .004, z, .045, .045, .012, { seg: 24 }); cyl('bulb', x, y - .011, z, .03, .03, .004, { seg: 20 }); light({ t: 'spot', p: [x, y - .03, z], n: [0, -1, 0], I }); };
  function led(a, b, n, P = 5, vis = true, th = .006) {
    light({ t: 'line', a, b, n, P });
    if (vis) { const lo = a.map((v, i) => Math.min(v, b[i]) - th), hi = a.map((v, i) => Math.max(v, b[i]) + th), k = n.findIndex(v => v); if (n[k] > 0) hi[k] -= th * .7; else lo[k] += th * .7; box('led', ...lo, ...hi); }
  }
  function slats(mat, axis, a0, a1, y0, y1, plane, depth, n, back) {   // ripado: axis x (frente em z) ou z (frente em x)
    const st = (a1 - a0) / n, w = st * .56;
    for (let i = 0; i < n; i++) { const c = a0 + st * (i + .5), hs = Math.max(2, Math.round((y1 - y0) / .14));
      const s = Math.sign(depth), d = Math.abs(depth), g = new THREE.BoxGeometry(axis === 'x' ? w : d, y1 - y0, axis === 'x' ? d : w, 1, hs, 1), uvA = g.attributes.uv, p = g.attributes.position;
      for (let q = 0; q < p.count; q++) uvA.setXY(q, i * .173 + (axis === 'x' ? p.getX(q) + p.getZ(q) : p.getZ(q) + p.getX(q)), p.getY(q) + i * .37);
      g.translate(axis === 'x' ? c : plane + s * d / 2, (y0 + y1) / 2, axis === 'x' ? plane + s * d / 2 : c); mesh(mat, g); }
    if (back) axis === 'x' ? box(back, a0, y0, plane - .012 * Math.sign(depth), a1, y1, plane, { res: 60, faces: depth > 0 ? 'FTD' : 'BTD' }) : box(back, Math.min(plane, plane - .012 * Math.sign(depth)), y0, a0, Math.max(plane, plane - .012 * Math.sign(depth)), y1, a1, { res: 60, faces: depth > 0 ? 'RTD' : 'LTD' });
  }
  function plant(x, y, z, { vines = 9, len = .4, leaf = .05, spread = .12, mat = 'leaf', up = .06, dir } = {}) {
    const pos = [], idx = [], uv = [];
    const addLeaf = (p, fw, side, s) => { const b = pos.length / 3, nrm = fw.clone().cross(side).normalize(); const L = [[0, 0, 0], [.42, .28, .1], [.5, .6, .08], [0, 1.15, -.12], [-.5, .6, .08], [-.42, .28, .1], [0, .5, -.05]];
      for (const [a, c, e] of L) { const q = p.clone().addScaledVector(side, a * s).addScaledVector(fw, c * s).addScaledVector(nrm, e * s); pos.push(q.x, q.y, q.z); uv.push(a + .5, c); } for (let i = 0; i < 6; i++) idx.push(b + 6, b + i, b + (i + 1) % 6); };
    for (let v = 0; v < vines; v++) {
      const a = dir !== undefined ? dir + rr(-1.1, 1.1) : v / vines * Math.PI * 2 + rr(-.3, .3), R = spread * rr(.6, 1.15), L = len * rr(.35, 1.1), st = []; let p = V(x, y, z);
      const n = Math.max(5, Math.round((L + R) / (leaf * .62)));
      for (let i = 0; i <= n; i++) { const t = i / n, out = Math.min(1, t * 2.6); const q = V(x + Math.cos(a) * R * out + rr(-1, 1) * .008, y + up * Math.sin(Math.min(1, t * 3) * Math.PI) - L * Math.max(0, t - .22) / .78, z + Math.sin(a) * R * out + rr(-1, 1) * .008); st.push(q.toArray());
        if (i) { const f = V(Math.cos(a + rr(-1.4, 1.4)), rr(-.9, .35), Math.sin(a + rr(-1.4, 1.4))).normalize(); addLeaf(q, f, f.clone().cross(V(rr(-.3, .3), 1, rr(-.3, .3))).normalize(), leaf * rr(.7, 1.2)); } p = q; }
      tube('stem', st, .0018, { seg: 4, fillet: .005 });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); mesh(mat, g, { two: true });
  }
  const pot = (x, y, z, r = .06, h = .1, mat = 'terra') => { lathe(mat, x, y, z, [[0, 0], [r * .75, 0], [r, h], [r * .9, h], [r * .86, h * .85], [0, h * .85]], 28); };
  function curtain(x, z0, z1, y0, y1, folds, amp = .035) {
    const nu = folds * 10, nv = 10, g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, ph = rr(0, 6);
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, v = p.getY(i) + .5, a = amp * (.75 + .35 * (1 - v)) * (1 + .3 * Math.sin(u * 9 + ph)); p.setXYZ(i, x + a * Math.sin(u * folds * Math.PI * 2 + .5 * Math.sin(u * 5 + ph)), y0 + v * (y1 - y0), z1 + (z0 - z1) * u); g.attributes.uv.setXY(i, u * (z1 - z0) * 1.8, v * (y1 - y0)); }
    g.computeVertexNormals(); mesh('linen', g, { two: true });
  }
  const books = (x, y, z, list, ry = 0) => { let yy = y; list.forEach(([m, w, d, h]) => { at(x, yy, z, ry + rr(-.12, .12), () => box(m, -w / 2, 0, -d / 2, w / 2, h, d / 2)); yy += h; }); };
  const bottle = (mat, x, y, z, r, h) => { lathe(mat, x, y, z, [[0, 0], [r * .95, 0], [r, .006], [r, h * .68], [r * .8, h * .78], [r * .42, h * .82], [r * .42, h * .86]], 22); cyl(mat === 'amber' ? 'black' : 'white', x, y + h * .93, z, r * .46, r * .46, h * .14, { seg: 18 }); };
  const foldStack = (x, y, z, w, d, mats, h = .035) => mats.forEach((m, i) => rbox(m, x, y + h * (i + .5), z, w * rr(.95, 1.02), h * 1.02, d, h * .48, { seg: 3, k: 2 }));
  function basket(mat, x, y, z, w, h, d) { // cesto retangular aberto
    const t = .012; box(mat, x - w / 2, y, z - d / 2, x + w / 2, y + h, z - d / 2 + t); box(mat, x - w / 2, y, z + d / 2 - t, x + w / 2, y + h, z + d / 2); box(mat, x - w / 2, y, z - d / 2 + t, x - w / 2 + t, y + h, z + d / 2 - t); box(mat, x + w / 2 - t, y, z - d / 2 + t, x + w / 2, y + h, z + d / 2 - t); box(mat, x - w / 2 + t, y, z - d / 2 + t, x + w / 2 - t, y + .01, z + d / 2 - t, { faces: 'T' });
    tube(mat, [[x - w / 2, y + h, z - d / 2], [x + w / 2, y + h, z - d / 2], [x + w / 2, y + h, z + d / 2], [x - w / 2, y + h, z + d / 2]], .009, { closed: true, fillet: .015 }); }

  const spray = (x, y, z) => { lathe('amber', x, y, z, [[0, 0], [.034, 0], [.036, .006], [.036, .125], [.026, .15], [.013, .158], [.013, .17]], 26); lathe('label', x, y + .035, z, [[.0365, 0], [.0365, .07]], 26); cyl('black', x, y + .178, z, .016, .014, .018); rbox('black', x - .008, y + .203, z, .062, .028, .02, .008, { seg: 3, k: 2 }); rbox('black', x - .042, y + .206, z, .014, .014, .014, .004, { seg: 1, k: 1 }); tube('black', [[x - .012, y + .19, z], [x - .034, y + .18, z], [x - .03, y + .155, z]], .004, { fillet: .008, seg: 6 }); };
  const pump = (x, y, z, r, h) => { lathe('ceramic', x, y, z, [[0, 0], [r * .96, 0], [r, .006], [r, h * .72], [r * .82, h * .82], [r * .4, h * .86], [r * .4, h * .9]], 26); cyl('black', x, y + h * .93, z, r * .42, r * .42, h * .06, { seg: 18 }); cyl('black', x, y + h, z, .004, .004, h * .1, { seg: 10 }); rbox('black', x - .008, y + h * 1.06, z, .034, .009, .014, .004, { seg: 2, k: 1 }); };
  function wireBasket(x, y, z, w, h, d) { const X = [x - w / 2, x + w / 2], Z = [z - d / 2, z + d / 2], r = .0016; for (const [yy, q] of [[y + .003, .85], [y + h * .35, .9], [y + h * .7, .95], [y + h, 1]]) tube('chromeD', [[x - w / 2 * q, yy, z - d / 2 * q], [x + w / 2 * q, yy, z - d / 2 * q], [x + w / 2 * q, yy, z + d / 2 * q], [x - w / 2 * q, yy, z + d / 2 * q]], yy === y + h ? .003 : r, { closed: true, fillet: .012, seg: 5 });
    for (let i = 0; i <= 9; i++) { const u = -w / 2 + w * i / 9; tube('chromeD', [[x + u, y + h, Z[0]], [x + u * .85, y + .003, z - d / 2 * .85], [x + u * .85, y + .003, z + d / 2 * .85], [x + u, y + h, Z[1]]], r, { fillet: .008, seg: 4 }); } for (let i = 1; i < 9; i++) { const u = -d / 2 + d * i / 9; for (const s of [-1, 1]) tube('chromeD', [[x + s * w / 2, y + h, z + u], [x + s * w / 2 * .85, y + .003, z + u * .85]], r, { seg: 4 }); } }
  function handleBasket(mat, x, y, z, w, h, d) { basket(mat, x, y, z, w, h, d); const q = z + d / 2; box('shadow', x - w * .17, y + h * .66, q, x + w * .17, y + h * .84, q + .0015, { faces: 'F' }); tube(mat, [[x - w * .18, y + h * .65, q + .002], [x + w * .18, y + h * .65, q + .002], [x + w * .18, y + h * .85, q + .002], [x - w * .18, y + h * .85, q + .002]], .005, { closed: true, fillet: .012, seg: 6 }); }

  // ---------- coordenadas do mundo ----------
  const wp = (x, y, z) => V(x, y, z).applyMatrix4(M), col = (x0, z0, x1, z1, tall) => { const a = [wp(x0, 0, z0), wp(x1, 0, z1)]; const c = [Math.min(a[0].x, a[1].x), Math.min(a[0].z, a[1].z), Math.max(a[0].x, a[1].x), Math.max(a[0].z, a[1].z)]; if (tall) c.push(1); colliders.push(c); return c; };
  const spots = [], links = [], win = [];
  // lugar para sentar/deitar: (x,z) do corpo, (ax,az) onde a pessoa para antes, ang = direção local
  const uso = (n, k, x, z, ax, az, y, ang = 0, knee) => { const p = wp(x, 0, z), a = wp(ax, 0, az), d = V(Math.sin(ang), 0, Math.cos(ang)).transformDirection(M); spots.push({ n, k, p: [p.x, p.z], a: [a.x, a.z], r: Math.atan2(d.x, d.z), y: y + p.y, ...(knee ? { knee } : {}) }); };
  const espelho = (x, y, z, w, h) => { const p = wp(x, y, z), d = V(0, 0, 1).transformDirection(M); mirrors.push({ p: p.toArray(), ry: Math.atan2(d.x, d.z), w, h, room: roomOf({ x: p.x + d.x * .1, z: p.z + d.z * .1 }) }); };

  // ---------- aberturas ----------
  const face = (c, lado, em) => { const h = lado === 'cima' || lado === 'baixo', i = { esq: 0, cima: 1, dir: 2, baixo: 3 }[lado], q = c.r.filter(r => em > r[h ? 0 : 1] - .01 && em < r[h ? 2 : 3] + .01).sort((a, b) => i < 2 ? a[i] - b[i] : b[i] - a[i])[0]; return q && { r: q, at: q[i], h, s: i < 2 ? -1 : 1 }; };
  const abre = [];
  D.aberturas.forEach((o, n) => { const c = D.comodos.find(c => c.id === o.c), nm = `abertura ${n + 1} (${o.t} em ${o.c}/${o.lado})`; if (!c || !(o.lado in RY)) return avisos.push(`${nm}: cômodo ou lado não existe`);
    const F = face(c, o.lado, o.em); if (!F) return avisos.push(`${nm}: "em" fora da parede`); o.l ??= { porta: .7, entrada: .8, vao: 1, janela: 1.5, correr: 2 }[o.t]; o.y ??= { porta: [0, 2.1], entrada: [0, 2.1], vao: [0, 2.4], janela: [1, 2.1], correr: [0, 2.2] }[o.t]; if (!o.l) return avisos.push(`${nm}: tipo desconhecido`);
    let t = 9, viz = null; for (const q of rects) { const [a, b, d, f] = q.r, al = F.h ? [a, d] : [b, f], pl = F.s > 0 ? (F.h ? b : a) : (F.h ? f : d), g = (pl - F.at) * F.s; if (o.em > al[0] && o.em < al[1] && g > -EPS && g < .6 && g < t) { t = g; viz = q.c; } }
    if (t < .02) return avisos.push(`${nm}: os cômodos já se encostam, não precisa de abertura`); const ext = !viz; if (ext) { t = D.esp; viz = EXT || null; }
    const a0 = o.em - o.l / 2, a1 = o.em + o.l / 2, b0 = Math.min(F.at, F.at + F.s * t), b1 = Math.max(F.at, F.at + F.s * t); if (a0 < F.r[F.h ? 0 : 1] - .01 || a1 > F.r[F.h ? 2 : 3] + .01) avisos.push(`${nm}: passa do fim da parede`);
    abre.push({ o, c, viz, ext, t, r: F.h ? [a0, b0, a1, b1] : [b0, a0, b1, a1], x: F.h ? o.em : F.at + F.s * t / 2, z: F.h ? F.at + F.s * t / 2 : o.em, id: `${o.t}-${n}`, y: o.y, F }); });

  // ---------- paredes: tudo que está perto de um cômodo e não é cômodo nem abertura ----------
  { const e = D.esp, uniq = a => a.sort((p, q) => p - q).filter((v, i) => !i || v - a[i - 1] > EPS), xs = uniq([...rects.flatMap(({ r }) => [r[0] - e, r[0], r[2], r[2] + e]), ...abre.flatMap(a => [a.r[0], a.r[2]])]).filter((v, i, a) => !i || v - a[i - 1] > EPS), zs = uniq([...rects.flatMap(({ r }) => [r[1] - e, r[1], r[3], r[3] + e]), ...abre.flatMap(a => [a.r[1], a.r[3]])]).filter((v, i, a) => !i || v - a[i - 1] > EPS);
    const cell = xs.slice(1).map((x1, i) => zs.slice(1).map((z1, j) => { const x = (x1 + xs[i]) / 2, z = (z1 + zs[j]) / 2, c = roomIn(x, z); if (c) return { c, air: [[0, H]], sol: [] }; const a = abre.find(a => within(a.r, x, z)); if (a) return { a, air: [a.y], sol: [[0, a.y[0]], [a.y[1], H]].filter(q => q[1] - q[0] > .002) }; return rects.some(q => within(q.r, x, z, e)) ? { air: [], sol: [[0, H]] } : EXT ? { c: EXT, air: [[0, H]], sol: [] } : { air: [], sol: [] }; }));
    const F = {}, add = (f, at, a0, a1, y0, y1, mat, room) => (F[[f, at.toFixed(4), y0, y1, mat, room].join('|')] ||= []).push([a0, a1, at]), nada = { air: [], sol: [] };
    cell.forEach((lin, i) => lin.forEach((s, j) => { if (!s.sol.length) return; const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[j], zs[j + 1]];
      for (const [f, n, at, a0, a1] of [['R', cell[i + 1]?.[j], x1, z0, z1], ['L', cell[i - 1]?.[j], x0, z0, z1], ['F', lin[j + 1], z1, x0, x1], ['B', lin[j - 1], z0, x0, x1]]) for (const p of s.sol) for (const q of (n || nada).air) { const y0 = Math.max(p[0], q[0]), y1 = Math.min(p[1], q[1]); if (y1 - y0 > .002) add(f, at, a0, a1, y0, y1, n.c ? n.c.externo ? D.fachada || 'white' : n.c.parede || 'plaster' : EXT ? D.fachada || 'white' : 'white', n.c ? n.c.id : ''); }
      if (!s.a) col(x0, z0, x1, z1, 1); }));
    for (const [k, L] of Object.entries(F)) { let [f, , y0, y1, mat, room] = k.split('|'); y0 = +y0; y1 = +y1; L.sort((a, b) => a[0] - b[0]); const J = []; for (const q of L) { const u = J.at(-1); if (u && q[0] - u[1] < EPS) u[1] = q[1]; else J.push([...q]); }
      const c = D.comodos.find(c => c.id === room), rod = c && !c.externo && y0 === 0 && y1 > 1 && c.rodape !== false && !['bathwall', 'tile'].includes(mat);
      for (const [a, b, at] of J) { const n0 = pieces.length, bx = (m, d0, d1, ya, yb, o) => f === 'R' || f === 'L' ? box(m, at + Math.min(d0, d1), ya, a, at + Math.max(d0, d1), yb, b, o) : box(m, a, ya, at + Math.min(d0, d1), b, yb, at + Math.max(d0, d1), o), s = f === 'R' || f === 'F' ? 1 : -1; bx(mat, -s * .01, 0, y0, y1, { faces: f, res: 40 }); if (rod) bx('white', 0, s * .012, 0, .07, { faces: f + 'T' + (f === 'R' || f === 'L' ? 'FB' : 'RL') }); if (!room) for (const p of pieces.slice(n0)) p.vao = 1; } }
    // topo das paredes na vista de planta
    for (let j = 0; j < zs.length - 1; j++) { let s = -1; for (let i = 0; i < xs.length; i++) { const on = i < xs.length - 1 && cell[i][j].sol.length; if (on && s < 0) s = i; if (!on && s >= 0) { caps.push([xs[s], zs[j], xs[i], zs[j + 1], H + .001, 0x8d8378]); s = -1; } } } }
  const piso = (m, x0, z0, x1, z1, y = 0) => quad(m, V(x0, y, z1), V(x1 - x0, 0, 0), V(0, 0, z0 - z1), { res: 45 }), teto = (m, x0, z0, x1, z1, y = H) => quad(m, V(x0, y, z0), V(x1 - x0, 0, 0), V(0, 0, z1 - z0), { res: 32 });

  // ---------- pisos, tetos, sanca e spots ----------
  const seca = c => /banh|lavabo|wc|suite b/i.test(c.nome) , fora = c => /sacada|varanda|terra/i.test(c.nome);
  for (const c of D.comodos) { c.piso ??= seca(c) ? 'bathfloor' : fora(c) ? 'deck' : 'floor'; if (seca(c) && !c.parede) c.parede = 'bathwall'; }
  for (const { c, r: [x0, z0, x1, z1] } of rects) { const w = x1 - x0, d = z1 - z0, toca = f => rects.some(({ r }) => r[0] !== undefined && f(r)), ov = (a, b, p, q) => Math.min(b, q) - Math.max(a, p) > .3;
    piso(c.piso, x0, z0, x1, z1); teto(c.teto || 'ceilwhite', x0, z0, x1, z1);
    const t = { esq: toca(r => Math.abs(r[2] - x0) < EPS && ov(z0, z1, r[1], r[3])), dir: toca(r => Math.abs(r[0] - x1) < EPS && ov(z0, z1, r[1], r[3])), cima: toca(r => Math.abs(r[3] - z0) < EPS && ov(x0, x1, r[0], r[2])), baixo: toca(r => Math.abs(r[1] - z1) < EPS && ov(x0, x1, r[0], r[2])) };
    const sanca = c.sanca ?? (w * d > 6 && Math.min(w, d) > 1.8 && !seca(c) && !fora(c)); let ty = H;
    if (sanca) { const g = .2, a = t.esq ? x0 : x0 + g, b = t.dir ? x1 : x1 - g, e = t.cima ? z0 : z0 + g, f = t.baixo ? z1 : z1 - g; ty = H - .13; box(c.teto || 'ceilwhite', a, ty, e, b, ty + .035, f, { res: 40 }); const y = ty + .045;
      if (w >= d) { if (!t.cima) led([a + .1, y, e + .02], [b - .1, y, e + .02], [0, .35, -.94], 3 * w, false); if (!t.baixo) led([a + .1, y, f - .02], [b - .1, y, f - .02], [0, .35, .94], 3 * w, false); } else { if (!t.esq) led([a + .02, y, e + .1], [a + .02, y, f - .1], [-.94, .35, 0], 3 * d, false); if (!t.dir) led([b - .02, y, e + .1], [b - .02, y, f - .1], [.94, .35, 0], 3 * d, false); } }
    if (c.spots !== false) { const nx = Math.max(1, Math.round(w / 1.6)), nz = Math.max(1, Math.round(d / 1.6)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) spotAt(x0 + w * (i + .5) / nx, ty, z0 + d * (j + .5) / nz, fora(c) ? 3 : 5, 'white'); } }
  if (EXT) { // terreno: pisos em degraus, rampa em x e o chão em volta
    for (const [m, a, b, d, f, y, ya, yb] of EXT.pisos || []) { if (ya === undefined) { piso(m, a, b, d, f, y); box('cimento', a, y - .2, b, d, y - .001, f, { faces: 'RLFB' }); } else { quad(m, V(a, ya, f), V(d - a, yb - ya, 0), V(0, 0, b - f), { res: 45 }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([b, f].flatMap((z, i) => { const p = [[a, ya, z], [a, -.3, z], [d, -.3, z], [a, ya, z], [d, -.3, z], [d, yb, z]]; return (i ? p : p.reverse()).flat(); }), 3)); mesh('cimento', g); } }
    const [a, b, d, f] = EXT.r[0], y = Math.min(0, ...(EXT.pisos || []).map(p => Math.min(p[5], p[7] ?? 0, p[6] ?? 0))) - .02, cx = (a + d) / 2, cz = (b + f) / 2; quad(EXT.entorno || 'grama', V(cx - 38, y, cz + 38), V(76, 0, 0), V(0, 0, -76), { res: 5 });
    const e = D.esp; colliders.push([0, 0, D.W, e], [0, D.D - e, D.W, D.D], [0, 0, e, D.D], [D.W - e, 0, D.W, D.D]); }
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j], p = a.r, q = b.r, ox = Math.min(p[2], q[2]) - Math.max(p[0], q[0]), oz = Math.min(p[3], q[3]) - Math.max(p[1], q[1]); if (ox > .02 && oz > .02) avisos.push(`cômodos ${a.c.id} e ${b.c.id} se sobrepõem ${ox.toFixed(2)} x ${oz.toFixed(2)} m`); else if (a.c !== b.c && Math.max(ox, oz) > .3 && Math.min(ox, oz) > -EPS) links.push([a.c.id, b.c.id, null]); }

  // ---------- esquadrias (local: x ao longo da parede, +z para dentro do cômodo c) ----------
  const macaneta = (x, y, z, dir, s) => { box('black', x - .025, y - .07, Math.min(z, z + s * .006), x + .025, y + .03, Math.max(z, z + s * .006)); tube('black', [[x, y, z], [x, y, z + s * .045], [x + dir * .12, y, z + s * .045]], .009, { fillet: .012 }); };
  const folha = (a, b, y0, y1, z, f = .045) => { box('alu', a, y0, z - .018, a + f, y1, z + .018); box('alu', b - f, y0, z - .018, b, y1, z + .018); box('alu', a + f, y0, z - .018, b - f, y0 + f, z + .018); box('alu', a + f, y1 - f, z - .018, b - f, y1, z + .018); box('glass', a + f, y0 + f, z - .003, b - f, y1 - f, z + .003, { faces: 'FB' }); };
  for (const a of abre) { const n0 = pieces.length, { o, t, id } = a, L = o.l / 2, h = t / 2, [y0, y1] = a.y, s = (o.abre === 'dir') !== !!o.flip ? 1 : -1;
    if (y0 < .01) piso(a.c.piso, ...a.r, .001);
    if (a.viz) links.push([a.c.id, a.viz.id, o.t === 'porta' ? id : null]);
    at(a.x, 0, a.z, RY[o.lado], () => {
      if (y0 > .01) box('stone2', -L, y0 - .001, -h, L, y0 + .012, h + .02, { faces: 'TF' }); box('white', -L, y1 - .001, -h, L, y1 + .01, h, { faces: 'D' });
      if (o.t === 'porta' || o.t === 'entrada') { for (const [p, q] of [[-L - .05, -L + .015], [L - .015, L + .05]]) box('door', p, 0, -h - .012, q, y1, h + .012); box('door', -L - .05, y1 - .015, -h - .012, L + .05, y1 + .05, h + .012);
        const w = L - .018, c = wp(0, 0, 0), pv = wp(s * w, 0, h); inGroup(id, { pivot: [pv.x, 0, pv.z], swing: s * 1.5, name: o.t === 'entrada' ? 'Porta de entrada' : 'Porta', near: o.t === 'porta' ? [c.x, c.z] : null }, () => { box('door', -w, .008, h - .035, w, y1 - .018, h); macaneta(-s * (w - .06), 1.02, h, s, 1); macaneta(-s * (w - .06), 1.02, h - .035, s, -1); });
        if (o.t === 'entrada') { const p = wp(0, 0, h + .55); spots.push({ n: 'Porta de entrada', a: [p.x, p.z], g: [id] }); col(-L, -h, L, h, 1); const b = L + .3, z = -h - 1.2; box('plaster', -b, 0, z - .02, b, H, z, { faces: 'F' }); box('plaster', -b - .02, 0, z, -b, H, -h, { faces: 'R' }); box('plaster', b, 0, z, b + .02, H, -h, { faces: 'L' }); quad('floor', V(-b, 0, -h), V(2 * b, 0, 0), V(0, 0, -1.2)); quad('ceilwhite', V(-b, H, z), V(2 * b, 0, 0), V(0, 0, 1.2)); spotAt(0, H, -h - .6, 4, 'white'); } }
      if (o.t === 'janela' || o.t === 'correr') { box('alu', -L, y0, -.05, L, y0 + .02, .05); box('alu', -L, y1 - .025, -.05, L, y1, .05); box('alu', -L, y0 + .02, -.05, -L + .025, y1 - .025, .05); box('alu', L - .025, y0 + .02, -.05, L, y1 - .025, .05); const ya = y0 + .02, yb = y1 - .025, A = L - .025;
        if (o.t === 'correr' && o.folhas > 2) { // mão amiga: a primeira folha é fixa e as outras correm para cima dela
          const n = o.folhas, w = 2 * A / n, c = wp(0, 0, 0), dir = V(1, 0, 0).transformDirection(M); for (let i = 0; i < n; i++) { const x0 = s > 0 ? A - w * (i + 1) : -A + w * i, z = -.05 + .05 * i, fz = () => { folha(x0 - .01, x0 + w + .01, ya, yb, z); if (i === n - 1) { const hx = s > 0 ? x0 + .05 : x0 + w - .05; for (const q of [-1, 1]) { tube('black', [[hx, .75, z + q * .06], [hx, 1.55, z + q * .06]], .012); for (const y of [.8, 1.5]) tube('black', [[hx, y, z], [hx, y, z + q * .06]], .008); } } };
            if (!i) { fz(); col(x0, -h, x0 + w, h); } else { const k = s * w * i; inGroup(id + '-' + i, { pivot: [c.x, 0, c.z], swing: 0, slide: [dir.x * k, dir.z * k], name: 'Porta de vidro', near: [c.x, c.z], raio: o.l * .5 + .35 }, fz); } } }
        else if (o.t === 'correr') { folha(...(s > 0 ? [-.03, A] : [-A, .03]), ya, yb, -.025); folha(...(s > 0 ? [-.06, A - .04] : [-A + .04, .06]), ya, yb, .025); col(...(s > 0 ? [-.06, -h, L, h] : [-L, -h, .06, h])); }
        else { const n = o.folhas || Math.max(1, Math.round(o.l / 1)); for (let i = 0; i < n; i++) folha(-A + 2 * A * i / n, -A + 2 * A * (i + 1) / n, ya, yb, (i % 2 ? 1 : -1) * .02); if (y0 < .5 && o.travessa !== false) box('alu', -A, 1.03, -.04, A, 1.09, .04); col(-L, -h, L, h, 1); }
        if (a.ext && !EXT) { const p = wp(-L, 0, -h - .01), q = wp(L, 0, -h - .01), n = V(0, 0, -1).transformDirection(M); win.push({ o: p.toArray(), u: q.sub(p).toArray(), y0: ya, y1: yb, n: n.toArray(), area: o.l * (yb - ya) }); }
        if (o.cortina) { const i = a.F.h ? 0 : 1, lo = a.F.r[i], hi = a.F.r[i + 2], neg = RY[o.lado] === Math.PI || o.lado === 'esq', dl = neg ? hi - o.em : o.em - lo, dr = neg ? o.em - lo : hi - o.em, g = Math.max(.28, o.l * .16), y = H - .14, A0 = Math.max(-L - .25, -dl + .04), B0 = Math.min(L + .25, dr - .04); at(0, 0, h + .09, Math.PI / 2, () => { curtain(0, A0, A0 + g, .015, y, Math.max(4, Math.round(g * 18))); curtain(0, B0 - g, B0, .015, y, Math.max(4, Math.round(g * 18))); }); } }
    }); for (const p of pieces.slice(n0)) p.vao = 1; }

  // ---------- móveis ----------
  const K = { THREE, V, H, at, inGroup, quad, box, mesh, rbox, cyl, tube, lathe, loft, spotAt, led, light, slats, plant, pot, curtain, books, bottle, foldStack, basket, handleBasket, textos: D.textos ??= [], pbr: D.pbr, wireBasket, spray, pump, rnd, rr, col, uso, espelho, wp }, CAT = catalogo(K), pes = [], focos = [];
  const fx2 = (f, a, b) => [f(a), f(b)].sort((p, q) => p - q).map(v => v.toFixed(2)).join(' a ');
  const SOLTO = /^(tapete|cobertura|trilho|ripado|letreiro|quadro|espelho|pendente|ar|aereo|tv|caixas)$/;
  D.moveis.forEach((o, n) => { const nm = `móvel ${n + 1} (${o.t}${o.c ? ' em ' + o.c : ''})`, T = CAT[o.t]; if (!T) return avisos.push(`${nm}: tipo não existe. Tipos: ${Object.keys(CAT).join(' ')}`); o = { ...T.d, ...o }; let x, z, ry;
    if (o.lado) { const c = D.comodos.find(c => c.id === o.c); if (!c) return avisos.push(`${nm}: cômodo não existe`); const b0 = c.r[0], h = o.lado === 'cima' || o.lado === 'baixo'; o.em ??= h ? (b0[0] + b0[2]) / 2 : (b0[1] + b0[3]) / 2; const F = face(c, o.lado, o.em); if (!F) return avisos.push(`${nm}: "em" fora da parede`); ry = RY[o.lado]; const at0 = F.at - F.s * (o.d || 0); [x, z] = h ? [o.em, at0] : [at0, o.em]; }
    else if (o.p) { ry = o.giro !== undefined ? o.giro * Math.PI / 180 : RY[{ baixo: 'cima', cima: 'baixo', dir: 'esq', esq: 'dir' }[o.frente || 'baixo']]; x = o.p[0] - Math.sin(ry) * o.f / 2; z = o.p[1] - Math.cos(ry) * o.f / 2; } else return avisos.push(`${nm}: falta "lado" ou "p"`);
    at(x, o.y0 ?? chao(x + Math.sin(ry) * o.f / 2, z + Math.cos(ry) * o.f / 2), z, ry, () => { const e = .025, q = [wp(-o.l / 2, 0, 0), wp(o.l / 2, 0, o.f)], b = [Math.min(q[0].x, q[1].x), Math.min(q[0].z, q[1].z), Math.max(q[0].x, q[1].x), Math.max(q[0].z, q[1].z)];
      if (!SOLTO.test(o.t) && o.t !== 'churrasqueira') { for (const [u, w] of [[b[0] + e, b[1] + e], [b[2] - e, b[1] + e], [b[0] + e, b[3] - e], [b[2] - e, b[3] - e]]) if (!roomAt(u, w)) { avisos.push(`${nm}: atravessa a parede (ocupa x ${fx2(D.ix, b[0], b[2])}, z ${fx2(D.iz, b[1], b[3])})`); break; } }
      if (!SOLTO.test(o.t)) { for (const p of pes) { const ox = Math.min(b[2], p.b[2]) - Math.max(b[0], p.b[0]), oz = Math.min(b[3], p.b[3]) - Math.max(b[1], p.b[1]); if (ox > .04 && oz > .04) avisos.push(`${nm} bate em ${p.nm}: ${ox.toFixed(2)} x ${oz.toFixed(2)} m`); }
        for (const a of abre) if (a.o.t !== 'janela') { const g = a.F.h ? [a.r[0], a.r[1] - .5, a.r[2], a.r[3] + .5] : [a.r[0] - .5, a.r[1], a.r[2] + .5, a.r[3]], ox = Math.min(b[2], g[2]) - Math.max(b[0], g[0]), oz = Math.min(b[3], g[3]) - Math.max(b[1], g[1]); if (ox > .1 && oz > .1) avisos.push(`${nm} atrapalha a passagem: ${a.o.t} de ${a.o.c}/${a.o.lado}`); } pes.push({ nm, b }); focos.push([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, o.l]); }
      T.f(o); }); });

  // ---------- resumo para o motor ----------
  const area = c => c.r.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0), maior = c => [...c.r].sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
  const ROOMS = Object.fromEntries(D.comodos.map(c => { const q = maior(c), i = k => Math[k < 2 ? 'min' : 'max'](...c.r.map(r => r[k])); return [c.id, { min: [i(0), 0, i(1)], max: [i(2), c.externo ? 9 : H, i(3)], probe: c.externo ? [(q[0] + q[2]) / 2, 1.6, q[3] - .6] : [(q[0] + q[2]) / 2, 1.4, (q[1] + q[3]) / 2] }]; }));
  const m = [...win].sort((a, b) => b.area - a.area)[0], sun = m ? (() => { const u = V(...m.u).normalize(); return V(...m.n).multiplyScalar(.8).add(V(0, .5, 0)).addScaledVector(u, .3).normalize().toArray(); })() : [0, -1, 0]; if (!m && !EXT) avisos.push('nenhuma janela para fora: não entra luz do dia');
  const p0 = .25, dx = .3, probe = { x0: p0, z0: p0, dx, dz: dx, nx: Math.ceil((D.W - p0) / dx), nz: Math.ceil((D.D - p0) / dx), ys: [.25, .95, 1.6] };
  if (EXT) { const v = V(...(D.sol || [-.5, .75, .6])).normalize(); sun.splice(0, 3, v.x, v.y, v.z); links.length || avisos.push('nenhuma abertura entre o interior e a área externa'); }
  return { ext: EXT?.id, chao, textos: D.textos, vistas: D.vistas, focos, pieces, lights, colliders, groups, mirrors, caps, spots, links, win, sun, probe, ROOMS, roomOf, roomAt, H, W: D.W, D: D.D, avisos, comodos: D.comodos.map(c => ({ id: c.id, nome: c.nome, externo: c.externo, cotas: c.externo ? c.cotas || [maior(c)] : null, rot: c.rotulo || (c.externo ? [(maior(c)[0] + maior(c)[2]) / 2, maior(c)[3] - .5] : null), area: c.area ?? area(c), m: maior(c), ver: c.ver, r: c.r })) };
}
