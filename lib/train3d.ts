import * as THREE from "three";

/** Coarse service family, used for the 2D silhouettes' nose length. */
export type TrainFamily = "av" | "intercity" | "regionale";
/** Livery family: which real rolling stock the model and icon are drawn after. */
export type TrainLivery = "frecciarossa" | "frecciargento" | "italo" | "intercity" | "regionale" | "sta";
export type Tone = "green" | "amber" | "red" | "gray";

export function trainFamily(category: string, operator: string): TrainFamily {
  const value = category.toUpperCase();
  if (operator === "italo" || /^(FR|FA|AV|NTV|ITA)/.test(value)) return "av";
  if (/^(IC|EC|FB)/.test(value)) return "intercity";
  return "regionale";
}

export function trainLivery(category: string, operator: string): TrainLivery {
  const value = category.toUpperCase();
  if (operator === "italo" || /^(ITA|NTV)/.test(value)) return "italo";
  if (operator === "sta") return "sta";
  if (/^(FR|AV)/.test(value)) return "frecciarossa";
  if (/^(FA|FB)/.test(value)) return "frecciargento";
  if (/^(IC|EC|EN)/.test(value)) return "intercity";
  return "regionale";
}

export const toneColors: Record<Tone, number> = { green: 0x1f9d55, amber: 0xd99a22, red: 0xd9443a, gray: 0x8d9099 };

export function mapModelRotation(bearing: number): number {
  return bearing * Math.PI / 180;
}

/* ------------------------------------------------------------------------
 * Geometry: each car is lofted from cross-sections along its length (Y axis,
 * nose toward +Y, Z up, meters). Faces are painted one by one from a livery
 * function, so bands, windows and doors have crisp edges like real paint.
 * --------------------------------------------------------------------- */

type Nose = { length: number; tipWidth: number; tipHeight: number; power: number; bulge: number };
type Spec = { height: number; carLength: number; nose: Nose; doubleDeck?: boolean; doors: number[]; windowEvery: number };

const SPECS: Record<TrainLivery, Spec> = {
  // ETR 400: long, low, pointed nose (~9 m of taper).
  frecciarossa: { height: 3.45, carLength: 26, nose: { length: 9.5, tipWidth: 0.22, tipHeight: 0.32, power: 1.7, bulge: 0.18 }, doors: [3.2], windowEvery: 2.2 },
  // ETR 600 / 485: medium pointed nose.
  frecciargento: { height: 3.35, carLength: 25, nose: { length: 6.5, tipWidth: 0.3, tipHeight: 0.42, power: 1.6, bulge: 0.12 }, doors: [3.0], windowEvery: 2.2 },
  // AGV 575: rounded, blunt-ish dome nose.
  italo: { height: 3.4, carLength: 24, nose: { length: 6.2, tipWidth: 0.42, tipHeight: 0.5, power: 2.2, bulge: 0.3 }, doors: [3.0], windowEvery: 2.2 },
  // Locomotive-hauled: short sloped cab.
  intercity: { height: 3.5, carLength: 19, nose: { length: 1.6, tipWidth: 0.86, tipHeight: 0.84, power: 1.4, bulge: 0.08 }, doors: [], windowEvery: 2.4 },
  // Rock / Pop: double-deck regional, short raked cab.
  regionale: { height: 3.95, carLength: 24, nose: { length: 2.6, tipWidth: 0.72, tipHeight: 0.66, power: 1.5, bulge: 0.14 }, doubleDeck: true, doors: [5.5, 17.5], windowEvery: 1.65 },
  // FLIRT: short rounded cab.
  sta: { height: 3.55, carLength: 20, nose: { length: 2.4, tipWidth: 0.68, tipHeight: 0.7, power: 1.8, bulge: 0.18 }, doors: [4.5, 14], windowEvery: 1.65 },
};

const HALF_WIDTH = 1.45, FLOOR = 0.62;

