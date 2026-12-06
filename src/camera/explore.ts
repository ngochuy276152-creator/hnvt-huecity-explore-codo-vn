import * as THREE from 'three';
import { LAND_Y, ROAD_W } from '../config.ts';
import { bridgeProfiles, resample } from '../geo/bridges.ts';
import { unflat } from '../geo/buf.ts';
import { rise } from '../geo/terrain.ts';
import { animateTraveler, createHueTraveler, resetTravelerPose, setTravelerVehiclePose } from './avatar.ts';
import { animateVehicle, createHueScooter, createTourCar, type HueVehicleKind } from './vehicles.ts';
import { createWorldCollision, type DynamicBlocker, type Footprint } from './collision.ts';
import { createExploreHud } from './explore-hud.ts';
import { STR } from '../ui/content.ts';

const WALK_SPEED_MPS = 4.2;
const RUN_SPEED_MPS = 8.5;
const DISCOVERY_RADIUS_M = 55;
const PLAYER_PITCH_MIN = -0.62;
const PLAYER_PITCH_MAX = 0.3;
const TRUONG_TIEN_DECK_LENGTH_M = 402.6;

type BridgeDeckSeg = {
  ax: number; az: number; bx: number; bz: number;
  halfW: number; yA: number; yB: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
};

export function createExploreMode({
  camera, controls, canvas, places, bounds, scene, bridge, nguyenhoang = null, bridges = null,
  map, roads, buildings, infill, trees, walls, innerWalls, land, traffic, street = null,
  collision: externalCollision = null, getNightGlow, getRain = null, onChange,
}: any) {
  const keys = new Set<string>();
  const found = new Set<string>();
  const aim = new THREE.Vector3();
  const desiredCamera = new THREE.Vector3();
  const _vec = new THREE.Vector3();
  const nearbyTraffic: DynamicBlocker[] = [];
  const nearbyStreet: DynamicBlocker[] = [];
  const parkedSlots: DynamicBlocker[] = [
    { x: 0, z: 0, radius: 0.94, minY: 0, maxY: 2 },
    { x: 0, z: 0, radius: 0.94, minY: 0, maxY: 2 },
    { x: 0, z: 0, radius: 0.94, minY: 0, maxY: 2 },
    { x: 0, z: 0, radius: 0.52, minY: 0, maxY: 1.5 },
  ];
  const combinedBlockers: DynamicBlocker[] = [];
  const traveler = createHueTraveler();
  const car = createTourCar();
  const scooter = createHueScooter();
  traveler.root.visible = false;
  scene.add(traveler.root, car.root, scooter.root);

  let active = false;
  let driving = false;
  let selectedVehicle: HueVehicleKind = 'car';
  let yaw = 0;
  let vehicleYaw = 0;
  let camYawOffset = 0;
  let pitch = -0.12;
  let pointerDown = false;
  let lastX = 0;
  let lastY = 0;
  let lastHud = 0;
  let gait = 0;
  let vehicleSpeed = 0;
  let vehicleHint: string | null = null;
  let verticalVelocity = 0;
  let floorY = 0;
  let jumpRequested = false;
  let joyX = 0;
  let joyY = 0;
  let sprintLocked = false;
  let binocularsActive = false;
  let exploreBaseFov = 46;
  let savedCameraFov = 46;
  let savedCameraNear = 1;
  let targetCameraFov = exploreBaseFov;
  let currentCamDist = 7.2;
  let currentCamHeight = 3.0;
  let collisionCooldown = 0;
  let smoothedPitch = 0;

  const hud = document.getElementById('explore-hud')!;
  const stateEl = document.getElementById('explore-state')!;
  const nearbyEl = document.getElementById('explore-nearby')!;
  const countEl = document.getElementById('explore-count')!;
  const speedEl = document.getElementById('explore-speed')!;
  const minimap = document.getElementById('explore-minimap') as HTMLCanvasElement;
  const driveButton = document.getElementById('btn-drive')!;
  const enterVehicleLabel = driveButton.textContent?.trim() || 'Lên xe · F';
  const exitVehicleLabel = document.getElementById('explore-exit-drive-label')?.textContent?.trim() || 'Xuống xe · F';
  const carButton = document.getElementById('btn-car')!;
  const scooterButton = document.getElementById('btn-scooter')!;
  const exitButton = document.getElementById('btn-explore-exit')!;
  const toggleButton = document.getElementById('btn-explore')!;
  const sprintMobBtn = document.getElementById('btn-mob-sprint')!;

  const bridgeStart = bridge?.a?.map((value: number) => value / 10);
  const bridgeEnd = bridge?.b?.map((value: number) => value / 10);
  const bridgeCenter = bridge?.box?.c?.map((value: number) => value / 10);
  const rawBridgeLen = bridgeStart && bridgeEnd ? Math.hypot(bridgeEnd[0] - bridgeStart[0], bridgeEnd[1] - bridgeStart[1]) : 0;
  const bridgeLength = bridgeStart && bridgeEnd ? TRUONG_TIEN_DECK_LENGTH_M : 0;
  const bridgeDir = rawBridgeLen > 0 ? [(bridgeEnd[0] - bridgeStart[0]) / rawBridgeLen, (bridgeEnd[1] - bridgeStart[1]) / rawBridgeLen] : null;
  const bridgeHalfWidth = bridge?.box?.d ? bridge.box.d / 20 : 0;
  const ttReach = bridgeLength / 2 + 34 + bridgeHalfWidth + 2;
  const ttMinX = bridgeCenter ? bridgeCenter[0] - ttReach : 1;
  const ttMaxX = bridgeCenter ? bridgeCenter[0] + ttReach : -1;
  const ttMinZ = bridgeCenter ? bridgeCenter[1] - ttReach : 1;
  const ttMaxZ = bridgeCenter ? bridgeCenter[1] + ttReach : -1;

  const nhCenter = nguyenhoang?.c ? [nguyenhoang.c[0] / 10, nguyenhoang.c[1] / 10] : null;
  const nhAng = typeof nguyenhoang?.a === 'number' ? nguyenhoang.a / 1000 : 0;
  const nhDir = nhCenter ? [Math.cos(nhAng), Math.sin(nhAng)] : null;
  const nhAcross = nhDir ? [-nhDir[1], nhDir[0]] : null;
  const nhHalfLen = 175;
  const nhRampLen = 46;
  const nhEnds: [number, number] = [nhHalfLen + nhRampLen, nhHalfLen + nhRampLen];
  if (nhCenter && nhDir && nhAcross && roads?.length) {
    const heads: { s: number; t: number }[] = [];
    for (const road of roads) {
      const [cls, isBridge, flat] = road;
      if (isBridge || cls > 3 || !flat || flat.length < 4) continue;
      for (const k of [0, flat.length - 2]) {
        const dx = flat[k] / 10 - nhCenter[0], dz = flat[k + 1] / 10 - nhCenter[1];
        heads.push({ s: dx * nhDir[0] + dz * nhDir[1], t: dx * nhAcross[0] + dz * nhAcross[1] });
      }
    }
    for (let idx = 0; idx < 2; idx++) {
      const sign = idx === 0 ? -1 : 1;
      let best = nhHalfLen + nhRampLen;
      for (const h of heads) if (Math.abs(h.t) < 21.5 && h.s * sign > nhHalfLen && h.s * sign < best) best = h.s * sign;
      nhEnds[idx] = best;
    }
  }
  const nhReach = Math.max(nhEnds[0], nhEnds[1]) + 24;
  const nhMinX = nhCenter ? nhCenter[0] - nhReach : 1;
  const nhMaxX = nhCenter ? nhCenter[0] + nhReach : -1;
  const nhMinZ = nhCenter ? nhCenter[1] - nhReach : 1;
  const nhMaxZ = nhCenter ? nhCenter[1] + nhReach : -1;

  const bridgeDeckSegs: BridgeDeckSeg[] = [];
  const BRIDGE_DECK_CELL_M = 32;
  const bdCellKey = (ix: number, iz: number) => (ix + 8192) * 16384 + iz + 8192;
  const bridgeDeckGrid = new Map<number, BridgeDeckSeg[]>();
  let bdMinX = Infinity, bdMaxX = -Infinity, bdMinZ = Infinity, bdMaxZ = -Infinity;
  if (roads?.length) {
    const profiles = bridgeProfiles({ roads, bridges, land });
    for (const road of roads) {
      if (!Array.isArray(road) || !road[1] || !Array.isArray(road[2]) || road[2].length < 4) continue;
      const profile = profiles.get(road[2]);
      if (!profile) continue;
      const sampled = resample(unflat(road[2]), 4);
      const rc = Math.max(0, Math.min(ROAD_W.length - 1, road[0] | 0));
      const halfW = (road[3] ? road[3] / 10 : ROAD_W[rc]) * 0.5 + 2.2;
      for (let i = 0; i + 1 < sampled.pts.length; i++) {
        const a = sampled.pts[i];
        const b = sampled.pts[i + 1];
        const seg: BridgeDeckSeg = {
          ax: a[0], az: a[1], bx: b[0], bz: b[1],
          halfW,
          yA: profile.y(sampled.s[i]),
          yB: profile.y(sampled.s[i + 1]),
          minX: Math.min(a[0], b[0]) - halfW,
          maxX: Math.max(a[0], b[0]) + halfW,
          minZ: Math.min(a[1], b[1]) - halfW,
          maxZ: Math.max(a[1], b[1]) + halfW,
        };
        bridgeDeckSegs.push(seg);
        if (seg.minX < bdMinX) bdMinX = seg.minX;
        if (seg.maxX > bdMaxX) bdMaxX = seg.maxX;
        if (seg.minZ < bdMinZ) bdMinZ = seg.minZ;
        if (seg.maxZ > bdMaxZ) bdMaxZ = seg.maxZ;
        const minCX = Math.floor(seg.minX / BRIDGE_DECK_CELL_M);
        const maxCX = Math.floor(seg.maxX / BRIDGE_DECK_CELL_M);
        const minCZ = Math.floor(seg.minZ / BRIDGE_DECK_CELL_M);
        const maxCZ = Math.floor(seg.maxZ / BRIDGE_DECK_CELL_M);
        for (let ix = minCX; ix <= maxCX; ix++) {
          for (let iz = minCZ; iz <= maxCZ; iz++) {
            const key = bdCellKey(ix, iz);
            let bucket = bridgeDeckGrid.get(key);
            if (!bucket) bridgeDeckGrid.set(key, bucket = []);
            bucket.push(seg);
          }
        }
      }
    }
  }

  // Spatial index for paved carriageways + casings so explore-mode tyres sit flush on asphalt
  // rather than sinking into bare terrain height (city-roads lifts asphalt +0.06m, plus +0.12m on hills).
  const ROAD_DECK_CELL_M = 24;
  type RoadDeckSeg = [number, number, number, number, number];
  const roadDeckGrid = new Map<number, RoadDeckSeg[]>();
  if (roads?.length) {
    for (const road of roads) {
      if (!Array.isArray(road) || road[1] || !Array.isArray(road[2]) || road[2].length < 4) continue;
      const rc = Math.max(0, Math.min(ROAD_W.length - 1, road[0] | 0));
      if (rc > 4) continue;
      const flat = road[2];
      const halfW = (road[3] ? road[3] / 10 : ROAD_W[rc]) * 0.5 + (rc <= 2 ? 1.8 : 1.2);
      for (let i = 0; i + 2 < flat.length; i += 2) {
        const ax = flat[i] / 10, az = flat[i + 1] / 10;
        const bx = flat[i + 2] / 10, bz = flat[i + 3] / 10;
        const seg: RoadDeckSeg = [ax, az, bx, bz, halfW];
        const minCX = Math.floor((Math.min(ax, bx) - halfW) / ROAD_DECK_CELL_M);
        const maxCX = Math.floor((Math.max(ax, bx) + halfW) / ROAD_DECK_CELL_M);
        const minCZ = Math.floor((Math.min(az, bz) - halfW) / ROAD_DECK_CELL_M);
        const maxCZ = Math.floor((Math.max(az, bz) + halfW) / ROAD_DECK_CELL_M);
        for (let ix = minCX; ix <= maxCX; ix++) {
          for (let iz = minCZ; iz <= maxCZ; iz++) {
            const key = bdCellKey(ix, iz);
            let bucket = roadDeckGrid.get(key);
            if (!bucket) roadDeckGrid.set(key, bucket = []);
            bucket.push(seg);
          }
        }
      }
    }
  }

  function isOnRoadDeck(x: number, z: number): boolean {
    if (!roadDeckGrid.size) return false;
    const cell = roadDeckGrid.get(bdCellKey(Math.floor(x / ROAD_DECK_CELL_M), Math.floor(z / ROAD_DECK_CELL_M)));
    if (!cell) return false;
    for (let i = 0; i < cell.length; i++) {
      const [ax, az, bx, bz, hw] = cell[i];
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0;
      const ex = x - (ax + dx * t), ez = z - (az + dz * t);
      if (ex * ex + ez * ez <= hw * hw) return true;
    }
    return false;
  }

  function groundY(x: number, z: number) {
    const elev = rise(x, z);
    let best = LAND_Y + elev;
    if (isOnRoadDeck(x, z)) {
      best = Math.max(best, LAND_Y + elev + 0.062 + (elev > 0 ? 0.12 : 0));
    }
    if (bridgeDir && bridgeCenter && bridgeHalfWidth > 0 && x >= ttMinX && x <= ttMaxX && z >= ttMinZ && z <= ttMaxZ) {
      const dx = x - bridgeCenter[0];
      const dz = z - bridgeCenter[1];
      const along = dx * bridgeDir[0] + dz * bridgeDir[1];
      const across = Math.abs(dx * -bridgeDir[1] + dz * bridgeDir[0]);
      const coreHalfLength = bridgeLength / 2;
      if (across <= bridgeHalfWidth + 1.4 && Math.abs(along) <= coreHalfLength + 34) {
        const ramp = THREE.MathUtils.clamp((Math.abs(along) - coreHalfLength) / 34, 0, 1);
        best = Math.max(best, THREE.MathUtils.lerp(6.4, LAND_Y + 0.08, ramp));
      }
    }
    if (nhCenter && nhDir && x >= nhMinX && x <= nhMaxX && z >= nhMinZ && z <= nhMaxZ) {
      const dx = x - nhCenter[0];
      const dz = z - nhCenter[1];
      const s = dx * nhDir[0] + dz * nhDir[1];
      const along = Math.abs(s);
      const across = Math.abs(dx * -nhDir[1] + dz * nhDir[0]);
      const endDist = s < 0 ? nhEnds[0] : nhEnds[1];
      const rampStart = endDist - nhRampLen;
      if (across <= 21.5 && along <= endDist + 0.5) {
        const curveY = (dist: number) => 6.6 + (8.4 - 6.6) * (1 - (Math.min(dist, nhHalfLen) / nhHalfLen) ** 2);
        if (along <= rampStart) {
          best = Math.max(best, curveY(along));
        } else {
          const y0 = curveY(rampStart);
          const frac = THREE.MathUtils.clamp((along - rampStart) / nhRampLen, 0, 1);
          const endX = nhCenter[0] + nhDir[0] * Math.sign(s || 1) * endDist;
          const endZ = nhCenter[1] + nhDir[1] * Math.sign(s || 1) * endDist;
          const endElev = rise(endX, endZ);
          const endGroundY = LAND_Y + endElev + 0.07 + (endElev > 0 ? 0.12 : 0);
          best = Math.max(best, y0 + ((endGroundY - y0) * (1 - Math.cos(Math.PI * frac))) / 2);
        }
      }
    }
    if (bridgeDeckSegs.length && x >= bdMinX && x <= bdMaxX && z >= bdMinZ && z <= bdMaxZ) {
      const cell = bridgeDeckGrid.get(bdCellKey(Math.floor(x / BRIDGE_DECK_CELL_M), Math.floor(z / BRIDGE_DECK_CELL_M)));
      if (cell) {
        for (let i = 0; i < cell.length; i++) {
          const s = cell[i];
          if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
          const dx = s.bx - s.ax, dz = s.bz - s.az;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / lenSq)) : 0;
          const ex = x - (s.ax + dx * t), ez = z - (s.az + dz * t);
          if (ex * ex + ez * ez <= s.halfW * s.halfW) {
            best = Math.max(best, s.yA + (s.yB - s.yA) * t);
          }
        }
      }
    }
    return best;
  }

  const vehicleFor = (kind: HueVehicleKind) => kind === 'car' ? car : scooter;
  const actorPosition = () => driving ? vehicleFor(selectedVehicle).root.position : traveler.root.position;
  const collision = externalCollision || createWorldCollision({ buildings, infill, trees, walls, innerWalls, land, roads, bridge, nguyenhoang, places, bounds });

  function collectBlockers(x: number, z: number, queryRadius: number, includeVehicles = true) {
    combinedBlockers.length = 0;
    if (!includeVehicles) return combinedBlockers;
    const activeRoot = driving ? vehicleFor(selectedVehicle).root : null;
    const carRoot = car.root;
    if (carRoot.visible && carRoot !== activeRoot) {
      const carYaw = -carRoot.rotation.y;
      const fx = Math.sin(carYaw), fz = -Math.cos(carYaw);
      const carY = carRoot.position.y;
      for (let i = 0; i < 3; i++) {
        const off = (i - 1) * 1.25;
        parkedSlots[i].x = carRoot.position.x + fx * off;
        parkedSlots[i].z = carRoot.position.z + fz * off;
        parkedSlots[i].minY = carY;
        parkedSlots[i].maxY = carY + 1.72;
        combinedBlockers.push(parkedSlots[i]);
      }
    }
    const scooterRoot = scooter.root;
    if (scooterRoot.visible && scooterRoot !== activeRoot) {
      parkedSlots[3].x = scooterRoot.position.x;
      parkedSlots[3].z = scooterRoot.position.z;
      parkedSlots[3].minY = scooterRoot.position.y;
      parkedSlots[3].maxY = scooterRoot.position.y + 1.45;
      combinedBlockers.push(parkedSlots[3]);
    }
    if (traffic?.getNearby) {
      traffic.getNearby(x, z, queryRadius, nearbyTraffic);
      for (let i = 0; i < nearbyTraffic.length; i++) combinedBlockers.push(nearbyTraffic[i]);
    }
    if (street?.getNearby) {
      street.getNearby(x, z, queryRadius, nearbyStreet);
      for (let i = 0; i < nearbyStreet.length; i++) combinedBlockers.push(nearbyStreet[i]);
    }
    return combinedBlockers;
  }

  const walkFootprint: Footprint = { radius: 0.38, floorY: 0, height: 1.62, groundYAt: groundY };
  const carFootprint: Footprint = { radius: 0.58, halfLength: 0.84, halfWidth: 0.58, height: 1.56, floorY: 0, vehicle: true, groundYAt: groundY };
  const scooterFootprint: Footprint = { radius: 0.36, halfLength: 0.42, halfWidth: 0.32, height: 1.52, floorY: 0, vehicle: true, groundYAt: groundY };

  function moveWithCollision(
    x: number, z: number, dx: number, dz: number, heading: number,
    footprint: Footprint, includeVehicles = true, readyBlockers?: DynamicBlocker[],
  ) {
    const blockers = readyBlockers || collectBlockers(x + dx * 0.5, z + dz * 0.5, Math.hypot(dx, dz) + footprint.radius + 4, includeVehicles);
    let targetFootprint = footprint;
    if (typeof footprint.floorY !== 'number') {
      walkFootprint.radius = footprint.radius;
      walkFootprint.floorY = groundY(x, z);
      walkFootprint.height = footprint.height ?? (footprint.vehicle ? (selectedVehicle === 'car' ? 1.56 : 1.52) : 1.62);
      targetFootprint = walkFootprint;
    }
    return collision.move(x, z, dx, dz, heading, targetFootprint, blockers);
  }
  const roadDefaults = [14, 11, 8, 6, 4.5, 3.5];
  const miniRoads = (roads || []).flatMap((road: any) => {
    const raw = road[2] as ArrayLike<number>;
    if (!raw || raw.length < 4) return [];
    const simplified: number[] = [];
    let lastX = 0;
    let lastZ = 0;
    for (let i = 0; i < raw.length; i += 2) {
      const x = raw[i] / 10;
      const z = raw[i + 1] / 10;
      const isEnd = i >= raw.length - 2;
      if (i === 0 || isEnd || Math.hypot(x - lastX, z - lastZ) >= 3) {
        simplified.push(x, z);
        lastX = x;
        lastZ = z;
      }
    }
    const points = new Float32Array(simplified);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]); maxX = Math.max(maxX, points[i]);
      minZ = Math.min(minZ, points[i + 1]); maxZ = Math.max(maxZ, points[i + 1]);
    }
    const roadClass = Math.max(0, Math.min(roadDefaults.length - 1, road[0] | 0));
    return [{ points, minX, minZ, maxX, maxZ, roadClass, width: road[3] ? road[3] / 10 : roadDefaults[roadClass] }];
  });

  const indexPolygons = (polys: any[]) => (polys || []).map((polygon: any) => {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const ring of polygon) {
      for (let i = 0; i + 1 < ring.length; i += 2) {
        const px = ring[i], pz = ring[i + 1];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
    }
    return { polygon, minX, minZ, maxX, maxZ };
  });
  const miniLand = indexPolygons(map?.land);
  const miniWall = indexPolygons(map?.wall);

  let cachedAccentLook = '';
  let cachedAccent = '#e4bd70';
  let lastNearbyText = '';
  let lastCountText = '';
  let lastSpeedText = '';
  let lastStateText = '';
  let lastDriveLabel = '';
  let lastCarSelected: boolean | null = null;
  let lastDriving: boolean | null = null;

  const getAccentInk = () => {
    const lookAttr = document.body.dataset.look || '';
    if (lookAttr !== cachedAccentLook) {
      cachedAccentLook = lookAttr;
      cachedAccent = getComputedStyle(document.body).getPropertyValue('--accent-ink').trim() || '#e4bd70';
    }
    return cachedAccent;
  };

  function summonSelectedVehicle() {
    if (driving) return;
    const vehicle = vehicleFor(selectedVehicle);
    const pos = traveler.root.position;
    const rx = Math.cos(yaw), rz = Math.sin(yaw);
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    const offsets: [number, number][] = [
      [pos.x + rx * 3.4, pos.z + rz * 3.4],
      [pos.x - rx * 3.4, pos.z - rz * 3.4],
      [pos.x + fx * 3.8, pos.z + fz * 3.8],
      [pos.x - fx * 3.8, pos.z - fz * 3.8],
      [pos.x + rx * 2.2, pos.z + rz * 2.2],
    ];
    let sx = pos.x + rx * 3.2;
    let sz = pos.z + rz * 3.2;
    const fp = selectedVehicle === 'car' ? carFootprint : scooterFootprint;
    const blockers = collectBlockers(pos.x, pos.z, 8, false);
    for (const [cx0, cz0] of offsets) {
      const cx = THREE.MathUtils.clamp(cx0, bounds.minX, bounds.maxX);
      const cz = THREE.MathUtils.clamp(cz0, bounds.minZ, bounds.maxZ);
      fp.floorY = groundY(cx, cz);
      if (!collision.isBlocked(cx, cz, yaw, fp, blockers)) {
        sx = cx;
        sz = cz;
        break;
      }
    }
    vehicle.root.position.set(sx, groundY(sx, sz), sz);
    vehicle.root.rotation.set(0, -yaw, 0);
    vehicle.root.visible = true;
    const T = STR[document.documentElement.lang === 'en' ? 'en' : 'vi'];
    hudCtrl.showToast(T.expCarSummoned);
  }

  function handleUseWeapon(weaponId: string) {
    const pos = actorPosition();
    const curYaw = activeCameraYaw();
    const lang = document.documentElement.lang === 'en' ? 'en' : 'vi';
    const T = STR[lang];
    hudCtrl.spawnActionVfx(weaponId, pos.x, pos.y, pos.z, curYaw);

    if (weaponId === 'lantern') {
      hudCtrl.addMoney(50000);
      hudCtrl.showToast(`${T.expWeapons[1].action} · +50.000₫`);
    } else if (weaponId === 'camera') {
      let nearest: any = null;
      let nearestDist = Infinity;
      for (let i = 0; i < places.length; i++) {
        const d = Math.hypot(places[i].x / 10 - pos.x, places[i].z / 10 - pos.z);
        if (d < nearestDist) { nearestDist = d; nearest = places[i]; }
      }
      if (nearest && nearestDist <= 140) {
        if (!found.has(nearest.id)) {
          found.add(nearest.id);
          onChange?.({ type: 'discover', place: nearest, found: found.size, total: places.length });
        }
        hudCtrl.addMoney(100000);
        hudCtrl.showToast(`${nearest.n} (+100.000₫)`);
      } else {
        hudCtrl.showToast(nearest ? `${nearest.n} (${Math.round(nearestDist)} m)` : T.expWeapons[2].action);
      }
    } else if (weaponId === 'firework') {
      if (Math.hypot(pos.x + 1034, pos.z - 131) < 620) {
        hudCtrl.addWanted(1);
      } else {
        hudCtrl.addMoney(25000);
      }
      hudCtrl.showToast(T.expWeapons[4].action);
    } else if (weaponId === 'binoculars') {
      binocularsActive = !binocularsActive;
      targetCameraFov = binocularsActive ? 20 : exploreBaseFov;
      if (binocularsActive) hudCtrl.showToast(T.expBinocularsOn);
    } else if (weaponId === 'horn') {
      hudCtrl.showToast(T.expWeapons[6].action);
      if (driving) {
        animateVehicle(vehicleFor(selectedVehicle), 0, 0, true, 1, getRain?.() ?? 0);
      }
    } else if (weaponId === 'key') {
      summonSelectedVehicle();
    } else {
      // fist or staff quick swing
      gait += 1.8;
      if (!driving) animateTraveler(traveler, gait, 0.85, verticalVelocity);
    }
  }

  const hudCtrl = createExploreHud({
    scene,
    places,
    miniRoads,
    miniLand,
    miniWall,
    bounds,
    onUseWeapon: handleUseWeapon,
    onJoystick: (jx, jy) => { joyX = jx; joyY = jy; },
    onWheelOpenChange: (open) => {
      if (open && document.pointerLockElement === canvas) document.exitPointerLock?.();
    },
  });

  const activeCameraYaw = () => (driving ? vehicleYaw + camYawOffset : yaw);

  function setView() {
    if (!driving) traveler.root.rotation.y = -yaw;
  }

  function syncHud(force = false) {
    const now = performance.now();
    if (!force && now - lastHud < 160) return;
    lastHud = now;
    const position = actorPosition();
    let nearest: any = null;
    let nearestDistSq = Infinity;
    const discoverSq = DISCOVERY_RADIUS_M * DISCOVERY_RADIUS_M;
    for (let i = 0; i < places.length; i++) {
      const place = places[i];
      const dx = place.x / 10 - position.x;
      const dz = place.z / 10 - position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < nearestDistSq) { nearest = place; nearestDistSq = distSq; }
      if (distSq <= discoverSq && !found.has(place.id)) {
        found.add(place.id);
        onChange?.({ type: 'discover', place, found: found.size, total: places.length });
      }
    }
    const nearestDistance = Math.sqrt(nearestDistSq);
    const nextNearbyText = nearest && nearestDistance < 350
      ? `${nearest.n} · ${Math.round(nearestDistance)} m`
      : document.documentElement.lang === 'en' ? 'By the Perfume River' : 'Bên dòng Hương';
    if (nextNearbyText !== lastNearbyText) {
      lastNearbyText = nextNearbyText;
      nearbyEl.textContent = nextNearbyText;
    }
    const nextCountText = `${found.size} / ${places.length}`;
    if (nextCountText !== lastCountText) {
      lastCountText = nextCountText;
      countEl.textContent = nextCountText;
    }
    const nextSpeedText = driving ? `${Math.round(Math.abs(vehicleSpeed) * 3.6)} km/h` : '';
    if (nextSpeedText !== lastSpeedText) {
      lastSpeedText = nextSpeedText;
      speedEl.textContent = nextSpeedText;
    }
    if (vehicleHint && !driving) {
      const parked = vehicleFor(selectedVehicle).root.position;
      if (Math.hypot(parked.x - position.x, parked.z - position.z) <= 9) vehicleHint = null;
    }
    refreshVehicleControls();
    hudCtrl.drawMinimap({
      position,
      viewYaw: activeCameraYaw(),
      found,
      driving,
      carObj: car.root,
      scooterObj: scooter.root,
      accent: getAccentInk(),
    });
  }

  function updateCamera(dt: number) {
    const position = actorPosition();
    const camYaw = activeCameraYaw();
    const targetDist = driving ? 10.5 : 7.2;
    const targetHeight = driving ? 4.0 : 3.0;
    const shoulderHeight = driving ? 1.55 : 1.5;
    const dirX = -Math.sin(camYaw);
    const dirZ = Math.cos(camYaw);
    const clearFrac = collision.cameraArmFraction(
      position.x, position.y + shoulderHeight, position.z,
      position.x + dirX * targetDist, position.y + targetHeight, position.z + dirZ * targetDist,
    );
    const desiredDist = targetDist * clearFrac;
    const desiredHeight = THREE.MathUtils.lerp(shoulderHeight, targetHeight, clearFrac);
    const pullRate = desiredDist < currentCamDist ? 14 : 5.5;
    const response = dt > 0 ? 1 - Math.exp(-dt * pullRate) : 1;
    currentCamDist = THREE.MathUtils.lerp(currentCamDist, desiredDist, response);
    currentCamHeight = THREE.MathUtils.lerp(currentCamHeight, desiredHeight, response);
    desiredCamera.set(
      position.x + dirX * currentCamDist,
      position.y + currentCamHeight,
      position.z + dirZ * currentCamDist,
    );
    camera.position.copy(desiredCamera);
    aim.set(position.x, position.y + (driving ? 1.25 : 1.42), position.z);
    aim.y += Math.sin(pitch) * targetDist;
    camera.lookAt(aim);
  }

  function refreshVehicleControls() {
    const carSelected = selectedVehicle === 'car';
    if (carSelected !== lastCarSelected) {
      lastCarSelected = carSelected;
      carButton.setAttribute('aria-pressed', String(carSelected));
      scooterButton.setAttribute('aria-pressed', String(!carSelected));
      carButton.classList.toggle('selected', carSelected);
      scooterButton.classList.toggle('selected', !carSelected);
    }
    if (driving !== lastDriving) {
      lastDriving = driving;
      driveButton.setAttribute('aria-pressed', String(driving));
      driveButton.classList.toggle('on', driving);
      document.body.classList.toggle('exploring-driving', driving);
    }
    const driveLabel = driving ? exitVehicleLabel : enterVehicleLabel;
    if (driveLabel !== lastDriveLabel) {
      lastDriveLabel = driveLabel;
      driveButton.textContent = driveLabel;
      driveButton.title = driveLabel;
      driveButton.setAttribute('aria-label', driveLabel);
    }
    const walking = keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD') || Math.hypot(joyX, joyY) > 0.14;
    const running = walking && (keys.has('ShiftLeft') || keys.has('ShiftRight') || sprintLocked) && hudCtrl.hasStamina;
    const english = document.documentElement.lang === 'en';
    const nextStateText = vehicleHint || (driving
      ? (carSelected ? (english ? 'DRIVING · CAR' : 'ĐANG LÁI Ô TÔ') : (english ? 'RIDING · SCOOTER' : 'ĐANG LÁI XE MÁY'))
      : running ? (english ? 'RUNNING' : 'ĐANG CHẠY')
        : walking ? (english ? 'WALKING' : 'ĐANG ĐI BỘ')
          : (english ? 'ON FOOT' : 'ĐI BỘ'));
    if (nextStateText !== lastStateText) {
      lastStateText = nextStateText;
      stateEl.textContent = nextStateText;
    }
  }

  function attachTravelerToVehicle(kind: HueVehicleKind) {
    const vehicle = vehicleFor(kind);
    scene.remove(traveler.root);
    vehicle.root.add(traveler.root);
    setTravelerVehiclePose(traveler, kind);
    traveler.root.visible = true;
  }

  function leaveVehicle(offset = 2) {
    const vehicle = vehicleFor(selectedVehicle);
    const position = vehicle.root.position;
    yaw = vehicleYaw + camYawOffset;
    camYawOffset = 0;
    const rx = Math.cos(vehicleYaw), rz = Math.sin(vehicleYaw);
    const fx = Math.sin(vehicleYaw), fz = -Math.cos(vehicleYaw);
    const candidates: [number, number][] = [
      [position.x + rx * offset, position.z + rz * offset],
      [position.x - rx * offset, position.z - rz * offset],
      [position.x - fx * 2.8, position.z - fz * 2.8],
      [position.x + fx * 2.8, position.z + fz * 2.8],
      [position.x + rx * 1.35, position.z + rz * 1.35],
      [position.x - rx * 1.35, position.z - rz * 1.35],
      [position.x, position.z],
    ];
    let x = THREE.MathUtils.clamp(position.x, bounds.minX, bounds.maxX);
    let z = THREE.MathUtils.clamp(position.z, bounds.minZ, bounds.maxZ);
    const blockers = collectBlockers(position.x, position.z, 6, false);
    walkFootprint.radius = 0.38;
    walkFootprint.height = 1.62;
    for (const [cx0, cz0] of candidates) {
      const cx = THREE.MathUtils.clamp(cx0, bounds.minX, bounds.maxX);
      const cz = THREE.MathUtils.clamp(cz0, bounds.minZ, bounds.maxZ);
      walkFootprint.floorY = groundY(cx, cz);
      if (!collision.isBlocked(cx, cz, yaw, walkFootprint, blockers)) {
        x = cx;
        z = cz;
        break;
      }
    }
    scene.add(traveler.root);
    resetTravelerPose(traveler);
    floorY = groundY(x, z);
    traveler.root.position.set(x, floorY, z);
    traveler.root.rotation.y = -yaw;
    traveler.root.visible = true;
    vehicle.root.visible = true;
    driving = false;
    vehicleSpeed = 0;
    verticalVelocity = 0;
  }

  function enterVehicle() {
    const vehicle = vehicleFor(selectedVehicle);
    const position = traveler.root.position;
    const distance = Math.hypot(vehicle.root.position.x - position.x, vehicle.root.position.z - position.z);
    if (vehicle.root.visible && distance > 9) {
      vehicleHint = document.documentElement.lang === 'en' ? 'MOVE CLOSER TO YOUR VEHICLE' : 'HÃY ĐẾN GẦN XE HƠN';
      refreshVehicleControls();
      return false;
    }
    vehicleHint = null;
    if (!vehicle.root.visible) {
      vehicleYaw = yaw;
      vehicle.root.position.set(position.x, groundY(position.x, position.z), position.z);
      vehicle.root.rotation.set(0, -vehicleYaw, 0);
      vehicle.root.visible = true;
    } else {
      vehicleYaw = -vehicle.root.rotation.y;
    }
    camYawOffset = 0;
    traveler.root.visible = false;
    attachTravelerToVehicle(selectedVehicle);
    driving = true;
    vehicleSpeed = 0;
    verticalVelocity = 0;
    smoothedPitch = 0;
    jumpRequested = false;
    return true;
  }

  function toggleVehicle() {
    if (driving) leaveVehicle();
    else if (!enterVehicle()) return;
    refreshVehicleControls();
    onChange?.({ type: driving ? 'drive' : 'walk' });
    syncHud(true);
  }

  function chooseVehicle(kind: HueVehicleKind) {
    if (selectedVehicle === kind) return;
    if (driving) leaveVehicle();
    selectedVehicle = kind;
    vehicleHint = null;
    refreshVehicleControls();
    onChange?.({ type: 'vehicle', vehicle: kind });
    syncHud(true);
  }

  function moveActor(dt: number) {
    const kbForward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    const kbSide = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    const forwardInput = THREE.MathUtils.clamp(kbForward - joyY, -1, 1);
    const sideInput = THREE.MathUtils.clamp(kbSide + joyX, -1, 1);
    if (driving) {
      jumpRequested = false;
      const vehicle = vehicleFor(selectedVehicle);
      const previousSpeed = vehicleSpeed;
      const throttle = forwardInput;
      const scooter = selectedVehicle === 'scooter';
      if (throttle) vehicleSpeed += throttle * (scooter ? 7.5 : 9.2) * dt;
      else vehicleSpeed *= Math.exp(-(scooter ? 1.25 : 1.05) * dt);
      vehicleSpeed = THREE.MathUtils.clamp(vehicleSpeed, scooter ? -4 : -6, scooter ? 13.5 : 22);
      const startX = vehicle.root.position.x;
      const startZ = vehicle.root.position.z;
      const vehicleFootprint = scooter ? scooterFootprint : carFootprint;
      const traction = Math.min(1, Math.abs(vehicleSpeed) / 2.6);
      const turnTraction = sideInput !== 0 ? Math.max(scooter ? 0.55 : 0.42, traction) : traction;
      const steerRate = scooter ? 1.95 : 1.45;
      const reverseSign = vehicleSpeed < -0.25 ? -1 : 1;
      const nextVehicleYaw = vehicleYaw + sideInput * reverseSign * steerRate * turnTraction * dt;
      const distance = vehicleSpeed * dt;
      vehicleFootprint.floorY = Math.max(
        groundY(startX, startZ),
        groundY(startX + Math.sin(vehicleYaw) * distance, startZ - Math.cos(vehicleYaw) * distance),
      );
      const blockers = collectBlockers(
        startX,
        startZ,
        Math.max(5.5, Math.abs(distance) + vehicleFootprint.radius + 4.5),
        true,
      );
      if (sideInput !== 0) {
        const curBlocked = collision.isBlocked(startX, startZ, vehicleYaw, vehicleFootprint, blockers);
        const rotBlocked = collision.isBlocked(startX, startZ, nextVehicleYaw, vehicleFootprint, blockers);
        if (curBlocked || !rotBlocked || throttle <= 0) vehicleYaw = nextVehicleYaw;
      }
      if (throttle !== 0 || sideInput !== 0) {
        camYawOffset *= Math.exp(-3.5 * dt);
      }
      let moved = moveWithCollision(
        startX, startZ, Math.sin(vehicleYaw) * distance, -Math.cos(vehicleYaw) * distance, vehicleYaw,
        vehicleFootprint, true, blockers,
      );
      if (moved.blocked && sideInput !== 0 && Math.abs(distance) > 1e-4) {
        // Gentle steer-slide recovery if grazing a roadside curb or lamp pole
        const altYaw = vehicleYaw + sideInput * reverseSign * 0.14;
        const alt = moveWithCollision(
          moved.x, moved.z, Math.sin(altYaw) * distance * 0.55, -Math.cos(altYaw) * distance * 0.55, altYaw,
          vehicleFootprint, true, blockers,
        );
        if (Math.hypot(alt.x - moved.x, alt.z - moved.z) > 0.015) {
          moved = alt;
          vehicleYaw = altYaw;
        }
      }
      const actualMoved = Math.hypot(moved.x - startX, moved.z - startZ);
      if (moved.blocked) {
        if (Math.abs(previousSpeed) > 10 && collisionCooldown <= 0) {
          hudCtrl.applyDamage(Math.min(25, Math.abs(previousSpeed) * 0.9));
          if (Math.abs(previousSpeed) > 15) hudCtrl.addWanted(1);
          collisionCooldown = 1.4;
        }
        if (Math.abs(distance) > 1e-4 && actualMoved > Math.abs(distance) * 0.12) {
          vehicleSpeed *= Math.exp(-2.4 * dt);
        } else if (actualMoved > 0.02) {
          vehicleSpeed *= 0.65;
        } else {
          vehicleSpeed = 0;
        }
      }
      const nextDistance = actualMoved * Math.sign(distance || 1);
      const fx = Math.sin(vehicleYaw), fz = -Math.cos(vehicleYaw);
      const groundAt = groundY(moved.x, moved.z);
      const yFront = groundY(moved.x + fx * 1.35, moved.z + fz * 1.35);
      const yRear = groundY(moved.x - fx * 1.35, moved.z - fz * 1.35);
      const targetPitch = Math.atan2(yFront - yRear, 2.7);
      smoothedPitch = THREE.MathUtils.lerp(smoothedPitch, targetPitch, 1 - Math.exp(-14 * Math.max(dt, 0.001)));
      vehicle.root.position.set(moved.x, groundAt, moved.z);
      vehicle.root.rotation.set(smoothedPitch, -vehicleYaw, -sideInput * traction * (scooter ? 0.095 : 0.035));
      animateVehicle(vehicle, nextDistance, sideInput, throttle !== 0 && Math.sign(throttle) !== Math.sign(previousSpeed), getNightGlow?.() ?? 0, getRain?.() ?? 0);
      return;
    }

    let x = traveler.root.position.x;
    let z = traveler.root.position.z;
    const inputMag = Math.hypot(forwardInput, sideInput);
    const moving = inputMag > 0.08;
    const running = (keys.has('ShiftLeft') || keys.has('ShiftRight') || sprintLocked) && hudCtrl.hasStamina;
    let actualMoveM = 0;
    if (moving) {
      const clampMag = Math.max(1, inputMag);
      const step = (running ? RUN_SPEED_MPS : WALK_SPEED_MPS) * dt / clampMag;
      const dx = (Math.sin(yaw) * forwardInput + Math.cos(yaw) * sideInput) * step;
      const dz = (-Math.cos(yaw) * forwardInput + Math.sin(yaw) * sideInput) * step;
      walkFootprint.radius = 0.38;
      walkFootprint.floorY = groundY(x, z);
      walkFootprint.height = 1.62;
      const moved = moveWithCollision(x, z, dx, dz, yaw, walkFootprint);
      actualMoveM = Math.hypot(moved.x - x, moved.z - z);
      x = moved.x;
      z = moved.z;
      floorY = groundY(x, z);
    }
    if (jumpRequested && traveler.root.position.y <= floorY + 0.03) verticalVelocity = 5.2;
    jumpRequested = false;
    if (traveler.root.position.y > floorY || verticalVelocity > 0) {
      verticalVelocity -= 14.5 * dt;
      const nextY = traveler.root.position.y + verticalVelocity * dt;
      if (nextY <= floorY) {
        traveler.root.position.set(x, floorY, z);
        verticalVelocity = 0;
      } else {
        traveler.root.position.set(x, nextY, z);
      }
    } else {
      traveler.root.position.set(x, floorY, z);
    }
    const movementSpeed = dt > 0 ? actualMoveM / dt : 0;
    gait += dt * (running ? 12 : 8);
    animateTraveler(traveler, gait, movementSpeed > 0.08 ? THREE.MathUtils.clamp(movementSpeed / RUN_SPEED_MPS, 0, 1) : 0, verticalVelocity);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!active || event.ctrlKey || event.metaKey || event.altKey) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'Tab'].includes(event.code)) event.preventDefault();
    if (event.code === 'Tab' && !event.repeat) { hudCtrl.openWheel(); return; }
    if (event.code === 'KeyM' && !event.repeat) { hudCtrl.toggleFullMap(); return; }
    if (event.code === 'KeyE' && !event.repeat) { hudCtrl.triggerAction(); return; }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(event.code)) keys.add(event.code);
    if (event.code === 'Space' && !event.repeat) jumpRequested = true;
    if (event.code === 'Digit1' && !event.repeat) chooseVehicle('car');
    if (event.code === 'Digit2' && !event.repeat) chooseVehicle('scooter');
    if (event.code === 'KeyF' && !event.repeat) toggleVehicle();
    if (event.code === 'Escape') {
      if (hudCtrl.mapOpen) hudCtrl.closeFullMap();
      else if (hudCtrl.wheelOpen) hudCtrl.closeWheel(false);
      else stop();
    }
  }

  function applyLookDelta(dx: number, dy: number, sensitivityX: number, sensitivityY: number) {
    if (driving) {
      camYawOffset = THREE.MathUtils.clamp(camYawOffset + dx * sensitivityX, -Math.PI * 0.85, Math.PI * 0.85);
    } else {
      yaw += dx * sensitivityX;
      setView();
    }
    pitch = THREE.MathUtils.clamp(pitch - dy * sensitivityY, PLAYER_PITCH_MIN, PLAYER_PITCH_MAX);
  }

  function onKeyUp(event: KeyboardEvent) {
    keys.delete(event.code);
    if (event.code === 'Tab' && active) hudCtrl.closeWheel(true);
  }
  function onMouseMove(event: MouseEvent) {
    if (!active || hudCtrl.wheelOpen || hudCtrl.mapOpen || document.pointerLockElement !== canvas) return;
    applyLookDelta(event.movementX, event.movementY, 0.0022, 0.002);
  }
  function onPointerDown(event: PointerEvent) {
    if (!active || hudCtrl.wheelOpen || hudCtrl.mapOpen || document.pointerLockElement === canvas) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerDown = true;
    lastX = event.clientX;
    lastY = event.clientY;
  }
  function onPointerMove(event: PointerEvent) {
    if (!active || hudCtrl.wheelOpen || hudCtrl.mapOpen || !pointerDown || document.pointerLockElement === canvas) return;
    applyLookDelta(event.clientX - lastX, event.clientY - lastY, 0.004, 0.003);
    lastX = event.clientX;
    lastY = event.clientY;
  }
  function onPointerUp() { pointerDown = false; }

  function start() {
    if (active) return;
    active = true;
    keys.clear();
    controls.enabled = false;
    const spawnX = bridgeCenter?.[0] ?? camera.position.x;
    const spawnZ = bridgeCenter?.[1] ?? camera.position.z;
    const x = THREE.MathUtils.clamp(spawnX, bounds.minX, bounds.maxX);
    const z = THREE.MathUtils.clamp(spawnZ, bounds.minZ, bounds.maxZ);
    if (traveler.root.parent !== scene) scene.add(traveler.root);
    resetTravelerPose(traveler);
    floorY = groundY(x, z);
    traveler.root.position.set(x, floorY, z);
    traveler.root.visible = true;
    driving = false;
    vehicleSpeed = 0;
    verticalVelocity = 0;
    jumpRequested = false;
    vehicleHint = null;
    yaw = bridgeDir ? Math.atan2(bridgeDir[0], -bridgeDir[1]) : 0;
    vehicleYaw = yaw;
    camYawOffset = 0;
    _vec.set(Math.sin(yaw), 0, -Math.cos(yaw));
    car.root.position.set(x + _vec.x * 6, groundY(x + _vec.x * 6, z + _vec.z * 6), z + _vec.z * 6);
    car.root.rotation.set(0, -yaw, 0);
    car.root.visible = true;
    scooter.root.position.set(x - _vec.x * 6, groundY(x - _vec.x * 6, z - _vec.z * 6), z - _vec.z * 6);
    scooter.root.rotation.set(0, -yaw, 0);
    scooter.root.visible = true;
    pitch = -0.12;
    setView();
    savedCameraFov = camera.fov;
    savedCameraNear = camera.near;
    binocularsActive = false;
    exploreBaseFov = camera.aspect < 1 ? Math.min(58, 46 + (1 - camera.aspect) * 16) : 46;
    targetCameraFov = exploreBaseFov;
    camera.fov = exploreBaseFov;
    camera.near = 0.5;
    camera.updateProjectionMatrix();
    currentCamDist = 7.2;
    currentCamHeight = 3.0;
    updateCamera(0);
    hudCtrl.reset();
    document.body.classList.remove('exploring-driving');
    hud.hidden = false;
    minimap.hidden = false;
    document.body.classList.add('exploring');
    toggleButton.classList.add('on');
    toggleButton.setAttribute('aria-pressed', 'true');
    refreshVehicleControls();
    syncHud(true);
    if (canvas.requestPointerLock && matchMedia('(pointer: fine)').matches) {
      Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    }
    onChange?.({ type: 'start' });
  }

  function stop() {
    if (!active) return;
    if (driving) toggleVehicle();
    active = false;
    pointerDown = false;
    sprintLocked = false;
    sprintMobBtn.setAttribute('aria-pressed', 'false');
    sprintMobBtn.classList.remove('on');
    binocularsActive = false;
    targetCameraFov = savedCameraFov;
    if (camera.fov !== savedCameraFov || camera.near !== savedCameraNear) {
      camera.fov = savedCameraFov;
      camera.near = savedCameraNear;
      camera.updateProjectionMatrix();
    }
    hudCtrl.reset();
    keys.clear();
    controls.enabled = true;
    const stopYaw = activeCameraYaw();
    _vec.set(Math.sin(stopYaw), 0, -Math.cos(stopYaw));
    controls.target.set(camera.position.x + _vec.x * 90, camera.position.y, camera.position.z + _vec.z * 90);
    controls.update();
    scene.remove(traveler.root);
    traveler.root.visible = false;
    car.root.visible = false;
    scooter.root.visible = false;
    hud.hidden = true;
    minimap.hidden = true;
    document.body.classList.remove('exploring', 'exploring-driving');
    toggleButton.classList.remove('on');
    toggleButton.setAttribute('aria-pressed', 'false');
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    onChange?.({ type: 'stop' });
  }

  function toggle() { active ? stop() : start(); }
  function update(dt: number) {
    if (!active) return;
    const safeDt = Math.min(dt, 0.05);
    collisionCooldown = Math.max(0, collisionCooldown - safeDt);
    moveActor(safeDt);
    const position = actorPosition();
    controls.target.set(position.x, position.y + 1.2, position.z);
    updateCamera(safeDt);
    if (Math.abs(camera.fov - targetCameraFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetCameraFov, 1 - Math.exp(-8 * safeDt));
      camera.updateProjectionMatrix();
    }
    const isMoving = keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD') || Math.hypot(joyX, joyY) > 0.25;
    const isSprinting = !driving && isMoving && (keys.has('ShiftLeft') || keys.has('ShiftRight') || sprintLocked);
    hudCtrl.step(safeDt, isSprinting);
    syncHud();
  }

  toggleButton.addEventListener('click', toggle);
  driveButton.addEventListener('click', toggleVehicle);
  carButton.addEventListener('click', () => chooseVehicle('car'));
  scooterButton.addEventListener('click', () => chooseVehicle('scooter'));
  exitButton.addEventListener('click', stop);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { keys.clear(); joyX = 0; joyY = 0; });
  document.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointerlockchange', () => { pointerDown = false; });
  canvas.addEventListener('click', () => {
    if (!active || hudCtrl.wheelOpen || hudCtrl.mapOpen) return;
    if (document.pointerLockElement === canvas) {
      hudCtrl.triggerAction();
    } else if (matchMedia('(pointer: fine)').matches) {
      Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
    }
  });

  // Bind holdable virtual buttons (steering arrows + pedals)
  const bindHoldKey = (id: string, code: string) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      if (!active) return;
      e.preventDefault();
      e.stopPropagation();
      keys.add(code);
      btn.setPointerCapture(e.pointerId);
    });
    const rel = () => keys.delete(code);
    btn.addEventListener('pointerup', rel);
    btn.addEventListener('pointercancel', rel);
    btn.addEventListener('lostpointercapture', rel);
  };
  bindHoldKey('btn-steer-left', 'KeyA');
  bindHoldKey('btn-steer-right', 'KeyD');
  bindHoldKey('btn-mob-gas', 'KeyW');
  bindHoldKey('btn-mob-brake', 'KeyS');

  document.getElementById('btn-mob-use')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) hudCtrl.triggerAction();
  });
  document.getElementById('btn-mob-jump')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (active) jumpRequested = true;
  });
  sprintMobBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    sprintLocked = !sprintLocked;
    sprintMobBtn.setAttribute('aria-pressed', String(sprintLocked));
    sprintMobBtn.classList.toggle('on', sprintLocked);
  });
  document.getElementById('btn-mob-enter')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) toggleVehicle();
  });
  document.getElementById('btn-mob-exit-veh')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active && driving) toggleVehicle();
  });
  document.getElementById('btn-mob-horn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) handleUseWeapon('horn');
  });

  return {
    get active() { return active; },
    get position() { return actorPosition(); },
    groundY,
    moveAt: (x: number, z: number, dx: number, dz: number, heading: number, radius = 0.42) =>
      moveWithCollision(x, z, dx, dz, heading, { radius }, true),
    start,
    toggle,
    stop,
    update,
    syncText: () => hudCtrl.syncWeaponDom(),
    addTile: (data: any) => collision.addTile(data),
    addObject: (obj: any) => collision.addObject3D(obj),
    addObjects: (objs: any[]) => collision.addObjects(objs),
  };
}
