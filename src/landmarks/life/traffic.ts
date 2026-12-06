import * as THREE from 'three';
import { Buf, KIND, KIND_FLOOD, hex, shade } from '../../geo/buf.ts';
import { cityMaterial, enc } from '../../geo/materials.ts';
import { bridgeProfiles, resample } from '../../geo/bridges.ts';
import { quality } from '../../config.ts';
import { rng, readRoads, seek, place, chain, placeById, truongTienFrame, BRIDGE_TOP, tmp } from './paths.ts';

const TRAFFIC_SEED = 1899;
const MIN_ROUTE_LEN_M = 160;
const TRUNK_MIN_LEN_M = 400;
const CYCLO_HUB_RADIUS_M = 450;
const CYCLO_MIN_SPAN_M = 80;
const CYCLO_HUB_IDS = ['kydai', 'ngomon', 'dongba', 'photay', 'ndchieu'];
const MAX_STEP_DT_S = 0.1;
const LANE_DRIFT_SPEED = 2.5;
const FAR_LOD_M = 900;
const FAR_LOD_SQ = FAR_LOD_M * FAR_LOD_M;
const PILLION_SHARE = 0.35;

const VEHICLE_HALF_W: Record<string, number> = { bike: 0.34, car: 0.9, bus: 1.25, cyclo: 0.52, shuttle: 0.78, delivery: 0.38 };
const VEHICLE_COL_R: Record<string, number> = { bike: 0.72, car: 1.85, bus: 3.1, cyclo: 1.05, shuttle: 1.75, delivery: 0.78 };
const MESH_INDEX: Record<string, number> = { bike: 0, car: 1, cyclo: 2, bus: 3, shuttle: 4, delivery: 5 };

const VEHICLE_COLORS: Record<string, number[][]> = {
  bike: ['#b3352b', '#2f4f7a', '#2a2a2e', '#e8e4da', '#d6a12e', '#3f7a5a', '#7a3f5a'].map(hex),
  car: ['#eeeae2', '#c9c9c6', '#2e3338', '#10a37f', '#2f8a5a', '#8a2f2c', '#3f5f8a', '#e3b336'].map(hex),
  bus: ['#e2b43c', '#2f7f9e', '#d9dcd6', '#c84b31', '#228b63'].map(hex),
  cyclo: ['#3f6b5a', '#7a3a34', '#33415e', '#c8a24a'].map(hex),
  shuttle: ['#1ea896', '#2d7d9a', '#d48b2a', '#3c8c5c'].map(hex),
  delivery: ['#16a34a', '#ea580c', '#eab308', '#2563eb'].map(hex),
};

const RIDER_JACKET_COLORS = ['#3b5169', '#8a3934', '#4d654b', '#d9cbb3', '#2e3034', '#a56d3b'].map(hex);

function makeWeightedPicker<T>(list: T[], weightFn: (item: T) => number, rnd: () => number) {
  const cumulative: number[] = [];
  let total = 0;
  for (const item of list) { total += weightFn(item); cumulative.push(total); }
  return () => {
    const target = rnd() * total;
    let lo = 0, hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < target) lo = mid + 1; else hi = mid;
    }
    return list[lo];
  };
}

function addWheel(buf: Buf, cx: number, cy: number, cz: number, r: number, w: number, rubber: number[], rim: number[]) {
  buf.box(cx, cz, cy - r, cy + r, r * 1.9, w, 0, rubber);
  buf.box(cx, cz, cy - r * 0.5, cy + r * 0.5, r * 0.96, w + 0.02, 0, rim);
}