type FaceInfo = { y: number; u: number; zf: number; side: boolean; roof: boolean; front: boolean; head: boolean; carLength: number };
type Paint = (f: FaceInfo) => number;

const C = {
  dark: 0x14171c, glass: 0x1b2430, skirt: 0x2e3136, roofGrey: 0x8e939b,
  silver: 0xd5d8dc, red: 0xc8102e, ruby: 0xa3132c, gold: 0xc9a24a,
  white: 0xf1f2f3, grey: 0x7a7f87, darkGrey: 0x4a4f57, green: 0x1d9a5b, yellow: 0xf2c230, blue: 0x1d4596, staGreen: 0x7fb241,
};

function windowsAt(f: FaceInfo, spec: Spec): boolean {
  if (f.u > 0.02) return false;
  const deck = (lo: number, hi: number) => f.zf > lo && f.zf < hi;
  const inBand = spec.doubleDeck ? deck(0.28, 0.44) || deck(0.6, 0.78) : deck(0.54, 0.76);
  if (!inBand) return false;
  if (spec.doors.some(d => Math.abs(f.y - d) < 0.9)) return false;
  const local = ((f.y % spec.windowEvery) + spec.windowEvery) % spec.windowEvery;
  return local > 0.28;
}
function doorAt(f: FaceInfo, spec: Spec) {
  return f.u <= 0.02 && f.zf > 0.04 && f.zf < 0.8 && spec.doors.some(d => Math.abs(f.y - d) < 0.65);
}
function windscreen(f: FaceInfo, lo: number, hi: number, from = 0.25, to = 0.8) {
  return f.head && f.u > from && f.u < to && f.zf > lo && f.zf < hi;
}

const LIVERIES: Record<TrainLivery, (spec: Spec) => Paint> = {
  frecciarossa: spec => f => {
    if (f.roof) return C.roofGrey;
    if (f.zf < 0.06) return C.skirt;
    if (windscreen(f, 0.5, 0.86, 0.3, 0.72)) return C.glass;
    if (windowsAt(f, spec)) return C.dark;
    if (f.u > 0.85) return C.red;
    if (f.zf < 0.3 + 0.5 * Math.pow(f.u, 1.3)) return C.red;
    if (doorAt(f, spec)) return 0xc6c9ce;
    return C.silver;
  },
  frecciargento: spec => f => {
    if (f.roof) return C.roofGrey;
    if (f.zf < 0.06) return C.skirt;
    if (windscreen(f, 0.48, 0.84, 0.28, 0.75)) return C.glass;
    if (windowsAt(f, spec)) return C.dark;
    if (f.zf > 0.36 && f.zf < 0.42) return C.red;
    if (f.zf < 0.36) return C.grey;
    return C.silver;
  },
  italo: spec => f => {
    if (f.roof) return 0x3b3e44;
    if (f.zf < 0.06) return C.skirt;
    if (windscreen(f, 0.48, 0.84, 0.28, 0.78)) return C.glass;
    if (windowsAt(f, spec)) return C.dark;
    if (f.zf > 0.3 && f.zf < 0.345 && f.u < 0.6) return C.gold;
    if (doorAt(f, spec)) return 0x8e1027;
    return C.ruby;
  },
  intercity: spec => f => {
    if (f.roof) return C.roofGrey;
    if (f.zf < 0.07) return C.skirt;
    if (windscreen(f, 0.58, 0.86, 0.05, 1.01)) return C.glass;
    if (windowsAt(f, spec)) return C.dark;
    if (f.zf < 0.3) return C.darkGrey;
    if (f.zf < 0.36) return C.blue;
    return C.white;
  },
  regionale: spec => f => {
    if (f.roof) return 0xb9bdc3;
    if (f.zf < 0.05) return C.skirt;
    if (windscreen(f, 0.55, 0.86, 0.15, 0.95)) return C.glass;
    if (f.head && f.u > 0.4 && f.zf < 0.5) return f.zf < 0.12 ? C.yellow : C.green;
    if (doorAt(f, spec)) return f.zf < 0.46 ? C.green : 0x26323d;
    if (windowsAt(f, spec)) return C.dark;
    if (f.zf < 0.2) return C.grey;
    if (f.zf < 0.25) return C.green;
    if (f.zf < 0.27) return C.yellow;
    return C.white;
  },
  sta: spec => f => {
    if (f.roof) return 0xb9bdc3;
    if (f.zf < 0.06) return C.skirt;
    if (windscreen(f, 0.5, 0.86, 0.15, 0.95)) return C.glass;
    if (doorAt(f, spec)) return C.staGreen;
    if (windowsAt(f, spec)) return C.dark;
    if (f.head && f.u > 0.5 && f.zf < 0.45) return C.darkGrey;
    if (f.zf < 0.26) return C.darkGrey;
    if (f.zf < 0.3) return C.staGreen;
    return C.white;
  },
};

