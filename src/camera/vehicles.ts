import * as THREE from 'three';
import { MergeBin, alloy, carPaint, chrome, createContactShadow, glass, lamp, makeTreadTexture, plastic } from './kit.ts';
import { loftGeometry } from './loft.ts';

export type HueVehicleKind = 'car' | 'scooter';

export interface HueVehicle {
  root: THREE.Group;
  wheelSpins: THREE.Group[];
  steering: THREE.Group[];
  wheelRadius: number;
  brakeLights: THREE.Mesh[];
  headlights: THREE.Mesh[];
  spotLights: THREE.SpotLight[];
  steeringWheel?: THREE.Object3D;
}

function makeWheel(
  parent: THREE.Object3D,
  position: [number, number, number],
  radius: number,
  width: number,
  rubber: THREE.Material,
  rimMat: THREE.Material,
  brakeMat: THREE.Material,
  steers = false,
) {
  const mount = new THREE.Group();
  mount.position.set(...position);
  parent.add(mount);

  const spin = new THREE.Group();
  mount.add(spin);

  const bin = new MergeBin();
  // Treaded cylindrical tyre + rounded sidewall rings
  bin.add(new THREE.CylinderGeometry(radius, radius, width, 24, 1), rubber, undefined, [0, 0, Math.PI / 2]);
  for (const side of [-1, 1]) {
    bin.add(
      new THREE.TorusGeometry(radius * 0.78, width * 0.24, 8, 24),
      rubber,
      [side * width * 0.28, 0, 0],
      [0, Math.PI / 2, 0],
    );
    bin.add(
      new THREE.TorusGeometry(radius * 0.64, radius * 0.04, 8, 24),
      rimMat,
      [side * (width * 0.48), 0, 0],
      [0, Math.PI / 2, 0],
    );
  }
  // Hub & 5 sculpted alloy spokes
  bin.add(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.02, 14), rimMat, undefined, [0, 0, Math.PI / 2]);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const cy = Math.cos(angle) * radius * 0.4;
    const cz = Math.sin(angle) * radius * 0.4;
    bin.add(
      new THREE.BoxGeometry(width * 0.96, radius * 0.46, radius * 0.085),
      rimMat,
      [0, cy, cz],
      [angle, 0, 0],
    );
  }
  // Inner ventilated brake rotor
  bin.add(new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width * 0.16, 18), brakeMat, undefined, [0, 0, Math.PI / 2]);
  bin.flush(spin, 'wheel');

  return { mount: steers ? mount : null, spin };
}

/**
 * Tạo mô hình xe Porsche 911 phong cách Chibi Low-Poly có viền nét (Toon/Cel-shaded style)
 * @param {number} bodyColorHex - Màu sơn thân xe (mặc định: Vàng kem pastel khớp màu tòa nhà)
 * @returns {THREE.Group} Nhóm đối tượng 3D hoàn chỉnh của xe (gồm cả mảng car.userData.wheels để xoay bánh)
 */
