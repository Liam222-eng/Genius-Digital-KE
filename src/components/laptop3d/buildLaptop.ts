import * as THREE from 'three';
import {
  createBrushedMetalTextures,
  createContactShadowTexture,
  createKeyboardLegendTexture,
  createScreenGlareTexture,
  createSpeakerGrilleTexture,
  drawDashboardCanvas,
} from './textures';
import { OFFICIAL_LOGO_WHITE_URL } from '../BrandMark';

export interface BuiltLaptop {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lidPivot: THREE.Group;
  shadowPlane: THREE.Mesh;
  glareMesh: THREE.Mesh;
  dispose: () => void;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

interface KeyDef {
  label: string;
  w: number;
  align?: 'center' | 'left' | 'right';
  isTouchId?: boolean;
  isSpace?: boolean;
  halfHeight?: 'top' | 'bottom';
  fontScale?: number;
}

const KEYBOARD_ROWS: KeyDef[][] = [
  [
    { label: 'esc', w: 1.4, align: 'left', fontScale: 0.9 },
    { label: 'F1', w: 1 }, { label: 'F2', w: 1 }, { label: 'F3', w: 1 }, { label: 'F4', w: 1 },
    { label: 'F5', w: 1 }, { label: 'F6', w: 1 }, { label: 'F7', w: 1 }, { label: 'F8', w: 1 },
    { label: 'F9', w: 1 }, { label: 'F10', w: 1 }, { label: 'F11', w: 1 }, { label: 'F12', w: 1 },
    { label: '', w: 1.05, isTouchId: true },
  ],
  [
    { label: '`', w: 1 }, { label: '1', w: 1 }, { label: '2', w: 1 }, { label: '3', w: 1 },
    { label: '4', w: 1 }, { label: '5', w: 1 }, { label: '6', w: 1 }, { label: '7', w: 1 },
    { label: '8', w: 1 }, { label: '9', w: 1 }, { label: '0', w: 1 }, { label: '-', w: 1 },
    { label: '=', w: 1 }, { label: 'delete', w: 1.45, align: 'right', fontScale: 0.85 },
  ],
  [
    { label: 'tab', w: 1.45, align: 'left', fontScale: 0.88 },
    { label: 'Q', w: 1 }, { label: 'W', w: 1 }, { label: 'E', w: 1 }, { label: 'R', w: 1 },
    { label: 'T', w: 1 }, { label: 'Y', w: 1 }, { label: 'U', w: 1 }, { label: 'I', w: 1 },
    { label: 'O', w: 1 }, { label: 'P', w: 1 }, { label: '[', w: 1 }, { label: ']', w: 1 },
    { label: '\\', w: 1 },
  ],
  [
    { label: 'caps', w: 1.72, align: 'left', fontScale: 0.84 },
    { label: 'A', w: 1 }, { label: 'S', w: 1 }, { label: 'D', w: 1 }, { label: 'F', w: 1 },
    { label: 'G', w: 1 }, { label: 'H', w: 1 }, { label: 'J', w: 1 }, { label: 'K', w: 1 },
    { label: 'L', w: 1 }, { label: ';', w: 1 }, { label: "'", w: 1 },
    { label: 'return', w: 1.73, align: 'right', fontScale: 0.85 },
  ],
  [
    { label: 'shift', w: 2.22, align: 'left', fontScale: 0.84 },
    { label: 'Z', w: 1 }, { label: 'X', w: 1 }, { label: 'C', w: 1 }, { label: 'V', w: 1 },
    { label: 'B', w: 1 }, { label: 'N', w: 1 }, { label: 'M', w: 1 }, { label: ',', w: 1 },
    { label: '.', w: 1 }, { label: '/', w: 1 },
    { label: 'shift', w: 2.23, align: 'right', fontScale: 0.84 },
  ],
  [
    { label: 'fn', w: 1, fontScale: 0.85 },
    { label: 'ctrl', w: 1, fontScale: 0.82 },
    { label: 'opt', w: 1, fontScale: 0.82 },
    { label: 'cmd', w: 1.25, fontScale: 0.82 },
    { label: '', w: 5.05, isSpace: true },
    { label: 'cmd', w: 1.25, fontScale: 0.82 },
    { label: 'opt', w: 1, fontScale: 0.82 },
    { label: '◀', w: 0.95, fontScale: 0.65, halfHeight: 'bottom' },
    { label: '▲', w: 1.0, fontScale: 0.6, halfHeight: 'top' },
    { label: '▶', w: 0.95, fontScale: 0.65, halfHeight: 'bottom' },
  ],
];

/**
 * Constructs a multi-part, accurately proportioned CNC unibody 3D laptop
 * showcasing the live Genius Digital Business Dashboard on its 16:10 display.
 */
export function buildRealisticLaptop(
  maxAnisotropy: number,
  onTextureUpdated?: () => void,
): BuiltLaptop {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Dimensions modeled after a 15–16" modern unibody workstation (in meters-ish scene units)
  const W = 3.24;
  const D = 2.22;
  const baseH = 0.095;
  const cornerR = 0.13;
  const bevelSize = 0.018;
  const bevelThick = 0.016;

  // Shared PBR material library
  const brushed = createBrushedMetalTextures(maxAnisotropy);
  track(brushed.map);
  track(brushed.roughnessMap);
  track(brushed.bumpMap);

  const aluminumMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: brushed.map,
      roughnessMap: brushed.roughnessMap,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.002,
      metalness: 0.92,
      roughness: 0.34,
      anisotropy: 0.55,
      envMapIntensity: 1.45,
      clearcoat: 0.18,
      clearcoatRoughness: 0.35,
    }),
  );

  const chamferBrightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x627a8c,
      metalness: 0.96,
      roughness: 0.18,
      envMapIntensity: 1.8,
    }),
  );

  const darkRecessMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b1218,
      metalness: 0.55,
      roughness: 0.68,
    }),
  );

  const rubberFootMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x080b0f,
      metalness: 0.0,
      roughness: 0.92,
    }),
  );

  const cyanAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x00f6d5,
      emissive: new THREE.Color(0x00f6d5),
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.2,
    }),
  );

  const glassBezelMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x04070b,
      metalness: 0.1,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.25,
    }),
  );

  const trackpadGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x16222c,
      metalness: 0.28,
      roughness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
    }),
  );

  // 1. LOWER UNIBODY CHASSIS
  const chassisShape = createRoundedRectShape(W - bevelSize * 2, D - bevelSize * 2, cornerR);
  const chassisGeo = track(
    new THREE.ExtrudeGeometry(chassisShape, {
      depth: baseH,
      bevelEnabled: true,
      bevelThickness: bevelThick,
      bevelSize,
      bevelSegments: 4,
      curveSegments: 16,
    }),
  );
  chassisGeo.rotateX(Math.PI / 2);
  // After rotateX(PI/2), extrude runs from Y = 0 down to Y = -baseH; shift so top sits at Y = 0
  chassisGeo.translate(0, 0, 0);

  const chassisMesh = new THREE.Mesh(chassisGeo, aluminumMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  bodyGroup.add(chassisMesh);

  // Top metallic perimeter trim ring (catches specular rim light)
  const topLipShape = createRoundedRectShape(W - 0.032, D - 0.032, cornerR - 0.01);
  const innerCut = createRoundedRectShape(W - 0.062, D - 0.062, cornerR - 0.02);
  topLipShape.holes.push(innerCut);
  const topLipGeo = track(new THREE.ShapeGeometry(topLipShape, 12));
  topLipGeo.rotateX(-Math.PI / 2);
  const topLip = new THREE.Mesh(topLipGeo, chamferBrightMat);
  topLip.position.y = bevelThick + 0.0012;
  bodyGroup.add(topLip);

  // Subtle Electric Cyan edge accent strips along lower front-side chassis bevels
  const sideEdgeGeo = track(new THREE.BoxGeometry(0.008, 0.012, D * 0.72));
  const leftCyanEdge = new THREE.Mesh(sideEdgeGeo, cyanAccentMat);
  leftCyanEdge.position.set(-W / 2 - 0.001, -baseH * 0.55, 0.04);
  bodyGroup.add(leftCyanEdge);

  const rightCyanEdge = new THREE.Mesh(sideEdgeGeo, cyanAccentMat);
  rightCyanEdge.position.set(W / 2 + 0.001, -baseH * 0.55, 0.04);
  bodyGroup.add(rightCyanEdge);

  // Front subtle cyan hairline reflection groove under lip
  const frontCyanGeo = track(new THREE.BoxGeometry(W * 0.58, 0.007, 0.008));
  const frontCyanEdge = new THREE.Mesh(frontCyanGeo, cyanAccentMat);
  frontCyanEdge.position.set(0, -baseH * 0.78, D / 2 + 0.001);
  bodyGroup.add(frontCyanEdge);

  // Front thumb-scoop indentation notch
  const notchGeo = track(new THREE.BoxGeometry(0.46, 0.032, 0.05));
  const notch = new THREE.Mesh(notchGeo, darkRecessMat);
  notch.position.set(0, 0.004, D / 2 - 0.012);
  bodyGroup.add(notch);

  // Side I/O Ports (USB-C / Thunderbolt, MagSafe, SD slot, 3.5mm jack)
  const portGeoSmall = track(new THREE.BoxGeometry(0.012, 0.022, 0.088));
  const portGeoMag = track(new THREE.BoxGeometry(0.012, 0.026, 0.145));
  const portGeoJack = track(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 16));
  portGeoJack.rotateZ(Math.PI / 2);

  // Left side ports
  const magsafe = new THREE.Mesh(portGeoMag, darkRecessMat);
  magsafe.position.set(-W / 2 - 0.001, -baseH * 0.45, -0.72);
  bodyGroup.add(magsafe);
  [-0.50, -0.34].forEach((z) => {
    const p = new THREE.Mesh(portGeoSmall, darkRecessMat);
    p.position.set(-W / 2 - 0.001, -baseH * 0.45, z);
    bodyGroup.add(p);
  });
  const jack = new THREE.Mesh(portGeoJack, darkRecessMat);
  jack.position.set(-W / 2 - 0.001, -baseH * 0.45, -0.18);
  bodyGroup.add(jack);

  // Right side ports (HDMI, USB-C, SD card slot)
  const hdmi = new THREE.Mesh(portGeoMag, darkRecessMat);
  hdmi.position.set(W / 2 + 0.001, -baseH * 0.45, -0.70);
  bodyGroup.add(hdmi);
  const usbcR = new THREE.Mesh(portGeoSmall, darkRecessMat);
  usbcR.position.set(W / 2 + 0.001, -baseH * 0.45, -0.49);
  bodyGroup.add(usbcR);
  const sdSlot = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.012, 0.015, 0.21)),
    darkRecessMat,
  );
  sdSlot.position.set(W / 2 + 0.001, -baseH * 0.45, -0.24);
  bodyGroup.add(sdSlot);

  // Rubber feet beneath chassis
  const footGeo = track(new THREE.CylinderGeometry(0.095, 0.105, 0.018, 24));
  [
    [-W / 2 + 0.34, -D / 2 + 0.24],
    [W / 2 - 0.34, -D / 2 + 0.24],
    [-W / 2 + 0.34, D / 2 - 0.24],
    [W / 2 - 0.34, D / 2 - 0.24],
  ].forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, rubberFootMat);
    foot.position.set(fx, -baseH - bevelThick - 0.006, fz);
    bodyGroup.add(foot);
  });

  // 2. RECESSED KEYBOARD WELL & BACKLIGHT FLOOR
  const kbW = 2.52;
  const kbD = 1.02;
  const kbCenterZ = -0.34;
  const deckY = bevelThick + 0.002;

  const kbWellGeo = track(new THREE.PlaneGeometry(kbW + 0.06, kbD + 0.05));
  kbWellGeo.rotateX(-Math.PI / 2);
  const kbWell = new THREE.Mesh(kbWellGeo, darkRecessMat);
  kbWell.position.set(0, deckY + 0.0005, kbCenterZ);
  bodyGroup.add(kbWell);

  // Subtle Electric Cyan backlight underglow beneath scissor switches
  const kbBacklightMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x00f6d5,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  const kbBacklightGeo = track(new THREE.PlaneGeometry(kbW - 0.04, kbD - 0.04));
  kbBacklightGeo.rotateX(-Math.PI / 2);
  const kbBacklight = new THREE.Mesh(kbBacklightGeo, kbBacklightMat);
  kbBacklight.position.set(0, deckY + 0.0018, kbCenterZ);
  bodyGroup.add(kbBacklight);

  // 3. DETAILED 3D SCISSOR-SWITCH KEYBOARD (with UV legend & subtle backlight glow)
  const keyBaseSideMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0c1218,
      metalness: 0.2,
      roughness: 0.72,
    }),
  );

  const rowGap = 0.017;
  const colGap = 0.016;
  const totalUnitsW = 14.45;
  const unitW = (kbW - colGap * 13) / totalUnitsW;
  const rowCount = KEYBOARD_ROWS.length;
  const keyD = (kbD - rowGap * (rowCount - 1)) / rowCount;
  const keyH = 0.022;

  const keyBoxGeoUnit = track(new THREE.BoxGeometry(1, keyH, 1));
  const startZ = kbCenterZ - kbD / 2 + keyD / 2;

  KEYBOARD_ROWS.forEach((row, rIdx) => {
    const sumW = row.reduce((acc, k) => acc + k.w, 0);
    const totalRowWidth = sumW * unitW + (row.length - 1) * colGap;
    let cursorX = -totalRowWidth / 2;
    const rowZ = startZ + rIdx * (keyD + rowGap);

    row.forEach((k) => {
      const actualW = k.w * unitW;
      const centerX = cursorX + actualW / 2;
      cursorX += actualW + colGap;

      const isHalf = k.halfHeight !== undefined;
      const actualD = isHalf ? keyD * 0.46 : keyD;
      let actualZ = rowZ;
      if (k.halfHeight === 'top') actualZ = rowZ - keyD * 0.27;
      if (k.halfHeight === 'bottom') actualZ = rowZ + keyD * 0.27;

      const keyTextures = createKeyboardLegendTexture(maxAnisotropy, k.label, {
        align: k.align,
        isTouchId: k.isTouchId,
        isSpace: k.isSpace,
        fontScale: k.fontScale,
      });
      track(keyTextures.map);
      track(keyTextures.emissiveMap);

      const topMat = track(
        new THREE.MeshStandardMaterial({
          map: keyTextures.map,
          emissive: new THREE.Color(0x00f6d5),
          emissiveMap: keyTextures.emissiveMap,
          emissiveIntensity: k.isTouchId ? 0.4 : 0.28,
          roughness: 0.56,
          metalness: 0.14,
        }),
      );

      const keyMats = [
        keyBaseSideMat,
        keyBaseSideMat,
        topMat, // +Y face
        keyBaseSideMat,
        keyBaseSideMat,
        keyBaseSideMat,
      ];

      const keyMesh = new THREE.Mesh(keyBoxGeoUnit, keyMats);
      keyMesh.scale.set(actualW, 1, actualD);
      keyMesh.position.set(centerX, deckY + keyH / 2 + 0.001, actualZ);
      keyMesh.receiveShadow = true;
      bodyGroup.add(keyMesh);

      // Add Down arrow right below Up arrow in inverted-T cluster
      if (k.label === '▲') {
        const downTex = createKeyboardLegendTexture(maxAnisotropy, '▼', {
          fontScale: 0.6,
        });
        track(downTex.map);
        track(downTex.emissiveMap);
        const downTopMat = track(
          new THREE.MeshStandardMaterial({
            map: downTex.map,
            emissive: new THREE.Color(0x00f6d5),
            emissiveMap: downTex.emissiveMap,
            emissiveIntensity: 0.28,
            roughness: 0.56,
            metalness: 0.14,
          }),
        );
        const downMats = [
          keyBaseSideMat, keyBaseSideMat, downTopMat,
          keyBaseSideMat, keyBaseSideMat, keyBaseSideMat,
        ];
        const downMesh = new THREE.Mesh(keyBoxGeoUnit, downMats);
        downMesh.scale.set(actualW, 1, keyD * 0.46);
        downMesh.position.set(centerX, deckY + keyH / 2 + 0.001, rowZ + keyD * 0.27);
        bodyGroup.add(downMesh);
      }
    });
  });

  // 4. PRECISION SPEAKER GRILLE STRIPS (left & right of keyboard)
  const spkTex = createSpeakerGrilleTexture(maxAnisotropy);
  track(spkTex);
  const spkMat = track(
    new THREE.MeshStandardMaterial({
      map: spkTex,
      roughness: 0.7,
      metalness: 0.45,
    }),
  );
  const spkGeo = track(new THREE.PlaneGeometry(0.22, kbD + 0.02));
  spkGeo.rotateX(-Math.PI / 2);

  const leftSpk = new THREE.Mesh(spkGeo, spkMat);
  leftSpk.position.set(-kbW / 2 - 0.18, deckY + 0.0008, kbCenterZ);
  bodyGroup.add(leftSpk);

  const rightSpk = new THREE.Mesh(spkGeo, spkMat);
  rightSpk.position.set(kbW / 2 + 0.18, deckY + 0.0008, kbCenterZ);
  bodyGroup.add(rightSpk);

  // 5. FORCE-TOUCH GLASS TRACKPAD
  const tpW = 1.24;
  const tpD = 0.74;
  const tpZ = 0.62;

  const tpBorderShape = createRoundedRectShape(tpW + 0.018, tpD + 0.018, 0.048);
  const tpBorderGeo = track(new THREE.ShapeGeometry(tpBorderShape, 12));
  tpBorderGeo.rotateX(-Math.PI / 2);
  const tpBorder = new THREE.Mesh(tpBorderGeo, darkRecessMat);
  tpBorder.position.set(0, deckY + 0.0005, tpZ);
  bodyGroup.add(tpBorder);

  const tpShape = createRoundedRectShape(tpW, tpD, 0.042);
  const tpGeo = track(new THREE.ShapeGeometry(tpShape, 12));
  tpGeo.rotateX(-Math.PI / 2);
  const trackpad = new THREE.Mesh(tpGeo, trackpadGlassMat);
  trackpad.position.set(0, deckY + 0.0018, tpZ);
  trackpad.receiveShadow = true;
  bodyGroup.add(trackpad);

  // 6. PRECISION BARREL HINGE ASSEMBLY
  const hingeY = 0.018;
  const hingeZ = -D / 2 + 0.055;
  const hingeGeo = track(new THREE.CylinderGeometry(0.046, 0.046, W * 0.72, 24));
  hingeGeo.rotateZ(Math.PI / 2);
  const hingeMesh = new THREE.Mesh(hingeGeo, darkRecessMat);
  hingeMesh.position.set(0, hingeY, hingeZ);
  bodyGroup.add(hingeMesh);

  // Subtle metallic hinge end-caps
  const capGeo = track(new THREE.CylinderGeometry(0.048, 0.048, 0.14, 24));
  capGeo.rotateZ(Math.PI / 2);
  [-W * 0.36 - 0.07, W * 0.36 + 0.07].forEach((cx) => {
    const cap = new THREE.Mesh(capGeo, aluminumMat);
    cap.position.set(cx, hingeY, hingeZ);
    bodyGroup.add(cap);
  });

  // 7. DISPLAY LID PIVOT & SHELL (hinged cleanly at back edge)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, hingeY, hingeZ);
  bodyGroup.add(lidPivot);

  const lidH = 2.09;
  const lidThick = 0.048;
  const lidBevel = 0.012;

  const lidShape = createRoundedRectShape(W - lidBevel * 2, lidH - lidBevel * 2, cornerR);
  const lidGeo = track(
    new THREE.ExtrudeGeometry(lidShape, {
      depth: lidThick,
      bevelEnabled: true,
      bevelThickness: lidBevel,
      bevelSize: lidBevel,
      bevelSegments: 4,
      curveSegments: 16,
    }),
  );
  // Shift lid geometry so bottom rests at hinge axis (Y=0) and screen faces +Z
  lidGeo.translate(0, lidH / 2 + 0.004, -lidThick);

  const lidMesh = new THREE.Mesh(lidGeo, aluminumMat);
  lidMesh.castShadow = true;
  lidMesh.receiveShadow = true;
  lidPivot.add(lidMesh);

  // Subtle Electric Cyan illuminated rim accents along outer display bezel edges
  const lidEdgeHGeo = track(new THREE.BoxGeometry(0.007, lidH * 0.72, 0.008));
  const lidCyanLeft = new THREE.Mesh(lidEdgeHGeo, cyanAccentMat);
  lidCyanLeft.position.set(-W / 2 - 0.001, lidH / 2 + 0.02, -lidThick * 0.45);
  lidPivot.add(lidCyanLeft);

  const lidCyanRight = new THREE.Mesh(lidEdgeHGeo, cyanAccentMat);
  lidCyanRight.position.set(W / 2 + 0.001, lidH / 2 + 0.02, -lidThick * 0.45);
  lidPivot.add(lidCyanRight);

  const lidTopCyanGeo = track(new THREE.BoxGeometry(W * 0.62, 0.007, 0.008));
  const lidCyanTop = new THREE.Mesh(lidTopCyanGeo, cyanAccentMat);
  lidCyanTop.position.set(0, lidH + 0.014, -lidThick * 0.45);
  lidPivot.add(lidCyanTop);

  // Black obsidian edge-to-edge glass bezel on front of lid
  const bezelShape = createRoundedRectShape(W - 0.056, lidH - 0.056, cornerR - 0.02);
  const bezelGeo = track(new THREE.ShapeGeometry(bezelShape, 16));
  const bezelMesh = new THREE.Mesh(bezelGeo, glassBezelMat);
  bezelMesh.position.set(0, lidH / 2 + 0.004, lidBevel + 0.001);
  lidPivot.add(bezelMesh);

  // Chin brand strip detail at very bottom of glass bezel
  const chinGlowGeo = track(new THREE.PlaneGeometry(0.32, 0.014));
  const chinGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x00f6d5,
      transparent: true,
      opacity: 0.35,
    }),
  );
  const chinGlow = new THREE.Mesh(chinGlowGeo, chinGlowMat);
  chinGlow.position.set(0, 0.055, lidBevel + 0.0025);
  lidPivot.add(chinGlow);

  // 8. LIVE GENIUS DIGITAL BUSINESS DASHBOARD SCREEN (16:10 high-DPI CanvasTexture)
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1600;
  screenCanvas.height = 1000;
  drawDashboardCanvas(screenCanvas, null);

  const screenTex = track(new THREE.CanvasTexture(screenCanvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = Math.max(1, maxAnisotropy);
  screenTex.minFilter = THREE.LinearMipmapLinearFilter;
  screenTex.magFilter = THREE.LinearFilter;
  screenTex.needsUpdate = true;

  // Load official Genius Digital white logo & redraw crisp screen texture once ready
  let disposed = false;
  const logoImg = new Image();
  logoImg.crossOrigin = 'anonymous';
  logoImg.onload = () => {
    if (disposed) return;
    drawDashboardCanvas(screenCanvas, logoImg);
    screenTex.needsUpdate = true;
    onTextureUpdated?.();
  };
  logoImg.src = OFFICIAL_LOGO_WHITE_URL;

  // Also redraw once web fonts (Outfit, DM Sans & JetBrains Mono) finish loading
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (disposed) return;
      drawDashboardCanvas(screenCanvas, logoImg.complete ? logoImg : null);
      screenTex.needsUpdate = true;
      onTextureUpdated?.();
    });
  }

  const screenW = W - 0.145;
  const screenH = screenW * (10 / 16); // True 16:10 display ratio
  const screenCenterY = lidH / 2 + 0.036;

  const screenGeo = track(new THREE.PlaneGeometry(screenW, screenH));
  const screenMat = track(
    new THREE.MeshBasicMaterial({
      map: screenTex,
      toneMapped: false, // Keeps exact Genius Digital cyan & navy contrast razor sharp
    }),
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, screenCenterY, lidBevel + 0.0028);
  lidPivot.add(screenMesh);

  // Subtle integrated camera notch housing centered at top of display
  const notchShape = createRoundedRectShape(0.32, 0.056, 0.018);
  const camNotchGeo = track(new THREE.ShapeGeometry(notchShape, 10));
  const camNotch = new THREE.Mesh(camNotchGeo, glassBezelMat);
  camNotch.position.set(0, screenCenterY + screenH / 2 - 0.022, lidBevel + 0.0042);
  lidPivot.add(camNotch);

  const lensGeo = track(new THREE.CircleGeometry(0.012, 16));
  const lensMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b2533,
      metalness: 0.9,
      roughness: 0.08,
      clearcoat: 1.0,
    }),
  );
  const camLens = new THREE.Mesh(lensGeo, lensMat);
  camLens.position.set(0, screenCenterY + screenH / 2 - 0.025, lidBevel + 0.0052);
  lidPivot.add(camLens);

  // Tiny subtle studio glare reflection layer gliding across the glass display
  const glareTex = createScreenGlareTexture(maxAnisotropy);
  track(glareTex);
  const glareGeo = track(new THREE.PlaneGeometry(screenW, screenH));
  const glareMat = track(
    new THREE.MeshBasicMaterial({
      map: glareTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const glareMesh = new THREE.Mesh(glareGeo, glareMat);
  glareMesh.position.set(0, screenCenterY, lidBevel + 0.0058);
  lidPivot.add(glareMesh);

  // Set natural slightly-open lid viewing angle (~106° from closed -> tilted back -16°)
  lidPivot.rotation.x = -THREE.MathUtils.degToRad(16);

  // Back logo accent disk on rear lid aluminum casing (subtle engraved look)
  const backBadgeGeo = track(new THREE.CircleGeometry(0.18, 32));
  const backBadgeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0e2433,
      metalness: 0.95,
      roughness: 0.14,
      emissive: new THREE.Color(0x00f6d5),
      emissiveIntensity: 0.12,
    }),
  );
  const backBadge = new THREE.Mesh(backBadgeGeo, backBadgeMat);
  backBadge.rotation.y = Math.PI;
  backBadge.position.set(0, lidH / 2 + 0.04, -lidThick - lidBevel - 0.0015);
  lidPivot.add(backBadge);

  // Center the assembled laptop vertically & slightly forward in root space
  bodyGroup.position.set(0, -0.58, 0.12);

  // 9. GROUND CONTACT SHADOW & CYAN GLOW POOL
  const shadowTex = createContactShadowTexture(maxAnisotropy);
  track(shadowTex);
  const shadowGeo = track(new THREE.PlaneGeometry(4.6, 2.75));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.set(0, -1.08, 0.08);
  root.add(shadowPlane);

  return {
    root,
    bodyGroup,
    lidPivot,
    shadowPlane,
    glareMesh,
    dispose: () => {
      disposed = true;
      logoImg.onload = null;
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