/** Half cross-section from bottom center to roof center, as [x, z] in unit space (x 0..1 of half width, z 0..1 of height). */
const PROFILE: Array<[number, number]> = (() => {
  const p: Array<[number, number]> = [[0, 0], [0.9, 0], [0.97, 0.02], [0.985, 0.05], [0.99, 0.06]];
  // Side: points at every band boundary any livery uses, so paint edges stay sharp.
  for (const z of [0.12, 0.2, 0.25, 0.27, 0.28, 0.3, 0.345, 0.36, 0.42, 0.44, 0.48, 0.5, 0.54, 0.55, 0.58, 0.6, 0.66, 0.76, 0.78, 0.8, 0.84, 0.86]) {
    const tumble = z > 0.6 ? 1 - (z - 0.6) * 0.12 : 1; // slight inward lean toward the roof
    p.push([tumble, z]);
  }
  for (let i = 1; i <= 7; i++) {
    const a = (i / 7) * (Math.PI / 2);
    p.push([0.95 * Math.cos(a) * 0.92 + (1 - Math.cos(a)) * 0, 0.86 + 0.14 * Math.sin(a)]);
  }
  p[p.length - 1] = [0, 1];
  return p;
})();

type Station = { y: number; w: number; bottom: number; h: number; u: number };

function stations(spec: Spec, head: boolean, step: number): Station[] {
  const L = spec.carLength, out: Station[] = [];
  const noseStart = head ? L - spec.nose.length : L;
  const ys = new Set<number>([0, L]);
  for (let y = 0; y <= noseStart; y += step) ys.add(Math.round(y * 100) / 100);
  for (let y = 0; y <= L; y += spec.windowEvery) { ys.add(Math.round(y * 100) / 100); ys.add(Math.round((y + 0.28) * 100) / 100); }
  for (const d of spec.doors) for (const o of [-0.9, -0.65, 0.65, 0.9]) ys.add(d + o);
  if (head) for (let i = 1; i <= 26; i++) ys.add(noseStart + spec.nose.length * (1 - Math.pow(1 - i / 26, 1.35)));
  for (const y of [...ys].filter(v => v >= 0 && v <= L).sort((a, b) => a - b)) {
    const u = head && y > noseStart ? (y - noseStart) / spec.nose.length : 0;
    const n = spec.nose;
    const w = 1 - (1 - n.tipWidth) * Math.pow(u, n.power + 0.6);
    // The roofline drops faster than the bottom rises: an aerodynamic wedge.
    const top = 1 - (1 - n.tipHeight) * Math.pow(u, n.power) * (1 - n.bulge * Math.sin(u * Math.PI));
    const bottom = 0.04 * u;
    out.push({ y, w: Math.max(0.05, w), bottom, h: Math.max(0.05, top - bottom), u });
  }
  return out;
}