export function createChibiPorsche(bodyColorHex = 0xf4d37e): THREE.Group {
  const car = new THREE.Group();
  car.name = 'porsche-911-chibi';
  car.userData.wheels = []; // Lưu danh sách 4 bánh xe để làm hiệu ứng lăn bánh khi chạy

  // Bảng màu Pastel & Vật liệu
  const paintMat = new THREE.MeshToonMaterial({ color: bodyColorHex });
  const glassMat = new THREE.MeshToonMaterial({ color: 0x89c4d7, transparent: true, opacity: 0.65 });
  const trimMat = new THREE.MeshToonMaterial({ color: 0x3b4248 });
  const tireMat = new THREE.MeshToonMaterial({ color: 0x2c3539 });
  const rimMat = new THREE.MeshToonMaterial({ color: 0xd99b52 }); // Vàng đồng cổ điển
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc }); // Đèn pha phát sáng nhẹ
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff4d4d }); // Đèn hậu đỏ
  const lineMat = new THREE.LineBasicMaterial({ color: 0x2b2b2b }); // Màu nét viền

  // Hàm hỗ trợ tạo khối kèm viền đen tự động
  function addOutlinedMesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    parent: THREE.Object3D = car,
  ) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // Tạo viền nét cạnh (ngưỡng góc 25 độ để giữ nét vẽ tay mượt mà)
    const edges = new THREE.EdgesGeometry(geometry, 25);
    const line = new THREE.LineSegments(edges, lineMat);
    mesh.add(line);

    parent.add(mesh);
    return mesh;
  }

  // 1. THÂN DƯỚI & KHUNG GẦM (Tỉ lệ Chibi: ngắn, mập, bo tròn)
  // Thân chính
  addOutlinedMesh(new THREE.BoxGeometry(2.1, 0.65, 3.8), paintMat, 0, 0.65, 0);
  // Cản trước bo dốc xuống đặc trưng của Porsche
  addOutlinedMesh(new THREE.BoxGeometry(2.0, 0.5, 0.9), paintMat, 0, 0.56, 2.0, 0.18, 0, 0);
  // Cản sau bầu bĩnh chứa động cơ đặt sau
  addOutlinedMesh(new THREE.BoxGeometry(2.05, 0.6, 0.7), paintMat, 0, 0.62, -1.95, -0.1, 0, 0);
  // Viền gầm tối màu
  addOutlinedMesh(new THREE.BoxGeometry(2.14, 0.16, 4.1), trimMat, 0, 0.34, 0.05);

  // 2. CABIN & KÍNH LÁI CONG (Dáng giọt nước đặc trưng của Porsche 911)
  // Khối mui xe
  addOutlinedMesh(new THREE.BoxGeometry(1.75, 0.62, 1.95), paintMat, 0, 1.22, -0.15);
  // Kính chắn gió trước nghiêng
  addOutlinedMesh(new THREE.BoxGeometry(1.62, 0.52, 0.75), glassMat, 0, 1.2, 0.75, -0.42, 0, 0);
  // Kính sau dốc thoải liền mạch xuống đuôi
  addOutlinedMesh(new THREE.BoxGeometry(1.62, 0.5, 0.85), glassMat, 0, 1.18, -1.05, 0.48, 0, 0);
  // Kính cửa sổ hai bên
  addOutlinedMesh(new THREE.BoxGeometry(1.78, 0.42, 1.35), glassMat, 0, 1.22, -0.15);

  // 3. CHI TIẾT ĐẶC TRƯNG PORSCHE (Đèn mắt ếch + Đuôi gió vịt)
  const headlights: THREE.Mesh[] = [];
  // Hốc đèn pha nhô cao 2 bên mũi xe
  [-0.68, 0.68].forEach((sideX) => {
    // Bầu đèn sơn cùng màu thân
    addOutlinedMesh(new THREE.CylinderGeometry(0.24, 0.28, 0.35, 12), paintMat, sideX, 0.86, 1.95, Math.PI / 2.3, 0, 0);
    // Mặt kính đèn tròn (mắt ếch)
    const hl = addOutlinedMesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 12), headLightMat, sideX, 0.88, 2.12, Math.PI / 2.3, 0, 0);
    headlights.push(hl);
    // Gương chiếu hậu tai thỏ tròn trịa
    addOutlinedMesh(new THREE.BoxGeometry(0.28, 0.18, 0.2), paintMat, sideX * 1.55, 1.05, 0.55);
  });

  // Cánh lướt gió (Ducktail Spoiler) phía sau
  addOutlinedMesh(new THREE.BoxGeometry(1.85, 0.12, 0.45), paintMat, 0, 1.05, -2.1, -0.25, 0, 0);
  // Dải đèn hậu LED đỏ chạy ngang đuôi xe
  const tailLight = addOutlinedMesh(new THREE.BoxGeometry(1.9, 0.14, 0.08), tailLightMat, 0, 0.75, -2.28);
  // Ống xả đôi thể thao
  [-0.45, 0.45].forEach((exX) => {
    addOutlinedMesh(new THREE.CylinderGeometry(0.1, 0.1, 0.25, 10), trimMat, exX, 0.34, -2.25, Math.PI / 2, 0, 0);
  });

  // 4. BỐN BÁNH XE CHIBI BẢN TO
  const wheelPositions = [
    { x: -1.05, y: 0.42, z: 1.25 }, // Trước trái
    { x: 1.05, y: 0.42, z: 1.25 }, // Trước phải
    { x: -1.08, y: 0.45, z: -1.25 }, // Sau trái (bánh sau to hơn chút cho ngầu)
    { x: 1.08, y: 0.45, z: -1.25 }, // Sau phải
  ];

  wheelPositions.forEach((pos, idx) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(pos.x, pos.y, pos.z);
    wheelGroup.rotation.order = 'YXZ';

    const radius = idx >= 2 ? 0.45 : 0.42;
    const width = idx >= 2 ? 0.38 : 0.32;

    // Lốp cao su
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
    tireGeo.rotateZ(Math.PI / 2);
    addOutlinedMesh(tireGeo, tireMat, 0, 0, 0, 0, 0, 0, wheelGroup);

    // Mâm xe (La-zăng) màu vàng đồng
    const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 12);
    rimGeo.rotateZ(Math.PI / 2);
    addOutlinedMesh(rimGeo, rimMat, 0, 0, 0, 0, 0, 0, wheelGroup);

    car.add(wheelGroup);
    car.userData.wheels.push(wheelGroup);
  });

  car.userData.headlights = headlights;
  car.userData.tailLight = tailLight;

  return car;
}