// Local space for traffic/street-life: +X forward, +Y up, +Z right
function buildVehicleGeometries() {
  const white = [1, 1, 1];
  const rubber = hex('#1d1e20');
  const rim = hex('#b8b5aa');
  const glass = hex('#3f515a');
  const skin = hex('#c99573');
  const darkPants = hex('#242a32');
  const helmet = hex('#e9e3d5');
  const headGlow = hex('#fff2c4');
  const tailGlow = hex('#cc3328');

  // 0: Motorbike + rider
  const bikeGeo = new Buf(96);
  addWheel(bikeGeo, 0.62, 0.28, 0, 0.28, 0.13, rubber, rim);
  addWheel(bikeGeo, -0.62, 0.28, 0, 0.28, 0.14, rubber, rim);
  bikeGeo.box(0.02, 0, 0.28, 0.72, 1.32, 0.28, 0, white);
  bikeGeo.box(0.45, 0, 0.66, 0.98, 0.26, 0.34, 0, white, { taper: 0.78 });
  bikeGeo.box(-0.18, 0, 0.72, 0.85, 0.72, 0.28, 0, [0.2, 0.2, 0.22]);
  bikeGeo.box(0.44, 0, 0.94, 1.03, 0.16, 0.66, 0, [0.3, 0.3, 0.32]);
  // Night lights
  bikeGeo.kind = KIND.PLAIN + KIND_FLOOD;
  bikeGeo.box(0.62, 0, 0.78, 0.92, 0.12, 0.16, 0, headGlow);
  bikeGeo.box(-0.74, 0, 0.68, 0.80, 0.08, 0.14, 0, tailGlow);
  bikeGeo.kind = KIND.PLAIN;
  // Rider seated
  bikeGeo.box(0.05, 0.18, 0.44, 0.82, 0.22, 0.13, 0, darkPants);
  bikeGeo.box(0.05, -0.18, 0.44, 0.82, 0.22, 0.13, 0, darkPants);
  bikeGeo.box(-0.08, 0, 0.84, 1.36, 0.28, 0.42, 0, shade(white, 0.88), { taper: 0.9 });
  bikeGeo.box(0.18, 0.22, 1.04, 1.3, 0.36, 0.11, 0, shade(white, 0.82));
  bikeGeo.box(0.18, -0.22, 1.04, 1.3, 0.36, 0.11, 0, shade(white, 0.82));
  bikeGeo.box(-0.04, 0, 1.36, 1.56, 0.18, 0.18, 0, skin);
  bikeGeo.box(-0.04, 0, 1.48, 1.66, 0.24, 0.23, 0, helmet, { taper: 0.72 });

  // Optional pillion passenger geometry (rendered on subset of bikes)
  const pillionGeo = new Buf(48);
  pillionGeo.box(-0.28, 0.2, 0.48, 0.84, 0.2, 0.12, 0, darkPants);
  pillionGeo.box(-0.28, -0.2, 0.48, 0.84, 0.2, 0.12, 0, darkPants);
  pillionGeo.box(-0.38, 0, 0.84, 1.35, 0.26, 0.38, 0, white, { taper: 0.88 });
  pillionGeo.box(-0.36, 0, 1.35, 1.54, 0.17, 0.17, 0, skin);
  pillionGeo.box(-0.36, 0, 1.46, 1.63, 0.23, 0.22, 0, helmet, { taper: 0.72 });

  // 1: Sedan / Taxi / SUV
  const carGeo = new Buf(84);
  for (const ax of [-1.32, 1.32]) {
    for (const sz of [-0.84, 0.84]) addWheel(carGeo, ax, 0.32, sz, 0.32, 0.22, rubber, rim);
  }
  carGeo.box(0, 0, 0.28, 0.88, 4.3, 1.82, 0, white);
  carGeo.box(1.38, 0, 0.82, 0.98, 1.35, 1.72, 0, shade(white, 0.96), { taper: 0.94 });
  carGeo.box(-0.22, 0, 0.88, 1.46, 2.24, 1.56, 0, glass, { taper: 0.84 });
  carGeo.box(-0.22, 0, 1.42, 1.52, 1.82, 1.32, 0, white, { taper: 0.94 });
  carGeo.box(2.14, 0, 0.32, 0.46, 0.14, 1.62, 0, [0.22, 0.23, 0.24]);
  carGeo.box(-2.14, 0, 0.32, 0.46, 0.14, 1.62, 0, [0.22, 0.23, 0.24]);
  carGeo.kind = KIND.PLAIN + KIND_FLOOD;
  for (const sz of [-0.62, 0.62]) {
    carGeo.box(2.14, sz, 0.6, 0.76, 0.1, 0.26, 0, headGlow);
    carGeo.box(-2.14, sz, 0.62, 0.78, 0.1, 0.26, 0, tailGlow);
  }
  carGeo.kind = KIND.PLAIN;

  // 2: Huế Cyclo (xích lô)
  const cycloGeo = new Buf(84);
  addWheel(cycloGeo, 0.56, 0.32, -0.52, 0.32, 0.1, rubber, rim);
  addWheel(cycloGeo, 0.56, 0.32, 0.52, 0.32, 0.1, rubber, rim);
  addWheel(cycloGeo, -0.68, 0.32, 0, 0.32, 0.1, rubber, rim);
  cycloGeo.box(0.02, 0, 0.28, 0.44, 1.65, 0.96, 0, [0.24, 0.25, 0.26]);
  // Passenger cab & arched canopy hood
  cycloGeo.box(0.55, 0, 0.44, 0.96, 0.86, 0.92, 0, white);
  cycloGeo.box(0.32, 0, 0.96, 1.48, 0.52, 0.94, 0, shade(white, 0.86), { taper: 0.9 });
  cycloGeo.box(0.55, 0, 1.42, 1.54, 0.82, 0.94, 0, shade(white, 0.78), { taper: 0.92 });
  // Cyclo driver
  cycloGeo.box(-0.62, 0, 0.55, 0.86, 0.3, 0.22, 0, darkPants);
  cycloGeo.box(-0.7, 0, 0.86, 1.38, 0.28, 0.38, 0, [0.5, 0.62, 0.56]);
  cycloGeo.box(-0.66, 0, 1.38, 1.58, 0.18, 0.18, 0, skin);
  cycloGeo.box(-0.64, 0, 1.55, 1.72, 0.48, 0.48, 0, hex('#d7c28e'), { taper: 0.08 });
  cycloGeo.kind = KIND.PLAIN + KIND_FLOOD;
  cycloGeo.box(0.98, 0, 0.42, 0.52, 0.08, 0.14, 0, headGlow);
  cycloGeo.kind = KIND.PLAIN;

  // 3: Huế City / Tourist Bus
  const busGeo = new Buf(96);
  for (const ax of [-3.1, 3.1]) {
    for (const sz of [-1.14, 1.14]) addWheel(busGeo, ax, 0.48, sz, 0.48, 0.32, rubber, rim);
  }
  busGeo.box(0, 0, 0.42, 1.22, 10.6, 2.46, 0, white);
  busGeo.box(0, 0, 1.22, 2.65, 10.45, 2.4, 0, glass);
  busGeo.box(0, 0, 2.65, 2.98, 10.35, 2.38, 0, shade(white, 0.95), { taper: 0.96 });
  busGeo.box(-1.2, 0, 2.98, 3.22, 3.4, 1.4, 0, [0.76, 0.76, 0.74]);
  busGeo.box(1.8, 0, 2.98, 3.2, 2.2, 1.3, 0, [0.76, 0.76, 0.74]);
  busGeo.kind = KIND.PLAIN + KIND_FLOOD;
  for (const sz of [-0.88, 0.88]) {
    busGeo.box(5.26, sz, 0.68, 0.92, 0.12, 0.34, 0, headGlow);
    busGeo.box(-5.26, sz, 0.78, 1.05, 0.12, 0.32, 0, tailGlow);
  }
  busGeo.kind = KIND.PLAIN;

  // 4: Tourist Electric Shuttle (Xe điện du lịch Huế)
  const shuttleGeo = new Buf(96);
  for (const ax of [-1.25, 1.25]) {
    for (const sz of [-0.72, 0.72]) addWheel(shuttleGeo, ax, 0.28, sz, 0.28, 0.18, rubber, rim);
  }
  const creamRoof = hex('#f3eee1');
  const woodSeat = hex('#96633e');
  shuttleGeo.box(0, 0, 0.26, 0.76, 3.85, 1.54, 0, white);
  shuttleGeo.box(1.52, 0, 0.76, 1.18, 0.72, 1.48, 0, shade(white, 0.92), { taper: 0.88 });
  // Bench seat rows
  for (const bx of [0.32, -0.55, -1.35]) shuttleGeo.box(bx, 0, 0.74, 0.96, 0.42, 1.38, 0, woodSeat);
  // Roof canopy & pillars
  for (const px of [1.18, -0.1, -1.68]) {
    for (const sz of [-0.68, 0.68]) shuttleGeo.box(px, sz, 0.76, 2.02, 0.08, 0.08, 0, [0.28, 0.30, 0.32]);
  }
  shuttleGeo.box(-0.22, 0, 2.00, 2.12, 3.45, 1.52, 0, creamRoof, { taper: 0.96 });
  // Driver figure
  shuttleGeo.box(1.12, -0.35, 0.76, 1.34, 0.26, 0.36, 0, hex('#356a7e'));
  shuttleGeo.box(1.12, -0.35, 1.34, 1.54, 0.18, 0.18, 0, skin);
  shuttleGeo.kind = KIND.PLAIN + KIND_FLOOD;
  for (const sz of [-0.52, 0.52]) {
    shuttleGeo.box(1.92, sz, 0.56, 0.72, 0.10, 0.22, 0, headGlow);
    shuttleGeo.box(-1.92, sz, 0.58, 0.72, 0.10, 0.22, 0, tailGlow);
  }
  shuttleGeo.kind = KIND.PLAIN;

  // 5: Delivery Motorbike + Cargo Box (Xe máy shipper)
  const delivGeo = new Buf(96);
  addWheel(delivGeo, 0.62, 0.28, 0, 0.28, 0.13, rubber, rim);
  addWheel(delivGeo, -0.62, 0.28, 0, 0.28, 0.14, rubber, rim);
  delivGeo.box(0.02, 0, 0.28, 0.72, 1.32, 0.28, 0, [0.22, 0.24, 0.26]);
  delivGeo.box(0.45, 0, 0.66, 0.98, 0.26, 0.34, 0, white, { taper: 0.78 });
  delivGeo.box(0.44, 0, 0.94, 1.03, 0.16, 0.66, 0, [0.3, 0.3, 0.32]);
  // Rear delivery cargo box (tinted by instanceColor)
  delivGeo.box(-0.48, 0, 0.76, 1.28, 0.56, 0.54, 0, white);
  delivGeo.box(-0.48, 0, 1.24, 1.32, 0.58, 0.56, 0, shade(white, 0.85));
  delivGeo.kind = KIND.PLAIN + KIND_FLOOD;
  delivGeo.box(0.62, 0, 0.78, 0.92, 0.12, 0.16, 0, headGlow);
  delivGeo.box(-0.76, 0, 0.68, 0.80, 0.08, 0.14, 0, tailGlow);
  delivGeo.kind = KIND.PLAIN;
  // Courier rider
  delivGeo.box(0.05, 0.18, 0.44, 0.82, 0.22, 0.13, 0, darkPants);
  delivGeo.box(0.05, -0.18, 0.44, 0.82, 0.22, 0.13, 0, darkPants);
  delivGeo.box(-0.04, 0, 0.84, 1.36, 0.28, 0.42, 0, white, { taper: 0.9 });
  delivGeo.box(0.18, 0.22, 1.04, 1.3, 0.36, 0.11, 0, shade(white, 0.9));
  delivGeo.box(0.18, -0.22, 1.04, 1.3, 0.36, 0.11, 0, shade(white, 0.9));
  delivGeo.box(-0.02, 0, 1.36, 1.56, 0.18, 0.18, 0, skin);
  delivGeo.box(-0.02, 0, 1.48, 1.66, 0.24, 0.23, 0, shade(white, 0.95), { taper: 0.72 });

  return { meshes: [bikeGeo, carGeo, cycloGeo, busGeo, shuttleGeo, delivGeo], pillionGeo };
}