function buildCar(livery: TrainLivery, head: boolean, step: number, flat = false): THREE.Mesh {
  const spec = SPECS[livery], paint = LIVERIES[livery](spec);
  const rings = stations(spec, head, step);
  const profile = [...PROFILE.slice().reverse().map(([x, z]) => [-x, z] as [number, number]).slice(0, -1), ...PROFILE];
  const cols = profile.length;
  const positions: number[] = [], colors: number[] = [];
  const color = new THREE.Color();
  const vertex = (r: Station, [x, z]: [number, number]) => [x * HALF_WIDTH * r.w, r.y - spec.carLength / 2, FLOOR + (r.bottom + z * r.h) * spec.height];
  const pushFace = (a: number[], b: number[], c: number[], info: FaceInfo) => {
    color.setHex(paint(info)).convertSRGBToLinear();
    for (const v of [a, b, c]) { positions.push(v[0], v[1], v[2]); colors.push(color.r, color.g, color.b); }
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let j = 0; j < cols - 1; j++) {
      const p0 = profile[j], p1 = profile[j + 1];
      const zMid = (p0[1] + p1[1]) / 2;
      const info: FaceInfo = { y: (r0.y + r1.y) / 2, u: (r0.u + r1.u) / 2, zf: zMid, side: zMid < 0.86, roof: zMid > 0.88 && (r0.u + r1.u) / 2 < 0.04, front: false, head, carLength: spec.carLength };
      const a = vertex(r0, p0), b = vertex(r1, p0), c = vertex(r1, p1), d = vertex(r0, p1);
      pushFace(a, b, c, info); pushFace(a, c, d, info);
    }
  }
  // Caps: the rear always, the front only on intermediate cars (head ends in a nose tip).
  const capAt = (r: Station, flip: boolean, front: boolean) => {
    const center = vertex(r, [0, 0.5]);
    for (let j = 0; j < cols - 1; j++) {
      const a = vertex(r, profile[j]), b = vertex(r, profile[j + 1]);
      const zf = (profile[j][1] + profile[j + 1][1]) / 2;
      const info: FaceInfo = { y: r.y, u: r.u, zf, side: false, roof: false, front, head, carLength: spec.carLength };
      if (flip) pushFace(center, b, a, info); else pushFace(center, a, b, info);
    }
  };
  capAt(rings[0], false, false);
  capAt(rings[rings.length - 1], true, true);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  // Smooth normals across faces that share a position, so the body reads as painted metal, not facets.
  const merged = geometry.clone();
  merged.deleteAttribute("color");
  const indexed = mergeByPosition(merged);
  indexed.computeVertexNormals();
  const smooth = indexed.toNonIndexed();
  geometry.setAttribute("normal", smooth.getAttribute("normal"));
  merged.dispose(); indexed.dispose(); smooth.dispose();
  // On the map, MapLibre's camera gives three.js no real view direction: a view-dependent (PBR) material
  // would kill the diffuse light through Fresnel and render the train almost black. Lambert is view-independent.
  const material = flat
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.18, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  return mesh;
}

/** Minimal vertex weld by exact position (avoids pulling in BufferGeometryUtils). */
function mergeByPosition(source: THREE.BufferGeometry) {
  const pos = source.getAttribute("position");
  const map = new Map<string, number>(), unique: number[] = [], index: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    let id = map.get(key);
    if (id === undefined) { id = unique.length / 3; map.set(key, id); unique.push(pos.getX(i), pos.getY(i), pos.getZ(i)); }
    index.push(id);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(unique, 3));
  g.setIndex(index);
  return g;
}

function running(group: THREE.Group, spec: Spec, offsetY: number, head: boolean) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x24272c, metalness: 0.5, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.85, roughness: 0.35 });
  const L = spec.carLength;
  for (const at of [-L / 2 + 3.2, L / 2 - (head ? spec.nose.length * 0.6 + 2.6 : 3.2)]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.8, 0.45), metal);
    frame.position.set(0, offsetY + at, 0.5);
    group.add(frame);
    for (const axle of [-0.95, 0.95]) for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 20), steel);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.72, offsetY + at + axle, 0.46);
      group.add(wheel);
    }
  }
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.6, L * 0.72, 0.36), metal);
  skirt.position.set(0, offsetY - (head ? spec.nose.length * 0.25 : 0), 0.74);
  group.add(skirt);
}