export function createTourCar(bodyColorHex = 0xf4d37e): HueVehicle {
  const root = new THREE.Group();
  root.name = 'hue-tour-car';
  root.rotation.order = 'YXZ';

  const scale = 0.84;
  const porsche = createChibiPorsche(bodyColorHex);
  porsche.scale.setScalar(scale);
  porsche.rotation.y = Math.PI; // Orient so front points along -Z
  root.add(porsche);
  root.add(createContactShadow(2.05, 3.8, 0.45));

  const wheels: THREE.Group[] = porsche.userData.wheels;
  const wheelSpins = wheels;
  const steering = [wheels[0], wheels[1]];
  const headlights = porsche.userData.headlights || [];
  const brakeLights = porsche.userData.tailLight ? [porsche.userData.tailLight] : [];

  const spotLights: THREE.SpotLight[] = [];
  for (const side of [-1, 1]) {
    const beam = new THREE.SpotLight(0xfff8dc, 0, 38, 0.44, 0.68, 1.35);
    beam.castShadow = false;
    beam.position.set(side * 0.68 * scale, 0.88 * scale, -2.14 * scale);
    beam.target.position.set(side * 0.45, 0.05, -16);
    root.add(beam, beam.target);
    spotLights.push(beam);
  }

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.36 * scale, 1.05 * scale, -0.45 * scale);
  root.add(steeringWheel);

  const wheelRadius = 0.42 * scale;
  root.userData.wheels = wheels;
  root.userData.wheelSpins = wheelSpins;
  root.userData.steering = steering;
  root.userData.wheelRadius = wheelRadius;
  root.userData.brakeLights = brakeLights;
  root.userData.headlights = headlights;
  root.userData.spotLights = spotLights;
  root.userData.steeringWheel = steeringWheel;
  root.visible = false;

  return { root, wheelSpins, steering, wheelRadius, brakeLights, headlights, spotLights, steeringWheel };
}