// Motorbikes, cars, buses and cyclos on the main streets — Huế moves on two wheels.
export function buildTraffic(data: any, group: THREE.Group) {
  const rnd = rng(TRAFFIC_SEED);
  const roads = readRoads(data);
  const profiles = bridgeProfiles(data);
  const lines = roads.filter((road: any) => road.c <= 2 && road.len > 1).map((road: any) => {
    const profile = road.bridge && profiles.get(road.flat);
    if (!profile) return { pts: road.pts, len: road.len, c: road.c, w: road.w, h: road.bridge ? BRIDGE_TOP + 0.02 : NaN };
    let acc = 0;
    const sampled = profile.rise > 0
      ? resample(road.pts, 2)
      : { pts: road.pts, s: road.pts.map((pt: number[], i: number) => (acc += i ? Math.hypot(pt[0] - road.pts[i - 1][0], pt[1] - road.pts[i - 1][1]) : 0)) };
    return {
      pts: sampled.pts, len: road.len, c: road.c, w: road.w, h: BRIDGE_TOP + 0.02,
      hs: sampled.s.map((dist: number) => Math.max(BRIDGE_TOP, profile.base(dist)) + profile.bump(dist) + 0.02),
    };
  });
  const paths = chain(lines, 1.5, (a: any, b: any) => Math.abs(a.c - b.c) <= 1).filter((path: any) => path.len > MIN_ROUTE_LEN_M);
  const ttFrame = truongTienFrame(data);
  if (!paths.length && !ttFrame) {
    return { update() {}, getNearby(_x: number, _z: number, _r: number, out: any[] = []) { out.length = 0; return out; } };
  }

  const places = placeById(data);
  const isLow = quality.low;
  const totalVehicles = isLow ? 250 : 700;
  const busCount = isLow ? 4 : 12;
  const cycloCount = isLow ? 6 : 18;
  const shuttleCount = isLow ? 4 : 12;
  const ttCount = ttFrame ? (isLow ? 14 : 40) : 0;
  const restCount = totalVehicles - busCount - cycloCount - shuttleCount - ttCount;

  const vehicles: any[] = [];
  const spawn = (kind: string, path: any, s0: number, s1: number, speed: number, lane: number, turnDur: number, scale: number[] | null = null) => {
    const dir = rnd() < 0.5 ? 1 : -1;
    const dist = s0 + rnd() * (s1 - s0);
    const seg = seek(path, dist, 1);
    const halfW = VEHICLE_HALF_W[kind] || 0.5;
    const effLane = path.hw ? Math.min(lane, Math.max(0.5, path.hw[seg] - halfW - 0.3)) : lane;
    const hasPillion = kind === 'bike' && rnd() < PILLION_SHARE;
    vehicles.push({
      kind, path, s0, s1, s: dist, dir, speed, lane, hw: halfW,
      colR: VEHICLE_COL_R[kind] || 0.85,
      off: dir * effLane, turn: 0, turnDur, seg, scale,
      mesh: null, idx: 0, meshIdx: 0,
      hasPillion, pillionIdx: -1,
      x: 0, y: 0, z: 0,
    });
  };

  if (paths.length) {
    const pickRoute = makeWeightedPicker(paths, (path: any) => {
      const mid = path.pts[path.pts.length >> 1];
      return path.len * (1 + 2.5 * Math.exp(-Math.hypot(mid[0], mid[1]) / 1800));
    }, rnd);
    for (let i = 0; i < restCount; i++) {
      const path = pickRoute();
      const isWide = path.c === 0;
      const roll = rnd();
      if (roll < 0.14) spawn('car', path, 0, path.len, 7 + rnd() * 4, 2.6 + rnd() * (isWide ? 2.2 : 1.0), 2.2);
      else if (roll < 0.24) spawn('delivery', path, 0, path.len, 6.2 + rnd() * 4.5, 1.5 + rnd() * (isWide ? 2.1 : 0.9), 1.2);
      else spawn('bike', path, 0, path.len, 5.5 + rnd() * 5, 1.6 + rnd() * (isWide ? 2.4 : 1.0), 1.2);
    }

    const trunkPaths = paths.filter((path: any) => path.c === 0 && path.len > TRUNK_MIN_LEN_M);
    if (trunkPaths.length) {
      const pickTrunk = makeWeightedPicker(trunkPaths, (path: any) => path.len, rnd);
      for (let i = 0; i < busCount; i++) {
        const path = pickTrunk();
        spawn('bus', path, 0, path.len, 6 + rnd() * 2.5, 3.3 + rnd() * 0.8, 3.2);
      }
    }

    const hubs = CYCLO_HUB_IDS.map((id) => places.get(id)).filter(Boolean);
    const cycloSpans: { path: any; s0: number; s1: number }[] = [];
    for (const path of paths) {
      let s0 = Infinity, s1 = -Infinity;
      path.pts.forEach((pt: number[], j: number) => {
        if (hubs.some((hub: number[]) => Math.hypot(pt[0] - hub[0], pt[1] - hub[1]) < CYCLO_HUB_RADIUS_M)) {
          s0 = Math.min(s0, path.acc[j]);
          s1 = Math.max(s1, path.acc[j]);
        }
      });
      if (s1 - s0 > CYCLO_MIN_SPAN_M) cycloSpans.push({ path, s0, s1 });
    }
    if (cycloSpans.length) {
      const pickSpan = makeWeightedPicker(cycloSpans, (span) => span.s1 - span.s0, rnd);
      for (let i = 0; i < cycloCount; i++) {
        const span = pickSpan();
        spawn('cyclo', span.path, span.s0, span.s1, 2.2 + rnd() * 1.4, 1.5 + rnd() * 1.4, 2.0);
      }
      for (let i = 0; i < shuttleCount; i++) {
        const span = pickSpan();
        spawn('shuttle', span.path, span.s0, span.s1, 4.2 + rnd() * 1.6, 2.1 + rnd() * 1.2, 2.1);
      }
    }
  }

  if (ttFrame) {
    const ttLane = ttFrame.lane(0, 0.04);
    for (let i = 0; i < ttCount; i++) {
      spawn('bike', ttLane, 0, ttLane.len, 4 + rnd() * 4, 0.9 + rnd() * Math.max(0.3, ttFrame.trussX - 1.3), 1.2);
    }
  }

  const { meshes: geos, pillionGeo } = buildVehicleGeometries();
  const mat = cityMaterial();
  const counts = [0, 0, 0, 0, 0, 0];
  let pillionCount = 0;
  for (const vehicle of vehicles) {
    vehicle.meshIdx = MESH_INDEX[vehicle.kind];
    vehicle.idx = counts[vehicle.meshIdx]++;
    if (vehicle.hasPillion) vehicle.pillionIdx = pillionCount++;
  }
  const meshes = geos.map((geo, meshIdx) => {
    const count = counts[meshIdx];
    const mesh = new THREE.InstancedMesh(geo.geometry(), mat, Math.max(1, count));
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.castShadow = !quality.low;
    mesh.frustumCulled = false;
    mesh.layers.set(1);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  });

  const pillionMesh = new THREE.InstancedMesh(pillionGeo.geometry(), mat, Math.max(1, pillionCount));
  pillionMesh.count = pillionCount;
  pillionMesh.visible = pillionCount > 0;
  pillionMesh.castShadow = !quality.low;
  pillionMesh.frustumCulled = false;
  pillionMesh.layers.set(1);
  pillionMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(pillionMesh);

  const colorTmp = new THREE.Color();
  for (const vehicle of vehicles) {
    vehicle.mesh = meshes[vehicle.meshIdx];
    const palette = VEHICLE_COLORS[vehicle.kind];
    vehicle.mesh.setColorAt(vehicle.idx, enc(palette[vehicle.idx % palette.length], colorTmp));
    if (vehicle.pillionIdx >= 0) {
      pillionMesh.setColorAt(
        vehicle.pillionIdx,
        enc(RIDER_JACKET_COLORS[vehicle.pillionIdx % RIDER_JACKET_COLORS.length], colorTmp),
      );
    }
  }
  for (const mesh of meshes) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  if (pillionMesh.instanceColor) pillionMesh.instanceColor.needsUpdate = true;

  const HASH_BITS = 6;
  const HASH_MASK = (1 << HASH_BITS) - 1;
  const GRID_CELL_M = 24;
  const gridHead = new Int32Array(1 << (HASH_BITS * 2)).fill(-1);
  const gridNext = new Int32Array(vehicles.length).fill(-1);
  const gridCell = (ix: number, iz: number) => (ix & HASH_MASK) | ((iz & HASH_MASK) << HASH_BITS);
  let gridDirty = true;

  function rebuildGrid() {
    gridHead.fill(-1);
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const cell = gridCell(Math.floor(v.x / GRID_CELL_M), Math.floor(v.z / GRID_CELL_M));
      gridNext[i] = gridHead[cell];
      gridHead[cell] = i;
    }
    gridDirty = false;
  }

  let frameTick = 0;

  // Pre-allocated pool for collision queries
  const blockerPool: { x: number; z: number; radius: number; minY?: number; maxY?: number }[] = Array.from(
    { length: 48 },
    () => ({ x: 0, z: 0, radius: 0, minY: 0, maxY: 0 }),
  );

  const pushBlocker = (out: any[], used: number, bx: number, bz: number, br: number, minY: number, maxY: number) => {
    let slot = blockerPool[used];
    if (!slot) {
      slot = { x: 0, z: 0, radius: 0, minY: 0, maxY: 0 };
      blockerPool.push(slot);
    }
    slot.x = bx;
    slot.z = bz;
    slot.radius = br;
    slot.minY = minY;
    slot.maxY = maxY;
    out.push(slot);
    return used + 1;
  };

  function getNearby(x: number, z: number, radius: number, out: { x: number; z: number; radius: number; minY?: number; maxY?: number }[] = []) {
    out.length = 0;
    if (!vehicles.length) return out;
    if (gridDirty) rebuildGrid();
    const maxCheckR = radius + 6.0;
    const minCX = Math.floor((x - maxCheckR) / GRID_CELL_M);
    const maxCX = Math.floor((x + maxCheckR) / GRID_CELL_M);
    const minCZ = Math.floor((z - maxCheckR) / GRID_CELL_M);
    const maxCZ = Math.floor((z + maxCheckR) / GRID_CELL_M);
    let used = 0;
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        let i = gridHead[gridCell(cx, cz)];
        while (i >= 0) {
          const v = vehicles[i];
          i = gridNext[i];
          const dx = v.x - x;
          const dz = v.z - z;
          if (Math.abs(dx) > maxCheckR || Math.abs(dz) > maxCheckR) continue;
          const limit = radius + v.colR + 2.5;
          if (dx * dx + dz * dz > limit * limit) continue;
          const fx = v.fx ?? 1;
          const fz = v.fz ?? 0;
          const minY = v.y;
          const maxY = v.y + (v.kind === 'bus' ? 3.25 : v.kind === 'shuttle' ? 2.15 : 1.72);
          if (v.kind === 'car' || v.kind === 'shuttle') {
            const halfR = v.kind === 'shuttle' ? 0.82 : 0.94;
            used = pushBlocker(out, used, v.x - fx * 1.0, v.z - fz * 1.0, halfR, minY, maxY);
            used = pushBlocker(out, used, v.x + fx * 1.0, v.z + fz * 1.0, halfR, minY, maxY);
          } else if (v.kind === 'bus') {
            for (const off of [-3.9, -1.35, 1.35, 3.9]) {
              used = pushBlocker(out, used, v.x + fx * off, v.z + fz * off, 1.24, minY, maxY);
            }
          } else {
            used = pushBlocker(out, used, v.x, v.z, v.kind === 'cyclo' ? 0.78 : 0.62, minY, maxY);
          }
        }
      }
    }
    return out;
  }

  const meshDirty = [false, false, false, false, false, false];
  const pillionArr = pillionMesh.instanceMatrix.array as Float32Array;
  const meshArrs = meshes.map((m) => m.instanceMatrix.array as Float32Array);

  function update(dt: number, camPos?: THREE.Vector3) {
    const baseDt = Math.min(dt, MAX_STEP_DT_S);
    frameTick = (frameTick + 1) & 3;
    const hasCam = !!camPos && baseDt > 0;
    const cx = camPos ? camPos.x : 0;
    const cz = camPos ? camPos.z : 0;
    meshDirty[0] = meshDirty[1] = meshDirty[2] = meshDirty[3] = meshDirty[4] = meshDirty[5] = false;
    let pillionDirty = false;

    for (let i = 0; i < vehicles.length; i++) {
      const vehicle = vehicles[i];
      let stepDt = baseDt;
      if (hasCam) {
        const dx = vehicle.x - cx;
        const dz = vehicle.z - cz;
        if (dx * dx + dz * dz > FAR_LOD_SQ) {
          if ((i & 3) !== frameTick) continue;
          stepDt = baseDt * 4;
        }
      }

      if (vehicle.turn > 0) {
        vehicle.turn = Math.max(0, vehicle.turn - stepDt);
      } else {
        vehicle.s += vehicle.dir * vehicle.speed * stepDt;
        if (vehicle.s > vehicle.s1) { vehicle.s = vehicle.s1; vehicle.dir = -1; vehicle.turn = vehicle.turnDur; }
        else if (vehicle.s < vehicle.s0) { vehicle.s = vehicle.s0; vehicle.dir = 1; vehicle.turn = vehicle.turnDur; }
      }
      vehicle.seg = seek(vehicle.path, vehicle.s, vehicle.seg);
      const targetLane = vehicle.path.hw ? Math.min(vehicle.lane, Math.max(0.5, vehicle.path.hw[vehicle.seg] - vehicle.hw - 0.3)) : vehicle.lane;
      const driftDelta = vehicle.dir * targetLane - vehicle.off;
      const maxDrift = LANE_DRIFT_SPEED * stepDt;
      vehicle.off += driftDelta > maxDrift ? maxDrift : driftDelta < -maxDrift ? -maxDrift : driftDelta;
      place(vehicle.path, vehicle.s, vehicle.seg, vehicle.off, tmp);
      vehicle.x = tmp.x;
      vehicle.y = tmp.y;
      vehicle.z = tmp.z;
      const yaw = Math.atan2(-tmp.dz * vehicle.dir, tmp.dx * vehicle.dir) + (vehicle.turn > 0 ? (Math.PI * vehicle.turn) / vehicle.turnDur : 0);
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      vehicle.fx = cosY;
      vehicle.fz = -sinY;
      const sx = vehicle.scale ? vehicle.scale[0] : 1;
      const sy = vehicle.scale ? vehicle.scale[1] : 1;
      const sz = vehicle.scale ? vehicle.scale[2] : 1;
      const arr = meshArrs[vehicle.meshIdx];
      const base = vehicle.idx * 16;
      arr[base] = cosY * sx; arr[base + 1] = 0; arr[base + 2] = -sinY * sx; arr[base + 3] = 0;
      arr[base + 4] = 0; arr[base + 5] = sy; arr[base + 6] = 0; arr[base + 7] = 0;
      arr[base + 8] = sinY * sz; arr[base + 9] = 0; arr[base + 10] = cosY * sz; arr[base + 11] = 0;
      arr[base + 12] = tmp.x; arr[base + 13] = tmp.y; arr[base + 14] = tmp.z; arr[base + 15] = 1;
      meshDirty[vehicle.meshIdx] = true;
      if (vehicle.pillionIdx >= 0) {
        const pBase = vehicle.pillionIdx * 16;
        pillionArr[pBase] = arr[base]; pillionArr[pBase + 1] = 0; pillionArr[pBase + 2] = arr[base + 2]; pillionArr[pBase + 3] = 0;
        pillionArr[pBase + 4] = 0; pillionArr[pBase + 5] = sy; pillionArr[pBase + 6] = 0; pillionArr[pBase + 7] = 0;
        pillionArr[pBase + 8] = arr[base + 8]; pillionArr[pBase + 9] = 0; pillionArr[pBase + 10] = arr[base + 10]; pillionArr[pBase + 11] = 0;
        pillionArr[pBase + 12] = tmp.x; pillionArr[pBase + 13] = tmp.y; pillionArr[pBase + 14] = tmp.z; pillionArr[pBase + 15] = 1;
        pillionDirty = true;
      }
    }
    gridDirty = true;
    for (let m = 0; m < meshes.length; m++) if (meshDirty[m] && meshes[m].visible) meshes[m].instanceMatrix.needsUpdate = true;
    if (pillionDirty && pillionMesh.visible) pillionMesh.instanceMatrix.needsUpdate = true;
  }

  update(0);
  return { update, getNearby };
}