function pantograph(group: THREE.Group, spec: Spec, y: number) {
  const rod = new THREE.MeshStandardMaterial({ color: 0x3b3f46, metalness: 0.7, roughness: 0.4 });
  const top = FLOOR + spec.height;
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.6, 0.18), rod);
  base.position.set(0, y, top + 0.05);
  group.add(base);
  const arm = (from: THREE.Vector3, to: THREE.Vector3, r = 0.045) => {
    const dir = new THREE.Vector3().subVectors(to, from);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 8), rod);
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(m);
  };
  const knee = new THREE.Vector3(0, y - 1.1, top + 0.75), head = new THREE.Vector3(0, y + 0.2, top + 1.35);
  for (const s of [-0.45, 0.45]) arm(new THREE.Vector3(s, y + 0.5, top + 0.12), new THREE.Vector3(s * 0.4, knee.y, knee.z));
  arm(knee, head);
  const bow = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.08), rod);
  bow.position.copy(head);
  group.add(bow);
}

function lights(group: THREE.Group, spec: Spec, y: number) {
  const n = spec.nose, glow = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  const z = FLOOR + spec.height * (n.tipHeight * 0.5 + 0.06);
  for (const s of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), glow);
    lamp.scale.set(1.4, 0.5, 0.7);
    lamp.position.set(s * HALF_WIDTH * Math.max(0.3, n.tipWidth) * 0.72, y - 0.18, z);
    group.add(lamp);
  }
}

/**
 * A recognisable model of the real rolling stock for the category (Frecciarossa 1000,
 * Italo AGV, Rock/Pop regionals…). It is still indicative: the feed does not identify the unit.
 * Nose points toward +Y. `cars` = head car plus trailing cars. `tone` adds a status strip on the roof
 * (useful on the 3D map, where delay must stay readable).
 */
export function createTrainModel(livery: TrainLivery | TrainFamily, tone?: Tone, options: { cars?: number; detail?: "high" | "low"; flat?: boolean } = {}): THREE.Group {
  const kind: TrainLivery = livery === "av" ? "frecciarossa" : livery === "intercity" ? "intercity" : livery === "regionale" ? "regionale" : livery;
  const spec = SPECS[kind], cars = Math.max(1, options.cars ?? 1), step = options.detail === "low" ? 1.1 : 0.55;
  const group = new THREE.Group();
  let y = 0;
  for (let i = 0; i < cars; i++) {
    const head = i === 0;
    const car = buildCar(kind, head, step, options.flat);
    const center = y - spec.carLength / 2;
    car.position.y = center;
    group.add(car);
    running(group, spec, center, head);
    if (i > 0) {
      const gangway = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, spec.height * 0.8), new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.9 }));
      gangway.position.set(0, y + 0.1, FLOOR + spec.height * 0.45);
      group.add(gangway);
    }
    if (head && kind !== "intercity") pantograph(group, spec, center - spec.carLength * 0.12);
    if (kind === "intercity" && i === 0) pantograph(group, spec, center - spec.carLength * 0.25);
    y -= spec.carLength + 0.8;
  }
  lights(group, spec, 0);
  if (tone) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.2, spec.carLength * 0.5, 0.12), new THREE.MeshBasicMaterial({ color: toneColors[tone] }));
    strip.position.set(0, -spec.carLength / 2 - spec.nose.length * 0.15, FLOOR + spec.height + 0.08);
    group.add(strip);
  }
  // Re-center so the model's origin sits mid-train; the map scales by overall length.
  const length = -y - 0.8;
  for (const child of group.children) child.position.y += length / 2;
  group.userData.length = length;
  group.userData.livery = kind;
  return group;
}

export function disposeTrainModel(group: THREE.Group) {
  group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material.dispose();
  });
}