export function createHueScooter(): HueVehicle {
  const root = new THREE.Group();
  root.name = 'hue-city-scooter';
  root.rotation.order = 'YXZ';

  const bodyMat = carPaint(0x733e5c, 0.88, 0.22, 0.22);
  const creamMat = carPaint(0xdfd1b2, 0.72, 0.3, 0.12);
  const darkTrimMat = plastic(0x232426, 0.82);
  const seatMat = plastic(0x3a2a24, 0.74);
  const treadTex = makeTreadTexture();
  const rubberMat = new THREE.MeshStandardMaterial({ map: treadTex, color: 0x242526, roughness: 0.92 });
  const rimMat = alloy(0xcac5b8, 0.28, 0.82);
  const brakeMat = alloy(0x777b7e, 0.45, 0.75);
  const chromeMat = chrome(0xe5dfd2);
  const headlampMat = lamp(0xfff4d6, 0xc99c4a, 0.6);
  const tailMat = lamp(0xcc4335, 0x71140e, 0.42);
  const amberMat = lamp(0xe8a038, 0x5c3208, 0.24);

  const bin = new MergeBin();

  // Vespa-inspired lofted rear cowl + apron shield
  const rearCowl = loftGeometry([
    { z: 0.04, y: 0.56, w: 0.18, h: 0.21, crown: 0.75, arch: 0.16, chine: 0.85, belly: 0.3 },
    { z: 0.36, y: 0.66, w: 0.25, h: 0.24, crown: 0.7, arch: 0.15, chine: 0.88, belly: 0.35 },
    { z: 0.72, y: 0.68, w: 0.22, h: 0.21, crown: 0.72, arch: 0.18, chine: 0.86, belly: 0.4 },
    { z: 0.94, y: 0.69, w: 0.12, h: 0.14, crown: 0.8, arch: 0.2, chine: 0.8, belly: 0.45 },
  ], 18, true);
  bin.add(rearCowl, bodyMat);

  // Front apron / leg shield
  const apron = loftGeometry([
    { z: -0.58, y: 0.66, w: 0.23, h: 0.28, crown: 0.85, arch: 0.2, chine: 0.85, belly: 0.2 },
    { z: -0.44, y: 0.74, w: 0.22, h: 0.30, crown: 0.85, arch: 0.22, chine: 0.85, belly: 0.2 },
    { z: -0.34, y: 0.62, w: 0.18, h: 0.24, crown: 0.85, arch: 0.18, chine: 0.85, belly: 0.2 },
  ], 16, true);
  bin.add(apron, bodyMat);
  bin.add(new THREE.BoxGeometry(0.32, 0.36, 0.06), creamMat, [0, 0.76, -0.37], [-0.14, 0, 0]);

  // Stepped floorboard & rubber grip strips
  bin.add(new THREE.BoxGeometry(0.42, 0.09, 0.56), creamMat, [0, 0.35, -0.14]);
  for (const side of [-1, 1]) {
    bin.add(new THREE.BoxGeometry(0.05, 0.025, 0.46), darkTrimMat, [side * 0.12, 0.405, -0.14]);
  }

  // Contoured two-tone saddle & chrome passenger grab rail
  const seatGeo = loftGeometry([
    { z: -0.04, y: 0.84, w: 0.16, h: 0.07, crown: 0.65, arch: 0.18, chine: 0.9, belly: 0.2 },
    { z: 0.24, y: 0.87, w: 0.19, h: 0.08, crown: 0.6, arch: 0.16, chine: 0.92, belly: 0.2 },
    { z: 0.62, y: 0.9, w: 0.17, h: 0.075, crown: 0.65, arch: 0.18, chine: 0.9, belly: 0.2 },
  ], 16, true);
  bin.add(seatGeo, seatMat);
  bin.add(new THREE.TorusGeometry(0.18, 0.015, 8, 18, Math.PI), chromeMat, [0, 0.89, 0.64], [Math.PI / 2, 0, Math.PI]);

  // Chrome exhaust pipe + dark heat shield
  bin.add(new THREE.CylinderGeometry(0.048, 0.055, 0.5, 12), chromeMat, [0.22, 0.33, 0.54], [Math.PI / 2, 0, 0]);
  bin.add(new THREE.BoxGeometry(0.03, 0.07, 0.34), darkTrimMat, [0.27, 0.34, 0.54]);

  // Rear license plate & amber turn signals
  bin.add(new THREE.BoxGeometry(0.22, 0.11, 0.025), chromeMat, [0, 0.56, 0.95]);
  for (const side of [-1, 1]) {
    bin.add(new THREE.BoxGeometry(0.09, 0.08, 0.045), amberMat, [side * 0.16, 0.72, 0.88]);
    bin.add(new THREE.BoxGeometry(0.09, 0.08, 0.05), amberMat, [side * 0.22, 0.88, -0.45]);
  }
  bin.flush(root, 'scooter-body');

  // Rear wheel
  const rearWheel = makeWheel(root, [0, 0.30, 0.66], 0.30, 0.14, rubberMat, rimMat, brakeMat, false);
  const wheelSpins = [rearWheel.spin];

  // Steering front fork & handlebar assembly
  const frontAssembly = new THREE.Group();
  frontAssembly.position.set(0, 0.86, -0.58);
  root.add(frontAssembly);

  const frontBin = new MergeBin();
  for (const side of [-1, 1]) {
    frontBin.add(new THREE.CylinderGeometry(0.025, 0.025, 0.64, 10), chromeMat, [side * 0.095, -0.22, -0.02], [0.1, 0, 0]);
    // Grips
    frontBin.add(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 10), darkTrimMat, [side * 0.29, 0.32, -0.04], [0, 0, Math.PI / 2]);
    // Mirrors
    frontBin.add(new THREE.CylinderGeometry(0.01, 0.012, 0.24, 8), chromeMat, [side * 0.24, 0.45, -0.04], [0, 0, side * 0.38]);
    frontBin.add(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 14), chromeMat, [side * 0.31, 0.57, -0.04], [Math.PI / 2, 0, 0]);
  }
  // Curved handlebar nacelle & speedometer pod
  frontBin.add(new THREE.CylinderGeometry(0.022, 0.022, 0.58, 12), chromeMat, [0, 0.32, -0.04], [0, 0, Math.PI / 2]);
  frontBin.add(new THREE.SphereGeometry(0.11, 14, 12), bodyMat, [0, 0.31, -0.08], undefined, [1.3, 0.72, 1.0]);
  frontBin.add(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 16), creamMat, [0, 0.375, -0.04], [-0.3, 0, 0]);
  // Front fender
  frontBin.add(new THREE.CylinderGeometry(0.35, 0.35, 0.16, 16, 1, false, -0.6, 1.5), bodyMat, [0, -0.56, -0.06], [0, Math.PI / 2, Math.PI / 2]);
  frontBin.flush(frontAssembly, 'scooter-front');

  const frontWheel = makeWheel(frontAssembly, [0, -0.56, -0.06], 0.30, 0.14, rubberMat, rimMat, brakeMat, false);
  wheelSpins.push(frontWheel.spin);

  const headlamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 16), headlampMat.clone());
  headlamp.rotation.x = Math.PI / 2;
  headlamp.position.set(0, 0.30, -0.17);
  frontAssembly.add(headlamp);

  const scooterBeam = new THREE.SpotLight(0xfff4d6, 0, 30, 0.48, 0.72, 1.4);
  scooterBeam.castShadow = false;
  scooterBeam.position.set(0, 0.30, -0.22);
  scooterBeam.target.position.set(0, -0.5, -13);
  frontAssembly.add(scooterBeam, scooterBeam.target);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.06), tailMat.clone());
  tailLight.position.set(0, 0.74, 0.94);
  root.add(tailLight);
  root.add(createContactShadow(0.95, 2.15, 0.4));

  const headlights = [headlamp];
  const brakeLights = [tailLight];
  const spotLights = [scooterBeam];

  root.userData.wheelSpins = wheelSpins;
  root.userData.steering = [frontAssembly];
  root.userData.wheelRadius = 0.30;
  root.userData.brakeLights = brakeLights;
  root.userData.headlights = headlights;
  root.userData.spotLights = spotLights;
  root.userData.frontAssembly = frontAssembly;
  root.visible = false;

  return { root, wheelSpins, steering: [frontAssembly], wheelRadius: 0.30, brakeLights, headlights, spotLights };
}

export function animateVehicle(
  vehicle: HueVehicle,
  distance: number,
  steeringInput: number,
  braking: boolean,
  nightGlow = 0,
  rain = 0,
) {
  const spin = distance / Math.max(0.1, vehicle.wheelRadius);
  if (vehicle.root.userData?.wheels && vehicle.root.userData.wheels.length) {
    vehicle.root.userData.wheels.forEach((wheel: THREE.Object3D) => {
      wheel.rotation.x += spin;
    });
  } else {
    for (let i = 0; i < vehicle.wheelSpins.length; i++) {
      vehicle.wheelSpins[i].rotation.x -= spin;
    }
  }
  const steeringAngle = -steeringInput * 0.44;
  for (let i = 0; i < vehicle.steering.length; i++) {
    vehicle.steering[i].rotation.y = steeringAngle;
  }
  if (vehicle.steeringWheel) {
    vehicle.steeringWheel.rotation.z = -steeringInput * 0.72;
  }
  const brakeIntensity = braking ? 1.85 : 0.35 + nightGlow * 0.45;
  for (let i = 0; i < vehicle.brakeLights.length; i++) {
    const mat = vehicle.brakeLights[i].material as any;
    if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = brakeIntensity;
  }
  const beamStrength = Math.max(nightGlow, rain * 0.55);
  const headIntensity = 0.45 + beamStrength * 1.45;
  for (let i = 0; i < vehicle.headlights.length; i++) {
    const mat = vehicle.headlights[i].material as any;
    if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = headIntensity;
  }
  const spotIntensity = beamStrength > 0.08 ? beamStrength * 26 : 0;
  for (let i = 0; i < vehicle.spotLights.length; i++) {
    vehicle.spotLights[i].intensity = spotIntensity;
  }
}
