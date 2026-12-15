import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { REAGENT_BY_ID } from '../data/reagents';
import { AddedReagentInstance, LabPhysicsSnapshot, LabPlayMode } from '../types/chemistry';
import { LabSimulationSummary } from '../utils/chemistryEngine';
import {
  createBeakerScaleTexture,
  createContactShadowTexture,
  createHillsideRockTexture,
  createLabBenchTexture,
  createMeadowGroundTexture,
  createSkyDomeTexture,
  createThermometerScreenTexture,
  detectSoftwareWebGL,
} from '../three/proceduralTextures';

export type LabCameraPreset = 'default' | 'closeup' | 'top' | 'burner';

export interface PourAnimationEvent {
  nonce: number;
  reagentId: string;
  colorHex: string;
  isLiquid: boolean;
}

interface Lab3DSceneProps {
  addedReagents: AddedReagentInstance[];
  temperatureC: number;
  targetTempC: number;
  heatLevel: number; // 0..3
  isStirring: boolean;
  simSummary: LabSimulationSummary;
  physics: LabPhysicsSnapshot;
  cameraPreset: LabCameraPreset;
  cameraNonce: number;
  pourEvent: PourAnimationEvent | null;
  selectedPartKey: string | null;
  playMode: LabPlayMode;
  shiftLockEnabled?: boolean;
  shiftLockNonce?: number;
  onShiftLockChange?: (enabled: boolean) => void;
  onPartClick: (partKey: string) => void;
}

const PART_LABELS_UZ: Record<string, string> = {
  beaker: 'Borosilikat shisha stakan',
  liquid: 'Suyuq eritma muhiti',
  burner: 'Gorelka va alanga tizimi',
  thermometer: 'Raqamli laboratoriya termometri',
  stirrer: 'Shisha aralashtirgich tayoqcha',
  crystals: 'Tuz kristallari va eriyotgan ionlar',
  precipitate: 'Kimyoviy cho‘kma qatlami',
  bubbles: 'Gaz pufakchalari va bug‘ oqimi',
  stand: 'Shtativ va keramika to‘rli uchoyoq',
  scoop: 'Reaktiv qoshig‘i (Shpatel)',
  vapor: 'Bug‘ va kondensatsiya buluti',
  spill: 'Toshib yerga to‘kilgan suv ko‘lmagi',
};

function terrainHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const padBlend = THREE.MathUtils.smoothstep(dist, 4.5, 13.0);

  // Scenic hillside rising behind (-Z, -X) and sloping gently down into a misty valley (+Z, +X)
  const rawSlope = -z * 0.25 - x * 0.14;
  const contouredSlope =
    rawSlope >= 0
      ? rawSlope * 0.96 + Math.pow(Math.min(rawSlope, 18), 1.1) * 0.16
      : Math.max(-4.2, rawSlope * 0.48);

  // Natural rolling ridges and distant foothills around the perimeter
  const undulation =
    Math.sin(x * 0.085 + 0.5) * Math.cos(z * 0.085 - 0.3) * 1.35 +
    Math.sin(x * 0.19 - z * 0.16) * 0.48;
  const outerRidge = THREE.MathUtils.smoothstep(dist, 42, 76) * (3.2 + Math.sin(x * 0.12 + z * 0.09) * 2.4);

  return -1.355 + padBlend * (contouredSlope + undulation + outerRidge);
}

// Reusable module-scope math objects (Zero GC in render loop)
const _dummy = new THREE.Object3D();
const _targetLiquidColor = new THREE.Color();
const _targetFlameColor = new THREE.Color();
const _targetPrecipColor = new THREE.Color();
const _targetBurstColor = new THREE.Color();
const _targetPlumeColor = new THREE.Color();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _fpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

export const Lab3DScene: React.FC<Lab3DSceneProps> = ({
  addedReagents,
  temperatureC,
  targetTempC,
  heatLevel,
  isStirring,
  simSummary,
  physics,
  cameraPreset,
  cameraNonce,
  pourEvent,
  selectedPartKey,
  playMode,
  shiftLockEnabled = false,
  shiftLockNonce = 0,
  onShiftLockChange,
  onPartClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [contextLost, setContextLost] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);

  // Mutable ref synced with latest React props so WebGL never tears down on UI updates
  const stateRef = useRef({
    addedReagents,
    temperatureC,
    targetTempC,
    heatLevel,
    isStirring,
    simSummary,
    physics,
    playMode,
    shiftLockEnabled,
    onPartClick,
    onShiftLockChange,
  });
  stateRef.current = {
    addedReagents,
    temperatureC,
    targetTempC,
    heatLevel,
    isStirring,
    simSummary,
    physics,
    playMode,
    shiftLockEnabled,
    onPartClick,
    onShiftLockChange,
  };

  const fpPlayerRef = useRef({
    x: 0,
    y: 2.55,
    z: 5.5,
    yaw: 0,
    pitch: -0.05,
    vy: 0,
    onGround: true,
  });

  const cameraGoalRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(4.2, 3.6, 5.4),
    target: new THREE.Vector3(0, 2.0, 0),
  });

  const pourAnimRef = useRef<{ active: boolean; progress: number; color: THREE.Color; isLiquid: boolean }>({
    active: false,
    progress: 0,
    color: new THREE.Color('#FFFFFF'),
    isLiquid: false,
  });

  const highlightPartRef = useRef<{ key: string | null; timer: number }>({
    key: null,
    timer: 0,
  });
  const clearKeysRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    clearKeysRef.current?.();
    if (playMode === 'first-person') {
      fpPlayerRef.current = {
        x: 0,
        y: 2.55,
        z: 5.5,
        yaw: 0,
        pitch: -0.05,
        vy: 0,
        onGround: true,
      };
      cameraGoalRef.current.active = false;
    } else {
      if (document.pointerLockElement && document.pointerLockElement === canvasRef.current) {
        document.exitPointerLock?.();
      }
      cameraGoalRef.current.pos.set(4.3, 3.6, 5.4);
      cameraGoalRef.current.target.set(0, 2.0, 0);
      cameraGoalRef.current.active = true;
    }
  }, [playMode]);

  useEffect(() => {
    if (playMode === 'first-person' && shiftLockEnabled && canvasRef.current) {
      try {
        const res = canvasRef.current.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Soft Shift Lock fallback remains active even if browser rejects Pointer Lock
      }
    } else if (document.pointerLockElement && document.pointerLockElement === canvasRef.current) {
      document.exitPointerLock?.();
    }
  }, [shiftLockEnabled, shiftLockNonce, playMode]);

  useEffect(() => {
    if (cameraPreset === 'default') {
      cameraGoalRef.current.pos.set(4.3, 3.6, 5.4);
      cameraGoalRef.current.target.set(0, 2.0, 0);
    } else if (cameraPreset === 'closeup') {
      cameraGoalRef.current.pos.set(2.3, 2.75, 2.95);
      cameraGoalRef.current.target.set(0, 2.25, 0);
    } else if (cameraPreset === 'top') {
      cameraGoalRef.current.pos.set(0.2, 6.2, 2.1);
      cameraGoalRef.current.target.set(0, 2.1, 0);
    } else if (cameraPreset === 'burner') {
      cameraGoalRef.current.pos.set(2.8, 1.5, 3.4);
      cameraGoalRef.current.target.set(0, 0.9, 0);
    }
    cameraGoalRef.current.active = true;
  }, [cameraPreset, cameraNonce]);

  useEffect(() => {
    if (!pourEvent) return;
    pourAnimRef.current.active = true;
    pourAnimRef.current.progress = 0;
    pourAnimRef.current.color.set(pourEvent.colorHex);
    pourAnimRef.current.isLiquid = pourEvent.isLiquid;
  }, [pourEvent]);

  useEffect(() => {
    if (selectedPartKey) {
      highlightPartRef.current.key = selectedPartKey;
      highlightPartRef.current.timer = 1.0;
    }
  }, [selectedPartKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8CA0B2');
    scene.fog = new THREE.FogExp2('#8CA0B2', 0.0112);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 180);
    camera.position.set(4.3, 3.6, 5.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    canvasRef.current = renderer.domElement;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Studio Environment Reflection (for borosilicate glass & steel reflections)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Cool Overcast Misty Hillside Lighting (no harsh sun glare, no GTA golden-hour light)
    const hemiLight = new THREE.HemisphereLight('#BDD1E3', '#2E3D29', 1.18);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#DFECF7', 1.45);
    keyLight.position.set(-9.5, 16.0, 9.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -9.5;
    keyLight.shadow.camera.right = 9.5;
    keyLight.shadow.camera.top = 9.5;
    keyLight.shadow.camera.bottom = -9.5;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#9BB9D6', 0.62);
    rimLight.position.set(11.0, 7.5, -10.0);
    scene.add(rimLight);

    const flamePointLight = new THREE.PointLight('#38BDF8', 0, 8, 2);
    flamePointLight.position.set(0, 1.38, 0);
    scene.add(flamePointLight);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2.0, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 16.5;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.addEventListener('start', () => {
      cameraGoalRef.current.active = false;
    });

    // Clickable meshes collection
    const clickables: THREE.Object3D[] = [];
    const partHighlightMaterials = new Map<string, THREE.MeshStandardMaterial[]>();
    const tagPart = (obj: THREE.Object3D, partKey: string) => {
      obj.userData.partKey = partKey;
      obj.traverse((child) => {
        child.userData.partKey = partKey;
        if ((child as THREE.Mesh).isMesh) {
          const mat = (child as THREE.Mesh).material;
          if (mat && !Array.isArray(mat) && 'emissive' in mat && !mat.userData?.isThermalEmissive) {
            const list = partHighlightMaterials.get(partKey) || [];
            if (!list.includes(mat as THREE.MeshStandardMaterial)) {
              list.push(mat as THREE.MeshStandardMaterial);
              partHighlightMaterials.set(partKey, list);
            }
          }
        }
      });
      clickables.push(obj);
    };

    // ---------------------------------------------------------
    // 0. MISTY OVERCAST HILLSIDE TERRAIN, STONE TERRACE, PINES & BOULDERS
    // ---------------------------------------------------------
    const skyDomeTex = createSkyDomeTexture();
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(125, 32, 24),
      new THREE.MeshBasicMaterial({ map: skyDomeTex, side: THREE.BackSide, depthWrite: false }),
    );
    scene.add(skyDome);

    const meadowTex = createMeadowGroundTexture(maxAniso);
    const meadowGeo = new THREE.PlaneGeometry(170, 170, 96, 96);
    meadowGeo.rotateX(-Math.PI / 2);
    const posAttr = meadowGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, terrainHeightAt(vx, vz));
    }
    meadowGeo.computeVertexNormals();
    const meadowMesh = new THREE.Mesh(
      meadowGeo,
      new THREE.MeshStandardMaterial({
        map: meadowTex,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    meadowMesh.receiveShadow = true;
    scene.add(meadowMesh);

    // Natural Slate-Stone Clearing Pad under the Lab Bench on the Hillside (y = -1.35)
    const rockTex = createHillsideRockTexture(maxAniso);
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockTex,
      roughness: 0.88,
      metalness: 0.06,
    });
    const clearingStonePad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.45, 4.75, 0.18, 40),
      rockMat,
    );
    clearingStonePad.position.set(0, -1.43, 0);
    clearingStonePad.receiveShadow = true;
    scene.add(clearingStonePad);

    // Natural Fieldstone Border & Scattered Hillside Boulders
    const BOULDER_COUNT = 54;
    const boulderInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.75, 1),
      rockMat,
      BOULDER_COUNT,
    );
    boulderInst.castShadow = !isSoftwareGl;
    boulderInst.receiveShadow = true;
    const boulderColor = new THREE.Color();
    let placedBoulders = 0;

    // Ring of retaining fieldstones along the uphill edge of the clearing
    for (let i = 0; i < 18 && placedBoulders < BOULDER_COUNT; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const rad = 4.65 + (i % 3) * 0.25;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad;
      const by = terrainHeightAt(bx, bz);
      const sx = 0.55 + (i % 4) * 0.14;
      const sy = 0.32 + (i % 3) * 0.1;
      const sz = 0.5 + ((i + 1) % 4) * 0.12;
      _dummy.position.set(bx, by + sy * 0.22, bz);
      _dummy.rotation.set(i * 0.4, ang, (i % 3) * 0.25);
      _dummy.scale.set(sx, sy, sz);
      _dummy.updateMatrix();
      boulderInst.setMatrixAt(placedBoulders, _dummy.matrix);
      boulderColor.setHSL(0.28, 0.08, 0.72 + (i % 4) * 0.06);
      boulderInst.setColorAt(placedBoulders, boulderColor);
      placedBoulders++;
    }

    // Larger hillside rock outcrops across the slope
    for (let i = 0; i < 90 && placedBoulders < BOULDER_COUNT; i++) {
      const ang = (i * 2.39996 + 0.7) % (Math.PI * 2);
      const dist = 7.5 + ((i * 13) % 34);
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      if (bz > 1.5 && Math.abs(bx) < 6.0 && dist < 13) continue; // keep camera foreground clear
      const by = terrainHeightAt(bx, bz);
      const s = 0.65 + ((i * 7) % 8) * 0.22;
      _dummy.position.set(bx, by + s * 0.28, bz);
      _dummy.rotation.set(i * 0.8, i * 1.4, (i % 5) * 0.3);
      _dummy.scale.set(s * 1.25, s * 0.72, s * 1.05);
      _dummy.updateMatrix();
      boulderInst.setMatrixAt(placedBoulders, _dummy.matrix);
      boulderColor.setHSL(0.26, 0.10, 0.65 + (i % 5) * 0.07);
      boulderInst.setColorAt(placedBoulders, boulderColor);
      placedBoulders++;
    }
    boulderInst.count = placedBoulders;
    boulderInst.instanceMatrix.needsUpdate = true;
    if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
    boulderInst.computeBoundingSphere();
    scene.add(boulderInst);

    // Composite 4-Part Alpine Pine / Spruce Trees along the Hillside
    const TREE_COUNT = 52;
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.11, 0.22, 2.0, 8),
      new THREE.MeshStandardMaterial({ color: '#423124', roughness: 0.94 }),
      TREE_COUNT,
    );
    const pineLowerInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.22, 2.0, 8),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.88 }),
      TREE_COUNT,
    );
    const pineMidInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.95, 1.75, 8),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.86 }),
      TREE_COUNT,
    );
    const pineTopInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.64, 1.45, 8),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.84 }),
      TREE_COUNT,
    );
    trunkInst.castShadow = !isSoftwareGl;
    pineLowerInst.castShadow = !isSoftwareGl;
    pineMidInst.castShadow = !isSoftwareGl;
    const treeColor = new THREE.Color();
    let placedTrees = 0;

    for (let i = 0; placedTrees < TREE_COUNT && i < 220; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const dist = 8.4 + ((i * 17) % 36);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      // Keep default camera sightline & immediate workspace open
      if (tz > 1.2 && Math.abs(tx) < 7.2 && dist < 16) continue;

      const groundY = terrainHeightAt(tx, tz);
      const sc = 0.84 + ((i * 11) % 7) * 0.14;

      _dummy.position.set(tx, groundY + 0.95 * sc, tz);
      _dummy.rotation.set(0, i * 0.7, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      trunkInst.setMatrixAt(placedTrees, _dummy.matrix);

      _dummy.position.set(tx, groundY + 2.25 * sc, tz);
      _dummy.rotation.set(0, i * 0.7 + 0.2, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      pineLowerInst.setMatrixAt(placedTrees, _dummy.matrix);

      _dummy.position.set(tx, groundY + 3.35 * sc, tz);
      _dummy.rotation.set(0, i * 0.7 + 0.6, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      pineMidInst.setMatrixAt(placedTrees, _dummy.matrix);

      _dummy.position.set(tx, groundY + 4.35 * sc, tz);
      _dummy.rotation.set(0, i * 0.7 + 1.0, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      pineTopInst.setMatrixAt(placedTrees, _dummy.matrix);

      treeColor.setHSL(0.32 + ((i * 5) % 6) * 0.012, 0.34, 0.21 + ((i * 3) % 4) * 0.024);
      pineLowerInst.setColorAt(placedTrees, treeColor);
      treeColor.offsetHSL(0.01, 0.02, 0.03);
      pineMidInst.setColorAt(placedTrees, treeColor);
      treeColor.offsetHSL(0.01, 0.02, 0.04);
      pineTopInst.setColorAt(placedTrees, treeColor);

      placedTrees++;
    }
    trunkInst.count = placedTrees;
    pineLowerInst.count = placedTrees;
    pineMidInst.count = placedTrees;
    pineTopInst.count = placedTrees;
    trunkInst.instanceMatrix.needsUpdate = true;
    pineLowerInst.instanceMatrix.needsUpdate = true;
    pineMidInst.instanceMatrix.needsUpdate = true;
    pineTopInst.instanceMatrix.needsUpdate = true;
    if (pineLowerInst.instanceColor) pineLowerInst.instanceColor.needsUpdate = true;
    if (pineMidInst.instanceColor) pineMidInst.instanceColor.needsUpdate = true;
    if (pineTopInst.instanceColor) pineTopInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    pineLowerInst.computeBoundingSphere();
    pineMidInst.computeBoundingSphere();
    pineTopInst.computeBoundingSphere();
    scene.add(trunkInst, pineLowerInst, pineMidInst, pineTopInst);

    // Wild Hillside Grass & Fern Clusters
    const GRASS_COUNT = 130;
    const grassInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.18, 0.52, 5),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.92 }),
      GRASS_COUNT,
    );
    let placedGrass = 0;
    const grassColor = new THREE.Color();
    for (let i = 0; placedGrass < GRASS_COUNT && i < 240; i++) {
      const ang = (i * 2.39996 + 1.3) % (Math.PI * 2);
      const dist = 5.4 + ((i * 11) % 30);
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      const gy = terrainHeightAt(gx, gz);
      const sc = 0.75 + ((i * 7) % 6) * 0.16;
      _dummy.position.set(gx, gy + 0.18 * sc, gz);
      _dummy.rotation.set(((i % 5) - 2) * 0.12, i * 0.9, ((i % 3) - 1) * 0.12);
      _dummy.scale.set(sc * 1.25, sc, sc * 1.25);
      _dummy.updateMatrix();
      grassInst.setMatrixAt(placedGrass, _dummy.matrix);
      grassColor.setHSL(0.28 + (i % 5) * 0.015, 0.34, 0.25 + (i % 4) * 0.035);
      grassInst.setColorAt(placedGrass, grassColor);
      placedGrass++;
    }
    grassInst.count = placedGrass;
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    scene.add(grassInst);

    // Subtle Drifting Cool Hillside Mist Motes
    const DUST_COUNT = 42;
    const dustInstanced = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.022, 0),
      new THREE.MeshBasicMaterial({
        color: '#DBEAFE',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
      DUST_COUNT,
    );
    dustInstanced.frustumCulled = false;
    const dustSeeds = Array.from({ length: DUST_COUNT }, (_, i) => ({
      x: -14 + ((i * 7.3) % 28),
      y: -0.4 + ((i * 1.9) % 5.5),
      z: -10 + ((i * 5.1) % 20),
      speed: 0.18 + (i % 5) * 0.06,
    }));
    scene.add(dustInstanced);

    // Animated Overcast Hillside Mist & Cloud Banks
    const SKY_CLOUD_COUNT = 18;
    const skyCloudInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1.6, 12, 10),
      new THREE.MeshStandardMaterial({
        color: '#CFDCE8',
        roughness: 0.96,
        metalness: 0,
        transparent: true,
        opacity: 0.68,
      }),
      SKY_CLOUD_COUNT,
    );
    const skyCloudSeeds = Array.from({ length: SKY_CLOUD_COUNT }, (_, i) => ({
      x: -48 + ((i * 6.2) % 96),
      y: 17.5 + (i % 4) * 1.8,
      z: -44 - (i % 5) * 7.0,
      sx: 2.3 + (i % 3) * 0.95,
      sy: 0.65 + (i % 2) * 0.25,
      speed: 0.18 + (i % 4) * 0.06,
    }));
    scene.add(skyCloudInst);

    // ---------------------------------------------------------
    // 1. WEATHERED STEEL & SLATE OUTDOOR LAB BENCH + CONTACT SHADOWS
    // ---------------------------------------------------------
    const benchTexture = createLabBenchTexture(maxAniso);
    const benchMat = new THREE.MeshStandardMaterial({
      map: benchTexture,
      roughness: 0.56,
      metalness: 0.26,
      envMapIntensity: 1.2,
    });
    const benchMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.55, 0.24, 56), benchMat);
    benchMesh.position.y = -0.12;
    benchMesh.castShadow = !isSoftwareGl;
    benchMesh.receiveShadow = true;
    scene.add(benchMesh);

    const benchRimMat = new THREE.MeshStandardMaterial({
      color: '#272C35',
      roughness: 0.42,
      metalness: 0.78,
    });
    const benchRim = new THREE.Mesh(new THREE.TorusGeometry(3.48, 0.075, 14, 56), benchRimMat);
    benchRim.rotation.x = Math.PI / 2;
    benchRim.position.y = -0.12;
    scene.add(benchRim);

    // 4 Heavy Steel Table Legs anchored squarely onto the concrete terrace at y = -1.35
    for (let i = 0; i < 4; i++) {
      const legAng = (i * Math.PI) / 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.16, 16), benchRimMat);
      leg.position.set(Math.cos(legAng) * 2.45, -0.78, Math.sin(legAng) * 2.45);
      leg.castShadow = !isSoftwareGl;
      scene.add(leg);
    }

    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 3.8),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.008;
    scene.add(shadowPlane);

    const groundShadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 7.6),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.62,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    groundShadowPlane.rotation.x = -Math.PI / 2;
    groundShadowPlane.position.y = -1.334;
    scene.add(groundShadowPlane);

    // ---------------------------------------------------------
    // 2. TRIPOD STAND & CERAMIC WIRE GAUZE (partKey: 'stand')
    // ---------------------------------------------------------
    const standGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#64748B',
      metalness: 0.85,
      roughness: 0.28,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      metalness: 0.6,
      roughness: 0.55,
    });

    // Top ring
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 16, 48), darkIronMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = 1.42;
    ringMesh.castShadow = true;
    standGroup.add(ringMesh);

    // 3 Tripod Legs
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3 + Math.PI / 6;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 1.54, 16), steelMat);
      leg.position.set(Math.cos(angle) * 1.04, 0.72, Math.sin(angle) * 1.04);
      leg.rotation.z = Math.cos(angle) * 0.16;
      leg.rotation.x = -Math.sin(angle) * 0.16;
      leg.castShadow = true;
      standGroup.add(leg);

      // Rubber foot pad
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.06, 16), darkIronMat);
      foot.position.set(Math.cos(angle) * 1.15, 0.03, Math.sin(angle) * 1.15);
      standGroup.add(foot);
    }

    // Wire gauze square + ceramic heat diffuser disc
    const gauzeFrame = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.03, 1.98), steelMat);
    gauzeFrame.position.y = 1.455;
    gauzeFrame.castShadow = true;
    gauzeFrame.receiveShadow = true;
    standGroup.add(gauzeFrame);

    const ceramicMat = new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.88,
      metalness: 0.08,
    });
    ceramicMat.userData.isThermalEmissive = true;
    const ceramicDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.76, 0.038, 32),
      ceramicMat,
    );
    ceramicDisc.position.y = 1.462;
    standGroup.add(ceramicDisc);

    // Vertical retort stand post behind beaker
    const retortBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.75), darkIronMat);
    retortBase.position.set(-1.62, 0.045, -0.35);
    retortBase.castShadow = true;
    standGroup.add(retortBase);

    const retortRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.7, 16), steelMat);
    retortRod.position.set(-1.62, 2.38, -0.35);
    retortRod.castShadow = true;
    standGroup.add(retortRod);

    const clampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 12), steelMat);
    clampArm.rotation.z = Math.PI / 2;
    clampArm.position.set(-0.88, 3.85, -0.15);
    standGroup.add(clampArm);

    const clampCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 16), darkIronMat);
    clampCollar.position.set(-1.62, 3.85, -0.35);
    standGroup.add(clampCollar);

    scene.add(standGroup);
    tagPart(standGroup, 'stand');

    // ---------------------------------------------------------
    // 3. BUNSEN BURNER & DYNAMIC 3D FLAME (partKey: 'burner')
    // ---------------------------------------------------------
    const burnerGroup = new THREE.Group();
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#D97706',
      metalness: 0.88,
      roughness: 0.24,
    });

    const burnerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 0.12, 32), darkIronMat);
    burnerBase.position.y = 0.06;
    burnerBase.castShadow = true;
    burnerGroup.add(burnerBase);

    const airCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.16, 24), brassMat);
    airCollar.position.y = 0.2;
    burnerGroup.add(airCollar);

    const gasInlet = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.38, 12), brassMat);
    gasInlet.rotation.z = Math.PI / 2;
    gasInlet.position.set(0.28, 0.14, 0);
    burnerGroup.add(gasInlet);

    const burnerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.72, 24), steelMat);
    burnerTube.position.y = 0.62;
    burnerTube.castShadow = true;
    burnerGroup.add(burnerTube);

    const nozzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.08, 24), brassMat);
    nozzleTip.position.y = 1.0;
    burnerGroup.add(nozzleTip);

    // Stronger Burner Hardware Tiers (Turbo Copper Crown & Plasma Induction Ring)
    const turboCollarMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      metalness: 0.9,
      roughness: 0.2,
    });
    const turboCollar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.045, 12, 28), turboCollarMat);
    turboCollar.rotation.x = Math.PI / 2;
    turboCollar.position.y = 0.96;
    turboCollar.visible = false;
    burnerGroup.add(turboCollar);

    const plasmaCoilMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 0.85,
      metalness: 0.85,
      roughness: 0.18,
    });
    const plasmaCoilRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.036, 12, 32), plasmaCoilMat);
    plasmaCoilRing.rotation.x = Math.PI / 2;
    plasmaCoilRing.position.y = 1.01;
    plasmaCoilRing.visible = false;
    burnerGroup.add(plasmaCoilRing);

    // Dual-layer + Plasma Core animated flame cones
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.56, 24), outerFlameMat);
    outerFlame.position.y = 1.28;
    outerFlame.visible = false;
    burnerGroup.add(outerFlame);

    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: '#E0F2FE',
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.3, 20), innerFlameMat);
    innerFlame.position.y = 1.18;
    innerFlame.visible = false;
    burnerGroup.add(innerFlame);

    const plasmaJetMat = new THREE.MeshBasicMaterial({
      color: '#C084FC',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const plasmaJet = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 24), plasmaJetMat);
    plasmaJet.position.y = 1.32;
    plasmaJet.visible = false;
    burnerGroup.add(plasmaJet);

    scene.add(burnerGroup);
    tagPart(burnerGroup, 'burner');

    // ---------------------------------------------------------
    // 4. SCALABLE BOROSILICATE GLASS BEAKER (250 / 500 / 1000 ml)
    // ---------------------------------------------------------
    const beakerGroup = new THREE.Group();
    beakerGroup.position.y = 1.48;

    const glassProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.84, 0.0),
      new THREE.Vector2(0.88, 0.08),
      new THREE.Vector2(0.88, 2.25),
      new THREE.Vector2(0.95, 2.38),
      new THREE.Vector2(0.91, 2.40),
      new THREE.Vector2(0.83, 2.25),
      new THREE.Vector2(0.83, 0.08),
      new THREE.Vector2(0.0, 0.08),
    ];
    const beakerGeo = new THREE.LatheGeometry(glassProfile, 48);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#E2E8F0',
      roughness: 0.07,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.9,
      transparent: true,
      opacity: isSoftwareGl ? 0.32 : 0.95,
      ior: 1.47,
      thickness: 0.25,
      clearcoat: 1.0,
      depthWrite: false,
    });
    glassMat.userData.isThermalEmissive = true;
    const beakerMesh = new THREE.Mesh(beakerGeo, glassMat);
    beakerMesh.renderOrder = 10;
    beakerGroup.add(beakerMesh);

    // Pre-built graduation markings for 250 ml, 500 ml, and 1000 ml (1 L)
    const scaleTex250 = createBeakerScaleTexture(maxAniso, 250);
    const scaleTex500 = createBeakerScaleTexture(maxAniso, 500);
    const scaleTex1000 = createBeakerScaleTexture(maxAniso, 1000);
    const scaleMat = new THREE.MeshBasicMaterial({
      map: scaleTex250,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const scaleCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.886, 0.886, 2.1, 48, 1, true),
      scaleMat,
    );
    scaleCylinder.position.y = 1.15;
    scaleCylinder.rotation.y = -Math.PI * 0.36;
    scaleCylinder.renderOrder = 12;
    beakerGroup.add(scaleCylinder);

    scene.add(beakerGroup);
    tagPart(beakerGroup, 'beaker');

    // ---------------------------------------------------------
    // 4b. CRACKED GLASS BASE, SHATTERED SHARDS, EXPOSED ICE & MOLTEN GLASS POOL
    // ---------------------------------------------------------
    const crackedGlassGroup = new THREE.Group();
    crackedGlassGroup.position.y = 1.48;
    crackedGlassGroup.visible = false;

    const brokenBaseGeo = new THREE.CylinderGeometry(0.86, 0.85, 0.24, 24, 1, false);
    const brokenBaseMesh = new THREE.Mesh(brokenBaseGeo, glassMat);
    brokenBaseMesh.position.y = 0.12;
    crackedGlassGroup.add(brokenBaseMesh);

    // Jagged broken wall teeth around rim
    const toothGeo = new THREE.ConeGeometry(0.14, 0.42, 4);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + (i % 2) * 0.12;
      const tooth = new THREE.Mesh(toothGeo, glassMat);
      tooth.position.set(Math.cos(ang) * 0.84, 0.30 + (i % 3) * 0.08, Math.sin(ang) * 0.84);
      tooth.rotation.set((i % 2 === 0 ? 0.18 : -0.14), ang, (i % 3 - 1) * 0.22);
      crackedGlassGroup.add(tooth);
    }

    const iceCoreMat = new THREE.MeshPhysicalMaterial({
      color: '#BAE6FD',
      roughness: 0.34,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
      ior: 1.31,
      clearcoat: 0.7,
    });
    const iceCoreMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.83, 0.81, 1.0, 20), iceCoreMat);
    iceCoreMesh.position.y = 0.56;
    iceCoreMesh.visible = false;
    crackedGlassGroup.add(iceCoreMesh);

    scene.add(crackedGlassGroup);
    tagPart(crackedGlassGroup, 'beaker');

    // Instanced shattered glass shards scattering onto bench & grass
    const MAX_SHARDS = 32;
    const shardInstanced = new THREE.InstancedMesh(
      new THREE.TetrahedronGeometry(0.11, 0),
      glassMat,
      MAX_SHARDS,
    );
    shardInstanced.frustumCulled = false;
    shardInstanced.visible = false;
    const shardSeeds = Array.from({ length: MAX_SHARDS }, (_, i) => {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const endR = i < 20 ? 1.15 + ((i * 13) % 18) * 0.11 : 3.6 + ((i * 7) % 10) * 0.14;
      const sx = Math.cos(angle) * endR;
      const sz = Math.sin(angle) * endR;
      const endY =
        i < 20
          ? 0.03
          : endR <= 4.35
            ? -1.32
            : terrainHeightAt(sx, sz) + 0.04;
      return {
        angle,
        startY: 1.9 + (i % 5) * 0.32,
        endR,
        endY,
        rotX: (i * 1.3) % 6.28,
        rotY: (i * 2.1) % 6.28,
        scale: 0.65 + (i % 6) * 0.18,
      };
    });
    scene.add(shardInstanced);
    tagPart(shardInstanced, 'beaker');

    // Molten borosilicate glass puddle + glowing drips (>= 1350 °C)
    const moltenGlassGroup = new THREE.Group();
    moltenGlassGroup.position.y = 1.485;
    moltenGlassGroup.visible = false;

    const moltenGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#F97316',
      emissive: '#EA580C',
      emissiveIntensity: 1.6,
      roughness: 0.14,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.92,
    });
    moltenGlassMat.userData.isThermalEmissive = true;
    const moltenPoolMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.24, 0.11, 32),
      moltenGlassMat,
    );
    moltenPoolMesh.position.y = 0.04;
    moltenGlassGroup.add(moltenPoolMesh);

    const moltenCenterDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 24, 16),
      moltenGlassMat,
    );
    moltenCenterDome.scale.set(1.0, 0.22, 1.0);
    moltenCenterDome.position.y = 0.06;
    moltenGlassGroup.add(moltenCenterDome);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.2;
      const drip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), moltenGlassMat);
      drip.scale.set(0.85, 2.2 + (i % 3) * 0.65, 0.85);
      drip.position.set(Math.cos(ang) * 1.02, -0.09 - (i % 3) * 0.05, Math.sin(ang) * 1.02);
      moltenGlassGroup.add(drip);
    }

    scene.add(moltenGlassGroup);
    tagPart(moltenGlassGroup, 'beaker');

    // ---------------------------------------------------------
    // 5. LIQUID SOLUTION VOLUME (partKey: 'liquid')
    // ---------------------------------------------------------
    const liquidGroup = new THREE.Group();
    liquidGroup.position.y = 1.56;

    const liquidMat = new THREE.MeshPhysicalMaterial({
      color: '#38BDF8',
      roughness: 0.1,
      metalness: 0.02,
      transparent: true,
      opacity: 0.38,
      clearcoat: 0.8,
      ior: 1.33,
      depthWrite: false,
    });
    const liquidBody = new THREE.Mesh(new THREE.CylinderGeometry(0.81, 0.81, 1.0, 40), liquidMat);
    liquidBody.position.y = 0.5;
    liquidBody.renderOrder = 4;
    liquidGroup.add(liquidBody);

    const meniscusMat = new THREE.MeshPhysicalMaterial({
      color: '#7DD3FC',
      roughness: 0.06,
      metalness: 0.05,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const meniscusDisc = new THREE.Mesh(new THREE.CircleGeometry(0.81, 40), meniscusMat);
    meniscusDisc.rotation.x = -Math.PI / 2;
    meniscusDisc.position.y = 1.002;
    meniscusDisc.renderOrder = 5;
    liquidGroup.add(meniscusDisc);

    scene.add(liquidGroup);
    tagPart(liquidGroup, 'liquid');

    // ---------------------------------------------------------
    // 6. CRYSTALS / DISSOLVING PARTICLES (partKey: 'crystals')
    // ---------------------------------------------------------
    const MAX_CRYSTALS = 140;
    const crystalGeo = new THREE.BoxGeometry(0.065, 0.065, 0.065);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.25,
      metalness: 0.1,
    });
    const crystalInstanced = new THREE.InstancedMesh(crystalGeo, crystalMat, MAX_CRYSTALS);
    crystalInstanced.frustumCulled = false;
    crystalInstanced.renderOrder = 3;
    const crystalSeeds = Array.from({ length: MAX_CRYSTALS }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      radius: 0.12 + ((i * 17) % 62) / 100,
      speed: 0.8 + ((i * 13) % 10) * 0.12,
      yOffset: ((i * 7) % 20) * 0.014,
      rotSpeed: 1 + ((i * 11) % 7) * 0.4,
    }));
    scene.add(crystalInstanced);
    tagPart(crystalInstanced, 'crystals');

    // ---------------------------------------------------------
    // 7. PRECIPITATE PARTICLES & SETTLED LAYER (partKey: 'precipitate')
    // ---------------------------------------------------------
    const MAX_PRECIP = 110;
    const precipMat = new THREE.MeshStandardMaterial({
      color: '#FACC15',
      roughness: 0.55,
      metalness: 0.25,
    });
    const precipInstanced = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.048, 0), precipMat, MAX_PRECIP);
    precipInstanced.frustumCulled = false;
    precipInstanced.visible = false;
    precipInstanced.renderOrder = 2;
    const precipSeeds = Array.from({ length: MAX_PRECIP }, (_, i) => ({
      angle: (i * 1.97) % (Math.PI * 2),
      radius: 0.08 + ((i * 19) % 68) / 100,
      phase: (i * 0.29) % 1.0,
    }));
    scene.add(precipInstanced);
    tagPart(precipInstanced, 'precipitate');

    // ---------------------------------------------------------
    // 8. GAS BUBBLES & RISING STEAM (partKey: 'bubbles')
    // ---------------------------------------------------------
    const MAX_BUBBLES = 110;
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: '#E0F2FE',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.65,
    });
    const bubbleInstanced = new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 10, 10), bubbleMat, MAX_BUBBLES);
    bubbleInstanced.frustumCulled = false;
    bubbleInstanced.visible = false;
    bubbleInstanced.renderOrder = 6;
    const bubbleSeeds = Array.from({ length: MAX_BUBBLES }, (_, i) => ({
      angle: (i * 2.13) % (Math.PI * 2),
      radius: 0.05 + ((i * 23) % 68) / 100,
      phase: (i * 0.13) % 1,
      speed: 0.65 + ((i * 9) % 10) * 0.09,
      scale: 0.55 + ((i * 5) % 8) * 0.12,
    }));
    scene.add(bubbleInstanced);
    tagPart(bubbleInstanced, 'bubbles');

    // ---------------------------------------------------------
    // 9. STIRRING ROD (partKey: 'stirrer')
    // ---------------------------------------------------------
    const stirrerGroup = new THREE.Group();
    const stirrerRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 2.75, 16),
      new THREE.MeshPhysicalMaterial({
        color: '#E0F2FE',
        roughness: 0.08,
        metalness: 0.05,
        transparent: true,
        opacity: 0.8,
        clearcoat: 1,
      }),
    );
    stirrerRod.position.set(0.24, 3.02, 0);
    stirrerRod.rotation.z = -0.14;
    stirrerGroup.add(stirrerRod);
    scene.add(stirrerGroup);
    tagPart(stirrerGroup, 'stirrer');

    // ---------------------------------------------------------
    // 10. DIGITAL THERMOMETER WITH LIVE LCD (partKey: 'thermometer')
    // ---------------------------------------------------------
    const thermoGroup = new THREE.Group();
    const probeRod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 2.55, 14), steelMat);
    probeRod.position.set(-0.48, 2.95, -0.15);
    thermoGroup.add(probeRod);

    const headHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.48, 0.12),
      new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.4, metalness: 0.3 }),
    );
    headHousing.position.set(-0.48, 4.35, -0.15);
    headHousing.rotation.y = 0.22;
    thermoGroup.add(headHousing);

    const { texture: lcdTex, update: updateThermometerLcd } = createThermometerScreenTexture(maxAniso);
    const lcdScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.40),
      new THREE.MeshBasicMaterial({ map: lcdTex }),
    );
    lcdScreen.position.set(0, 0, 0.064);
    headHousing.add(lcdScreen);

    scene.add(thermoGroup);
    tagPart(thermoGroup, 'thermometer');

    // ---------------------------------------------------------
    // 11. 3D POURING SCOOP & FALLING STREAM (partKey: 'scoop')
    // ---------------------------------------------------------
    const scoopGroup = new THREE.Group();
    const scoopHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.0, 12), steelMat);
    scoopHandle.rotation.z = Math.PI / 2;
    scoopHandle.position.set(0.5, 0, 0);
    scoopGroup.add(scoopHandle);

    const scoopBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.10, 0.11, 16),
      steelMat,
    );
    scoopBowl.position.set(-0.05, 0.02, 0);
    scoopGroup.add(scoopBowl);

    scoopGroup.position.set(1.1, 4.65, 0);
    scoopGroup.visible = false;
    scene.add(scoopGroup);
    tagPart(scoopGroup, 'scoop');

    const MAX_FALLING = 32;
    const fallingMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.3 });
    const fallingInstanced = new THREE.InstancedMesh(new THREE.BoxGeometry(0.048, 0.048, 0.048), fallingMat, MAX_FALLING);
    fallingInstanced.frustumCulled = false;
    fallingInstanced.visible = false;
    scene.add(fallingInstanced);

    // ---------------------------------------------------------
    // 12. THERMAL SPARKS & CRYOGENIC FROST MOTES
    // ---------------------------------------------------------
    const MAX_THERMAL_MOTES = 56;
    const thermalMoteMat = new THREE.MeshBasicMaterial({
      color: '#FBBF24',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const thermalMotesInstanced = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.026, 0),
      thermalMoteMat,
      MAX_THERMAL_MOTES,
    );
    thermalMotesInstanced.frustumCulled = false;
    thermalMotesInstanced.visible = false;
    const thermalSeeds = Array.from({ length: MAX_THERMAL_MOTES }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      radius: 0.42 + ((i * 19) % 72) / 100,
      phase: (i * 0.17) % 1,
      speed: 0.35 + ((i * 11) % 10) * 0.06,
      scale: 0.65 + ((i * 7) % 8) * 0.12,
    }));
    scene.add(thermalMotesInstanced);

    // ---------------------------------------------------------
    // 13. OVERHEAD VAPOR / CONDENSATION CLOUD (partKey: 'vapor')
    // ---------------------------------------------------------
    const MAX_VAPOR = 46;
    const vaporMat = new THREE.MeshStandardMaterial({
      color: '#E0F2FE',
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const vaporCloudInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 12, 12),
      vaporMat,
      MAX_VAPOR,
    );
    vaporCloudInstanced.frustumCulled = false;
    vaporCloudInstanced.visible = false;
    vaporCloudInstanced.renderOrder = 14;
    const vaporSeeds = Array.from({ length: MAX_VAPOR }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      radius: 0.12 + ((i * 29) % 105) / 100,
      yLayer: ((i * 13) % 100) / 100,
      scale: 0.55 + ((i * 17) % 10) * 0.085,
      speed: 0.25 + ((i * 7) % 8) * 0.05,
    }));
    scene.add(vaporCloudInstanced);
    tagPart(vaporCloudInstanced, 'vapor');

    // ---------------------------------------------------------
    // 14. CONDENSATION RAIN DROPLETS FALLING INTO BEAKER
    // ---------------------------------------------------------
    const MAX_RAIN = 56;
    const rainMat = new THREE.MeshPhysicalMaterial({
      color: '#7DD3FC',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
      clearcoat: 1.0,
    });
    const rainInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.028, 8, 8),
      rainMat,
      MAX_RAIN,
    );
    rainInstanced.frustumCulled = false;
    rainInstanced.visible = false;
    rainInstanced.renderOrder = 8;
    const rainSeeds = Array.from({ length: MAX_RAIN }, (_, i) => ({
      angle: (i * 2.17) % (Math.PI * 2),
      radius: 0.06 + ((i * 19) % 58) / 100,
      phase: (i * 0.19) % 1,
      speed: 1.05 + ((i * 11) % 7) * 0.14,
    }));
    scene.add(rainInstanced);

    // ---------------------------------------------------------
    // 15. BEAKER OVERFLOW STREAMS & BENCH SPILL PUDDLE (partKey: 'spill')
    // ---------------------------------------------------------
    const MAX_OVERFLOW = 44;
    const overflowMat = new THREE.MeshPhysicalMaterial({
      color: '#38BDF8',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
    });
    const overflowInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.038, 10, 10),
      overflowMat,
      MAX_OVERFLOW,
    );
    overflowInstanced.frustumCulled = false;
    overflowInstanced.visible = false;
    overflowInstanced.renderOrder = 11;
    const overflowSeeds = Array.from({ length: MAX_OVERFLOW }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      phase: (i * 0.23) % 1,
      speed: 0.75 + ((i * 7) % 6) * 0.1,
    }));
    scene.add(overflowInstanced);

    const spillPuddleMat = new THREE.MeshPhysicalMaterial({
      color: '#38BDF8',
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.74,
      clearcoat: 1.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    const spillPuddleMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 1.04, 0.018, 48),
      spillPuddleMat,
    );
    spillPuddleMesh.position.y = 0.014;
    spillPuddleMesh.visible = false;
    spillPuddleMesh.renderOrder = 2;
    scene.add(spillPuddleMesh);
    tagPart(spillPuddleMesh, 'spill');

    // Ground-level water spill pool cleanly bounded inside the stone clearing pad
    const groundPuddleMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.15, 0.022, 48),
      spillPuddleMat,
    );
    groundPuddleMesh.position.set(0.2, -1.328, 0.2);
    groundPuddleMesh.visible = false;
    groundPuddleMesh.renderOrder = 3;
    scene.add(groundPuddleMesh);
    tagPart(groundPuddleMesh, 'spill');

    // ---------------------------------------------------------
    // 16. VIGOROUS REACTION BURSTS, FOAM/CRYO PLUMES, FLARE & HAZARD RING
    // ---------------------------------------------------------
    const reactionFlashLight = new THREE.PointLight('#FBBF24', 0, 13, 2);
    reactionFlashLight.position.set(0, 3.2, 0);
    scene.add(reactionFlashLight);

    const MAX_BURST = 64;
    const burstMat = new THREE.MeshBasicMaterial({
      color: '#FBBF24',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const burstInstanced = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.055, 0),
      burstMat,
      MAX_BURST,
    );
    burstInstanced.frustumCulled = false;
    burstInstanced.visible = false;
    burstInstanced.renderOrder = 15;
    const burstSeeds = Array.from({ length: MAX_BURST }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      radialVel: 0.24 + ((i * 17) % 10) * 0.085,
      upVel: 1.85 + ((i * 13) % 12) * 0.24,
      phase: (i * 0.143) % 1,
      speed: 1.05 + ((i * 7) % 9) * 0.14,
      scale: 0.65 + ((i * 5) % 8) * 0.12,
    }));
    scene.add(burstInstanced);

    const MAX_PLUME = 38;
    const plumeMat = new THREE.MeshStandardMaterial({
      color: '#FDE68A',
      roughness: 0.88,
      metalness: 0.02,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const reactionPlumeInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.24, 12, 12),
      plumeMat,
      MAX_PLUME,
    );
    reactionPlumeInstanced.frustumCulled = false;
    reactionPlumeInstanced.visible = false;
    reactionPlumeInstanced.renderOrder = 13;
    const plumeSeeds = Array.from({ length: MAX_PLUME }, (_, i) => ({
      angle: (i * 2.39996) % (Math.PI * 2),
      radius: 0.1 + ((i * 19) % 62) / 100,
      phase: (i * 0.17) % 1,
      speed: 0.45 + ((i * 11) % 8) * 0.07,
      scale: 0.55 + ((i * 7) % 9) * 0.1,
    }));
    scene.add(reactionPlumeInstanced);

    const reactionFlareMat = new THREE.MeshBasicMaterial({
      color: '#FB923C',
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const reactionFlareMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.56, 1.55, 24, 1, true),
      reactionFlareMat,
    );
    reactionFlareMesh.visible = false;
    reactionFlareMesh.renderOrder = 14;
    scene.add(reactionFlareMesh);

    const hazardBeaconMat = new THREE.MeshBasicMaterial({
      color: '#F97316',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const hazardBeaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.028, 12, 48),
      hazardBeaconMat,
    );
    hazardBeaconRing.rotation.x = Math.PI / 2;
    hazardBeaconRing.visible = false;
    hazardBeaconRing.renderOrder = 16;
    scene.add(hazardBeaconRing);

    // Pre-compile shaders on hardware GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ---------------------------------------------------------
    // RAYCASTING + FIRST-PERSON CONTROLS (WASD, JUMP, SHIFT LOCK, POINTER LOCK)
    // ---------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastMousePos = { x: 0, y: 0 };
    let hasLastShiftMouse = false;
    let isFpDragging = false;
    let wasPointerLocked = false;
    let lastHoverTime = 0;
    const keysDown = new Set<string>();
    clearKeysRef.current = () => {
      keysDown.clear();
      isFpDragging = false;
      hasLastShiftMouse = false;
    };

    const getHitPartFromNdc = (ndcX: number, ndcY: number): string | null => {
      pointer.set(ndcX, ndcY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, true);
      for (const hit of hits) {
        if (!hit.object.visible) continue;
        const partKey = hit.object.userData.partKey as string | undefined;
        if (partKey) return partKey;
      }
      return null;
    };

    const getHitPart = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      return getHitPartFromNdc(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      if (stateRef.current.playMode === 'first-person') {
        if (
          e.code === 'Space' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight'
        ) {
          e.preventDefault();
        }
      }
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        if (stateRef.current.playMode === 'first-person') {
          e.preventDefault();
          hasLastShiftMouse = false;
          stateRef.current.onShiftLockChange?.(!stateRef.current.shiftLockEnabled);
          return;
        }
      }
      keysDown.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
    };
    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        keysDown.clear();
      }
    };
    const onWindowBlur = () => {
      keysDown.clear();
      isFpDragging = false;
      hasLastShiftMouse = false;
    };
    const onPointerLeave = () => {
      hasLastShiftMouse = false;
    };
    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === renderer.domElement;
      setIsPointerLocked(locked);
      hasLastShiftMouse = false;
      if (wasPointerLocked && !locked && stateRef.current.shiftLockEnabled) {
        stateRef.current.onShiftLockChange?.(false);
      }
      wasPointerLocked = locked;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0) {
        pointerDownPos = { x: e.clientX, y: e.clientY };
        lastMousePos = { x: e.clientX, y: e.clientY };
        if (
          stateRef.current.playMode === 'first-person' &&
          document.pointerLockElement !== renderer.domElement
        ) {
          if (stateRef.current.shiftLockEnabled) {
            try {
              const res = renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
              if (res && typeof res.catch === 'function') {
                res.catch(() => {});
              }
            } catch {
              // Ignore browser rejection
            }
          } else {
            isFpDragging = true;
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      isFpDragging = false;
      if (e.button !== 0) return;

      if (
        stateRef.current.playMode === 'first-person' &&
        (document.pointerLockElement === renderer.domElement || stateRef.current.shiftLockEnabled)
      ) {
        const dx = e.clientX - pointerDownPos.x;
        const dy = e.clientY - pointerDownPos.y;
        if (document.pointerLockElement !== renderer.domElement && Math.hypot(dx, dy) > 8) return;
        const partKey = getHitPartFromNdc(0, 0);
        if (partKey) {
          highlightPartRef.current = { key: partKey, timer: 1.0 };
          stateRef.current.onPartClick(partKey);
        }
        return;
      }

      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return;

      const partKey = getHitPart(e.clientX, e.clientY);
      if (partKey) {
        highlightPartRef.current = { key: partKey, timer: 1.0 };
        stateRef.current.onPartClick(partKey);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stateRef.current.playMode === 'first-person') {
        if (document.pointerLockElement === renderer.domElement) {
          const fp = fpPlayerRef.current;
          fp.yaw -= e.movementX * 0.0022;
          fp.pitch = THREE.MathUtils.clamp(fp.pitch - e.movementY * 0.0022, -1.35, 1.35);

          const now = performance.now();
          if (now - lastHoverTime >= 60) {
            lastHoverTime = now;
            const partKey = getHitPartFromNdc(0, 0);
            setHoveredPart(partKey);
            const rect = renderer.domElement.getBoundingClientRect();
            setHoverPos({ x: rect.width / 2, y: rect.height / 2 - 20 });
          }
          return;
        }

        if (stateRef.current.shiftLockEnabled) {
          if (!hasLastShiftMouse) {
            lastMousePos = { x: e.clientX, y: e.clientY };
            hasLastShiftMouse = true;
            return;
          }
          const dx = e.clientX - lastMousePos.x;
          const dy = e.clientY - lastMousePos.y;
          lastMousePos = { x: e.clientX, y: e.clientY };
          const fp = fpPlayerRef.current;
          fp.yaw -= dx * 0.0052;
          fp.pitch = THREE.MathUtils.clamp(fp.pitch - dy * 0.0052, -1.35, 1.35);
          renderer.domElement.style.cursor = 'crosshair';

          const now = performance.now();
          if (now - lastHoverTime >= 60) {
            lastHoverTime = now;
            const partKey = getHitPartFromNdc(0, 0);
            setHoveredPart(partKey);
            const rect = renderer.domElement.getBoundingClientRect();
            setHoverPos({ x: rect.width / 2, y: rect.height / 2 - 20 });
          }
          return;
        }

        hasLastShiftMouse = false;
        if (isFpDragging) {
          const dx = e.clientX - lastMousePos.x;
          const dy = e.clientY - lastMousePos.y;
          lastMousePos = { x: e.clientX, y: e.clientY };
          const fp = fpPlayerRef.current;
          fp.yaw -= dx * 0.0045;
          fp.pitch = THREE.MathUtils.clamp(fp.pitch - dy * 0.0045, -1.35, 1.35);
          renderer.domElement.style.cursor = 'grabbing';
          return;
        }
      }

      const now = performance.now();
      if (now - lastHoverTime < 45) return;
      lastHoverTime = now;

      const partKey = getHitPart(e.clientX, e.clientY);
      setHoveredPart(partKey);
      if (partKey) {
        const rect = renderer.domElement.getBoundingClientRect();
        setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        renderer.domElement.style.cursor = 'pointer';
      } else {
        renderer.domElement.style.cursor =
          stateRef.current.playMode === 'first-person' ? 'crosshair' : 'grab';
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // ---------------------------------------------------------
    // ANIMATION LOOP (Delta-based + Software WebGL Paced)
    // ---------------------------------------------------------
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let stirAngle = 0;
    let liquidHeightCurrent = 0.89;
    let puddleScaleCurrent = 0.5;
    let beakerScaleRCurrent = 1.0;
    let beakerScaleHCurrent = 1.0;
    let appliedCapacityMl: number = 250;
    let crackAnimProgress = 0;
    let meltAnimProgress = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      const {
        addedReagents: reagents,
        temperatureC: tempC,
        targetTempC: goalTempC,
        heatLevel: heat,
        isStirring: stirring,
        simSummary: summary,
        physics: phys,
        playMode: activePlayMode,
      } = stateRef.current;

      // 0. Drifting overcast hillside cloud banks & cool mist motes
      for (let i = 0; i < SKY_CLOUD_COUNT; i++) {
        const cs = skyCloudSeeds[i];
        const xLoop = ((cs.x + elapsed * cs.speed + 48) % 96) - 48;
        _dummy.position.set(xLoop, cs.y + Math.sin(elapsed * 0.3 + i) * 0.25, cs.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(cs.sx, cs.sy, cs.sx * 0.72);
        _dummy.updateMatrix();
        skyCloudInst.setMatrixAt(i, _dummy.matrix);
      }
      skyCloudInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < DUST_COUNT; i++) {
        const ds = dustSeeds[i];
        const dx = ((ds.x + elapsed * ds.speed + 14) % 28) - 14;
        const dy = ds.y + Math.sin(elapsed * 0.65 + i) * 0.22;
        _dummy.position.set(dx, dy, ds.z);
        _dummy.rotation.set(elapsed * 0.5, i, 0);
        _dummy.scale.setScalar(0.8 + Math.sin(elapsed + i) * 0.35);
        _dummy.updateMatrix();
        dustInstanced.setMatrixAt(i, _dummy.matrix);
      }
      dustInstanced.instanceMatrix.needsUpdate = true;

      // 1. Camera Update (Orbit Preset Mode vs First-Person Player Mode)
      if (activePlayMode === 'first-person') {
        controls.enabled = false;
        const fp = fpPlayerRef.current;

        const fwdX = -Math.sin(fp.yaw);
        const fwdZ = -Math.cos(fp.yaw);
        const rightX = Math.cos(fp.yaw);
        const rightZ = -Math.sin(fp.yaw);

        let moveForward = 0;
        let moveRight = 0;
        if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveForward += 1;
        if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveForward -= 1;
        if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) moveRight += 1;
        if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) moveRight -= 1;

        if (moveForward !== 0 || moveRight !== 0) {
          const len = Math.hypot(moveForward, moveRight);
          const nf = moveForward / len;
          const nr = moveRight / len;
          const speed = keysDown.has('ControlLeft') || keysDown.has('ControlRight') ? 8.2 : 5.2;
          fp.x += (fwdX * nf + rightX * nr) * speed * delta;
          fp.z += (fwdZ * nf + rightZ * nr) * speed * delta;
        }

        // Smooth circular collision around outdoor bench & walkable hillside perimeter
        const radialDist = Math.hypot(fp.x, fp.z);
        if (radialDist < 3.85) {
          const nx = radialDist > 0.001 ? fp.x / radialDist : 0;
          const nz = radialDist > 0.001 ? fp.z / radialDist : 1;
          fp.x = nx * 3.85;
          fp.z = nz * 3.85;
        } else if (radialDist > 42) {
          fp.x *= 42 / radialDist;
          fp.z *= 42 / radialDist;
        }

        // Terrain height grounding + jump physics
        const groundEyeY = terrainHeightAt(fp.x, fp.z) + 3.90;
        if (keysDown.has('Space') && fp.onGround) {
          fp.vy = 5.6;
          fp.onGround = false;
        }
        fp.vy -= 14.5 * delta;
        fp.y += fp.vy * delta;
        if (fp.y <= groundEyeY) {
          fp.y = groundEyeY;
          fp.vy = 0;
          fp.onGround = true;
        }

        camera.position.set(fp.x, fp.y, fp.z);
        _fpEuler.set(fp.pitch, fp.yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(_fpEuler);
      } else {
        controls.enabled = true;
        if (cameraGoalRef.current.active) {
          _camGoalPos.copy(cameraGoalRef.current.pos);
          _camGoalTarget.copy(cameraGoalRef.current.target);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 5.5, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 5.5, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 5.5, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 5.5, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 5.5, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 5.5, delta);
          if (camera.position.distanceTo(_camGoalPos) < 0.03) {
            cameraGoalRef.current.active = false;
          }
        }
        controls.update();
      }

      // 1b. Dynamic Beaker Capacity Scaling + Ice-Crack / Extreme-Heat Melt Visuals
      const targetScaleR = phys.beakerCapacityMl === 1000 ? 1.30 : phys.beakerCapacityMl === 500 ? 1.15 : 1.0;
      const targetScaleH = phys.beakerCapacityMl === 1000 ? 1.32 : phys.beakerCapacityMl === 500 ? 1.16 : 1.0;
      beakerScaleRCurrent = THREE.MathUtils.damp(beakerScaleRCurrent, targetScaleR, 6.0, delta);
      beakerScaleHCurrent = THREE.MathUtils.damp(beakerScaleHCurrent, targetScaleH, 6.0, delta);

      const supportScale = Math.max(1.0, beakerScaleRCurrent * 0.96);
      gauzeFrame.scale.set(supportScale, 1, supportScale);
      ceramicDisc.scale.set(supportScale, 1, supportScale);
      ringMesh.scale.set(supportScale, supportScale, 1);

      const heightOffset = (beakerScaleHCurrent - 1.0) * 1.45;
      thermoGroup.position.y = heightOffset * 0.72;
      stirrerGroup.position.y = heightOffset * 0.65;

      if (appliedCapacityMl !== phys.beakerCapacityMl) {
        appliedCapacityMl = phys.beakerCapacityMl;
        scaleMat.map =
          phys.beakerCapacityMl === 1000
            ? scaleTex1000
            : phys.beakerCapacityMl === 500
              ? scaleTex500
              : scaleTex250;
        scaleMat.needsUpdate = true;
      }

      if (phys.beakerStatus === 'intact') {
        crackAnimProgress = 0;
        meltAnimProgress = 0;
        beakerGroup.visible = true;
        crackedGlassGroup.visible = false;
        shardInstanced.visible = false;
        moltenGlassGroup.visible = false;
        beakerGroup.scale.set(beakerScaleRCurrent, beakerScaleHCurrent, beakerScaleRCurrent);

        // Glass softens and glows hot orange as temp approaches 1350 °C
        if (tempC >= 700) {
          const glowT = Math.min(1, (tempC - 700) / 650);
          glassMat.emissive.setRGB(glowT * 0.92, glowT * 0.28, glowT * 0.04);
          glassMat.emissiveIntensity = 0.5 + glowT * 1.4;
        } else {
          glassMat.emissive.setRGB(0, 0, 0);
          glassMat.emissiveIntensity = 0;
        }
      } else if (phys.beakerStatus === 'cracked') {
        meltAnimProgress = 0;
        crackAnimProgress = Math.min(1, crackAnimProgress + delta * 1.7);
        beakerGroup.visible = false;
        moltenGlassGroup.visible = false;
        crackedGlassGroup.visible = true;
        crackedGlassGroup.scale.set(beakerScaleRCurrent, beakerScaleHCurrent, beakerScaleRCurrent);
        glassMat.emissive.setRGB(0, 0, 0);
        glassMat.emissiveIntensity = 0;

        // Exposed ice column when frozen inside broken base
        if (summary.isFrozen && phys.beakerLiquidMl > 1) {
          iceCoreMesh.visible = true;
          const iceH = Math.min(2.25, 0.2 + (phys.beakerLiquidMl * 1.09 / phys.maxBeakerMl) * 1.95);
          iceCoreMesh.scale.set(1.03, iceH, 1.03);
          iceCoreMesh.position.y = 0.08 + iceH * 0.5;
        } else {
          iceCoreMesh.visible = false;
        }

        // Scatter glass shards onto bench and grass
        shardInstanced.visible = true;
        const fallT = 1 - Math.pow(1 - crackAnimProgress, 2.2);
        for (let i = 0; i < MAX_SHARDS; i++) {
          const s = shardSeeds[i];
          const r = THREE.MathUtils.lerp(0.86 * beakerScaleRCurrent, s.endR, fallT);
          const y = THREE.MathUtils.lerp(s.startY, s.endY, fallT * fallT);
          _dummy.position.set(Math.cos(s.angle) * r, y, Math.sin(s.angle) * r);
          _dummy.rotation.set(s.rotX + (1 - fallT) * 4, s.rotY + fallT * 2, s.angle);
          _dummy.scale.setScalar(s.scale);
          _dummy.updateMatrix();
          shardInstanced.setMatrixAt(i, _dummy.matrix);
        }
        shardInstanced.instanceMatrix.needsUpdate = true;
      } else {
        // phys.beakerStatus === 'melted'
        crackAnimProgress = 0;
        meltAnimProgress = Math.min(1, meltAnimProgress + delta * 0.75);
        crackedGlassGroup.visible = false;
        shardInstanced.visible = false;

        // Slump intact beaker down into molten pool during first 70% of melt
        if (meltAnimProgress < 0.85) {
          beakerGroup.visible = true;
          const slumpT = Math.min(1, meltAnimProgress / 0.85);
          beakerGroup.scale.set(
            beakerScaleRCurrent * (1 + slumpT * 0.42),
            beakerScaleHCurrent * Math.max(0.05, 1 - slumpT * 0.95),
            beakerScaleRCurrent * (1 + slumpT * 0.42),
          );
          glassMat.emissive.setRGB(0.98, 0.38, 0.06);
          glassMat.emissiveIntensity = 1.9;
        } else {
          beakerGroup.visible = false;
        }

        moltenGlassGroup.visible = true;
        const poolGrow = Math.min(1, meltAnimProgress * 1.4);
        moltenGlassGroup.scale.set(
          beakerScaleRCurrent * (0.65 + poolGrow * 0.55),
          0.7 + poolGrow * 0.35,
          beakerScaleRCurrent * (0.65 + poolGrow * 0.55),
        );
        const heatGlow = THREE.MathUtils.clamp((tempC - 450) / 1600, 0.04, 1.0);
        moltenGlassMat.color.setRGB(0.18 + heatGlow * 0.8, 0.1 + heatGlow * 0.36, 0.08);
        moltenGlassMat.emissive.setRGB(heatGlow * 0.98, heatGlow * 0.34, heatGlow * 0.04);
        moltenGlassMat.emissiveIntensity = heatGlow * 2.2;
      }

      // 2. Liquid / Expanding Ice height & color interpolation
      const maxVisualHeight = 2.09 * beakerScaleHCurrent;
      const iceExpandMult = summary.isFrozen ? 1.09 : 1.0;
      const targetHeight =
        phys.beakerLiquidMl <= 0.1 || phys.beakerStatus !== 'intact'
          ? 0.0
          : Math.min(
              maxVisualHeight + 0.14,
              0.05 +
                (phys.beakerLiquidMl / phys.maxBeakerMl) * maxVisualHeight * iceExpandMult +
                Math.min(0.08, summary.totalSoluteGrams * 0.0018),
            );
      liquidHeightCurrent = THREE.MathUtils.damp(liquidHeightCurrent, targetHeight, 4.5, delta);

      liquidGroup.visible = phys.beakerStatus === 'intact' && liquidHeightCurrent > 0.03;
      if (liquidGroup.visible) {
        const radialIceExpand = summary.isFrozen ? 1.022 : 1.0;
        liquidBody.scale.set(beakerScaleRCurrent * radialIceExpand, liquidHeightCurrent, beakerScaleRCurrent * radialIceExpand);
        liquidBody.position.y = liquidHeightCurrent * 0.5;
        meniscusDisc.scale.set(beakerScaleRCurrent * radialIceExpand, beakerScaleRCurrent * radialIceExpand, 1);
        const isRaining = phys.phase === 'condensing' || phys.phase === 'overflowing';
        const waveAmp = summary.isFrozen ? 0 : stirring || summary.isBoiling || isRaining ? 0.017 : 0.003;
        meniscusDisc.position.y =
          liquidHeightCurrent + 0.004 + Math.sin(elapsed * (stirring || isRaining ? 9 : 2.5)) * waveAmp;

        _targetLiquidColor.set(summary.reaction.liquidColorHex);
        liquidMat.color.lerp(_targetLiquidColor, Math.min(1, delta * 3.5));
        liquidMat.roughness = summary.isFrozen ? 0.42 : 0.1;
        liquidMat.opacity = THREE.MathUtils.damp(
          liquidMat.opacity,
          summary.isFrozen ? Math.max(0.84, summary.reaction.liquidOpacity) : summary.reaction.liquidOpacity,
          3.5,
          delta,
        );
        meniscusMat.color.copy(liquidMat.color).offsetHSL(0, 0, 0.1);
      }

      // 3. 3-Tier Burner Hardware & Flame (-270 °C cryogenic aura vs 25..4000 °C flame)
      turboCollar.visible = phys.burnerTier === 'turbo' || phys.burnerTier === 'plasma';
      plasmaCoilRing.visible = phys.burnerTier === 'plasma';
      const tierFlameBoost = phys.burnerTier === 'plasma' ? 1.48 : phys.burnerTier === 'turbo' ? 1.24 : 1.0;

      if (goalTempC > 26 || heat > 0) {
        outerFlame.visible = true;
        innerFlame.visible = true;
        plasmaJet.visible = phys.burnerTier === 'plasma';
        const flicker = 1 + Math.sin(elapsed * 24) * 0.08 + Math.cos(elapsed * 37) * 0.05;
        const normThermal = Math.min(2.6, 0.35 + Math.sqrt(Math.max(0, goalTempC - 24) / 4000) * 2.15);
        const hScale = (0.55 + normThermal * 0.52) * tierFlameBoost * flicker;
        const wScale = (0.8 + normThermal * 0.24) * (phys.burnerTier === 'plasma' ? 1.32 : phys.burnerTier === 'turbo' ? 1.15 : 1.0);
        outerFlame.scale.set(wScale, hScale, wScale);
        outerFlame.position.y = 1.04 + hScale * 0.27;
        innerFlame.scale.set(wScale * 0.85, hScale * 0.86, wScale * 0.85);
        innerFlame.position.y = 1.03 + hScale * 0.15;
        if (plasmaJet.visible) {
          plasmaJet.scale.set(wScale * 1.06, hScale * 1.08, wScale * 1.06);
          plasmaJet.position.y = 1.04 + hScale * 0.31;
        }

        let targetFlameHex = summary.reaction.flameColorHex || summary.flameColorHex || '#38BDF8';
        if (!summary.reaction.flameColorHex && summary.flameColorHex === '#38BDF8') {
          if (phys.burnerTier === 'plasma' && goalTempC < 1400) {
            targetFlameHex = '#818CF8';
          } else if (goalTempC >= 2600) {
            targetFlameHex = '#E0E7FF';
          } else if (goalTempC >= 1400) {
            targetFlameHex = '#FEF08A';
          } else if (goalTempC >= 450) {
            targetFlameHex = '#FB923C';
          }
        }
        _targetFlameColor.set(targetFlameHex);
        outerFlameMat.color.lerp(_targetFlameColor, Math.min(1, delta * 5));
        flamePointLight.color.copy(outerFlameMat.color);
        flamePointLight.intensity = (1.1 + normThermal * 1.45) * tierFlameBoost * flicker;
      } else if (goalTempC < 18) {
        outerFlame.visible = true;
        innerFlame.visible = false;
        plasmaJet.visible = false;
        const cryoStrength = Math.min(1, Math.max(0.2, (18 - goalTempC) / 288));
        const pulse = 1 + Math.sin(elapsed * 4) * 0.05;
        outerFlame.scale.set(1.15 * tierFlameBoost * pulse, 0.38 * cryoStrength * pulse, 1.15 * tierFlameBoost * pulse);
        outerFlame.position.y = 1.04 + 0.12;
        _targetFlameColor.set('#22D3EE');
        outerFlameMat.color.lerp(_targetFlameColor, Math.min(1, delta * 6));
        flamePointLight.color.set('#06B6D4');
        flamePointLight.intensity = (0.7 + cryoStrength * 1.8) * pulse;
      } else {
        outerFlame.visible = false;
        innerFlame.visible = false;
        plasmaJet.visible = false;
        flamePointLight.intensity = THREE.MathUtils.damp(flamePointLight.intensity, 0, 8, delta);
      }

      // 4. Stirrer animation
      if (stirring) {
        stirAngle += delta * 6.5;
        stirrerGroup.position.x = Math.cos(stirAngle) * 0.22 * beakerScaleRCurrent;
        stirrerGroup.position.z = Math.sin(stirAngle) * 0.22 * beakerScaleRCurrent;
        stirrerGroup.rotation.y = -stirAngle * 0.5;
      } else {
        stirrerGroup.position.x = THREE.MathUtils.damp(stirrerGroup.position.x, 0, 5, delta);
        stirrerGroup.position.z = THREE.MathUtils.damp(stirrerGroup.position.z, 0, 5, delta);
      }

      // 5. Undissolved / dissolving crystals
      const solidReagents = reagents.filter((inst) => {
        const r = REAGENT_BY_ID.get(inst.reagentId);
        return r && r.category !== 'solvent' && r.category !== 'indicator' && inst.dissolvedFraction < 0.98;
      });
      if (solidReagents.length > 0) {
        crystalInstanced.visible = true;
        const primaryReagent = REAGENT_BY_ID.get(solidReagents[solidReagents.length - 1].reagentId);
        if (primaryReagent) {
          crystalMat.color.set(primaryReagent.colorHex);
        }
        const avgRemaining =
          solidReagents.reduce((acc, r) => acc + (1 - r.dissolvedFraction), 0) / solidReagents.length;
        const activeCount = Math.max(8, Math.min(MAX_CRYSTALS, Math.round(solidReagents.length * 42 * avgRemaining)));

        for (let i = 0; i < MAX_CRYSTALS; i++) {
          if (i >= activeCount) {
            _dummy.scale.setScalar(0);
            _dummy.updateMatrix();
            crystalInstanced.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const seed = crystalSeeds[i];
          const swirlOffset = stirring ? elapsed * seed.speed * 3.2 : (tempC > 45 ? elapsed * 0.6 : 0);
          const ang = seed.angle + swirlOffset;
          const lift = stirring ? Math.abs(Math.sin(elapsed * seed.speed * 2 + i)) * 0.45 * liquidHeightCurrent : 0;
          const rad = seed.radius * beakerScaleRCurrent;
          _dummy.position.set(
            Math.cos(ang) * rad,
            1.60 + seed.yOffset + lift,
            Math.sin(ang) * rad,
          );
          _dummy.rotation.set(elapsed * seed.rotSpeed * 0.3, ang, 0);
          _dummy.scale.setScalar(Math.max(0.25, avgRemaining));
          _dummy.updateMatrix();
          crystalInstanced.setMatrixAt(i, _dummy.matrix);
        }
        crystalInstanced.instanceMatrix.needsUpdate = true;
      } else {
        crystalInstanced.visible = false;
      }

      // 6. Precipitate particles
      if (summary.reaction.precipitateColorHex && summary.hasWater) {
        precipInstanced.visible = true;
        _targetPrecipColor.set(summary.reaction.precipitateColorHex);
        precipMat.color.lerp(_targetPrecipColor, Math.min(1, delta * 5));
        for (let i = 0; i < MAX_PRECIP; i++) {
          const seed = precipSeeds[i];
          const fallT = (seed.phase + elapsed * (stirring ? 0.45 : 0.14)) % 1.0;
          const yPos = stirring
            ? 1.59 + fallT * Math.max(0.2, liquidHeightCurrent - 0.1)
            : 1.59 + Math.max(0, 0.25 - fallT * 0.25) * 0.4;
          const ang = seed.angle + (stirring ? elapsed * 2.4 : 0);
          const rad = seed.radius * beakerScaleRCurrent;
          _dummy.position.set(Math.cos(ang) * rad, yPos, Math.sin(ang) * rad);
          _dummy.rotation.set(ang, elapsed * 0.8, 0);
          _dummy.scale.setScalar(0.85);
          _dummy.updateMatrix();
          precipInstanced.setMatrixAt(i, _dummy.matrix);
        }
        precipInstanced.instanceMatrix.needsUpdate = true;
      } else {
        precipInstanced.visible = false;
      }

      // 7. Gas bubbles & rising steam
      if (summary.reaction.gasType !== 'none' && summary.hasWater) {
        bubbleInstanced.visible = true;
        const rate = summary.reaction.gasRate;
        const activeBubbles = Math.round(MAX_BUBBLES * Math.max(0.25, rate));
        const maxRise = summary.reaction.gasType === 'steam' ? liquidHeightCurrent + 1.45 : liquidHeightCurrent;

        for (let i = 0; i < MAX_BUBBLES; i++) {
          if (i >= activeBubbles) {
            _dummy.scale.setScalar(0);
            _dummy.updateMatrix();
            bubbleInstanced.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const seed = bubbleSeeds[i];
          const progress = (seed.phase + elapsed * seed.speed * (0.6 + rate)) % 1;
          const y = 1.60 + progress * maxRise;
          const wobble = Math.sin(elapsed * 5 + i) * 0.04;
          const rad = seed.radius * beakerScaleRCurrent;
          _dummy.position.set(
            Math.cos(seed.angle) * rad + wobble,
            y,
            Math.sin(seed.angle) * rad + wobble,
          );
          const fadeScale = y > 1.56 + liquidHeightCurrent ? Math.max(0.2, 1.3 - (y - (1.56 + liquidHeightCurrent))) : 1;
          _dummy.scale.setScalar(seed.scale * fadeScale);
          _dummy.updateMatrix();
          bubbleInstanced.setMatrixAt(i, _dummy.matrix);
        }
        bubbleInstanced.instanceMatrix.needsUpdate = true;
      } else {
        bubbleInstanced.visible = false;
      }

      // 8. Pouring Scoop 3D animation
      if (pourAnimRef.current.active) {
        pourAnimRef.current.progress += delta * 0.85;
        const p = pourAnimRef.current.progress;
        if (p >= 1) {
          pourAnimRef.current.active = false;
          scoopGroup.visible = false;
          fallingInstanced.visible = false;
        } else {
          scoopGroup.visible = true;
          fallingInstanced.visible = true;
          fallingMat.color.copy(pourAnimRef.current.color);

          const pourTopY = 4.35 + heightOffset;
          const tilt = Math.sin(p * Math.PI) * 0.95;
          scoopGroup.position.set(0.42 - Math.sin(p * Math.PI) * 0.25, pourTopY, 0);
          scoopGroup.rotation.z = tilt;

          for (let i = 0; i < MAX_FALLING; i++) {
            const delay = (i / MAX_FALLING) * 0.45;
            const localT = Math.max(0, Math.min(1, (p - delay) / 0.55));
            if (localT <= 0 || localT >= 1) {
              _dummy.scale.setScalar(0);
            } else {
              const dropY = (pourTopY - 0.07) - localT * localT * (2.55 + heightOffset * 0.6);
              _dummy.position.set(
                Math.sin(i * 1.7) * 0.14,
                dropY,
                Math.cos(i * 2.3) * 0.14,
              );
              _dummy.rotation.set(localT * 6, i, 0);
              _dummy.scale.setScalar(pourAnimRef.current.isLiquid ? 0.78 : 1.0);
            }
            _dummy.updateMatrix();
            fallingInstanced.setMatrixAt(i, _dummy.matrix);
          }
          fallingInstanced.instanceMatrix.needsUpdate = true;
        }
      }

      // 9. Update Live Digital Thermometer LCD texture
      updateThermometerLcd(tempC, summary.isBoiling);

      // 10. Highlight pulse on left-clicked 3D part + dynamic thermal ceramic/glass glow
      if (highlightPartRef.current.timer > 0) {
        highlightPartRef.current.timer = Math.max(0, highlightPartRef.current.timer - delta * 1.6);
      }
      for (const [key, mats] of partHighlightMaterials.entries()) {
        const boost = highlightPartRef.current.key === key ? highlightPartRef.current.timer * 0.35 : 0;
        for (const m of mats) {
          if (m.emissive) {
            m.emissive.setRGB(boost * 0.2, boost * 0.75, boost);
          }
        }
      }

      if (highlightPartRef.current.key === 'beaker' && highlightPartRef.current.timer > 0) {
        const b = highlightPartRef.current.timer * 0.32;
        glassMat.emissive.setRGB(
          Math.min(1, glassMat.emissive.r + b * 0.2),
          Math.min(1, glassMat.emissive.g + b * 0.75),
          Math.min(1, glassMat.emissive.b + b),
        );
        if (phys.beakerStatus === 'intact' && tempC < 700) {
          glassMat.emissiveIntensity = 0.85;
        }
      }

      if (tempC >= 300) {
        const glowT = Math.min(1, (tempC - 300) / 3000);
        ceramicMat.emissive.setRGB(
          0.35 + glowT * 0.65,
          0.06 + glowT * 0.62,
          glowT > 0.65 ? (glowT - 0.65) * 1.4 : 0,
        );
      } else if (tempC <= 2) {
        const cryoT = Math.min(1, (2 - tempC) / 272);
        ceramicMat.emissive.setRGB(0.03 * cryoT, 0.26 * cryoT, 0.42 * cryoT);
      } else {
        ceramicMat.emissive.setRGB(0, 0, 0);
      }

      if (highlightPartRef.current.key === 'stand' && highlightPartRef.current.timer > 0) {
        const b = highlightPartRef.current.timer * 0.3;
        ceramicMat.emissive.setRGB(
          Math.min(1, ceramicMat.emissive.r + b * 0.2),
          Math.min(1, ceramicMat.emissive.g + b * 0.75),
          Math.min(1, ceramicMat.emissive.b + b),
        );
      }

      // 11. Thermal sparks or Cryogenic frost crystals
      if (goalTempC >= 350 || tempC >= 350) {
        thermalMotesInstanced.visible = true;
        const hotness = Math.min(1, Math.max(tempC, goalTempC) / 3500);
        thermalMoteMat.color.set(hotness > 0.65 ? '#E0E7FF' : '#FBBF24');
        const activeCount = Math.round(14 + hotness * (MAX_THERMAL_MOTES - 14));
        for (let i = 0; i < MAX_THERMAL_MOTES; i++) {
          if (i >= activeCount) {
            _dummy.scale.setScalar(0);
            _dummy.updateMatrix();
            thermalMotesInstanced.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const seed = thermalSeeds[i];
          const prog = (seed.phase + elapsed * (seed.speed + hotness * 0.75)) % 1;
          const ang = seed.angle + elapsed * 1.1;
          const r = seed.radius * beakerScaleRCurrent * (0.85 + prog * 0.45);
          _dummy.position.set(Math.cos(ang) * r, 1.05 + prog * (2.85 + heightOffset), Math.sin(ang) * r);
          _dummy.rotation.set(elapsed * 3, ang, 0);
          _dummy.scale.setScalar(seed.scale * (1 - prog * 0.65));
          _dummy.updateMatrix();
          thermalMotesInstanced.setMatrixAt(i, _dummy.matrix);
        }
        thermalMotesInstanced.instanceMatrix.needsUpdate = true;
      } else if (goalTempC <= 5 || tempC <= 5) {
        thermalMotesInstanced.visible = true;
        thermalMoteMat.color.set('#67E8F9');
        const coldness = Math.min(1, Math.max(5 - tempC, 5 - goalTempC) / 275);
        const activeCount = Math.round(14 + coldness * (MAX_THERMAL_MOTES - 14));
        for (let i = 0; i < MAX_THERMAL_MOTES; i++) {
          if (i >= activeCount) {
            _dummy.scale.setScalar(0);
            _dummy.updateMatrix();
            thermalMotesInstanced.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const seed = thermalSeeds[i];
          const prog = (seed.phase + elapsed * 0.18) % 1;
          const ang = seed.angle + elapsed * 0.35;
          _dummy.position.set(
            Math.cos(ang) * (seed.radius * beakerScaleRCurrent + 0.12),
            1.45 + (1 - prog) * (1.9 + heightOffset),
            Math.sin(ang) * (seed.radius * beakerScaleRCurrent + 0.12),
          );
          _dummy.rotation.set(elapsed, ang, elapsed * 0.5);
          _dummy.scale.setScalar(seed.scale * 0.9 * (0.4 + Math.sin(prog * Math.PI) * 0.6));
          _dummy.updateMatrix();
          thermalMotesInstanced.setMatrixAt(i, _dummy.matrix);
        }
        thermalMotesInstanced.instanceMatrix.needsUpdate = true;
      } else {
        thermalMotesInstanced.visible = false;
      }

      // 12. Overhead Vapor / Condensation Cloud
      if (phys.evaporatedMl > 0.5) {
        vaporCloudInstanced.visible = true;
        const cloudDensity = Math.min(1, phys.evaporatedMl / 120);
        const activePuffs = Math.max(8, Math.round(12 + cloudDensity * (MAX_VAPOR - 12)));
        const nearingRain = phys.condensationRemainingSec <= 18 || phys.phase === 'condensing';

        _targetLiquidColor.set(nearingRain ? '#93C5FD' : phys.vaporColorHex || '#E0F2FE');
        vaporMat.color.lerp(_targetLiquidColor, Math.min(1, delta * 3));
        vaporMat.opacity = THREE.MathUtils.damp(
          vaporMat.opacity,
          0.22 + cloudDensity * (nearingRain ? 0.40 : 0.28),
          3,
          delta,
        );

        for (let i = 0; i < MAX_VAPOR; i++) {
          if (i >= activePuffs) {
            _dummy.scale.setScalar(0);
            _dummy.updateMatrix();
            vaporCloudInstanced.setMatrixAt(i, _dummy.matrix);
            continue;
          }
          const seed = vaporSeeds[i];
          const ang = seed.angle + elapsed * seed.speed * 0.35;
          const swirlR = seed.radius * beakerScaleRCurrent * (0.75 + cloudDensity * 0.45);
          const bob = Math.sin(elapsed * 0.9 + i * 0.6) * 0.09;
          _dummy.position.set(
            Math.cos(ang) * swirlR,
            4.72 + heightOffset + seed.yLayer * 0.85 + bob,
            Math.sin(ang) * swirlR,
          );
          _dummy.rotation.set(0, ang, 0);
          _dummy.scale.setScalar(seed.scale * (0.6 + cloudDensity * 0.6));
          _dummy.updateMatrix();
          vaporCloudInstanced.setMatrixAt(i, _dummy.matrix);
        }
        vaporCloudInstanced.instanceMatrix.needsUpdate = true;
      } else {
        vaporCloudInstanced.visible = false;
      }

      // 13. Condensation Rainfall Droplets returning into Beaker
      const showCondenseRain =
        phys.phase === 'condensing' || (phys.phase === 'overflowing' && phys.evaporatedMl > 0.5);
      if (showCondenseRain) {
        rainInstanced.visible = true;
        _targetLiquidColor.set(phys.vaporColorHex || summary.reaction.liquidColorHex);
        rainMat.color.lerp(_targetLiquidColor, Math.min(1, delta * 4));
        const topRainY = 4.95 + heightOffset;
        const targetY = 1.56 + liquidHeightCurrent;

        for (let i = 0; i < MAX_RAIN; i++) {
          const seed = rainSeeds[i];
          const prog = (seed.phase + elapsed * seed.speed) % 1;
          const y = topRainY - prog * Math.max(1.2, topRainY - targetY);
          const rad = seed.radius * beakerScaleRCurrent;
          _dummy.position.set(Math.cos(seed.angle) * rad, y, Math.sin(seed.angle) * rad);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(0.62, 1.85, 0.62);
          _dummy.updateMatrix();
          rainInstanced.setMatrixAt(i, _dummy.matrix);
        }
        rainInstanced.instanceMatrix.needsUpdate = true;
      } else {
        rainInstanced.visible = false;
      }

      // 14. Beaker Rim Overflow Streams -> Bench -> Meadow Grass Ground Puddle
      if (phys.phase === 'overflowing') {
        overflowInstanced.visible = true;
        _targetLiquidColor.set(summary.reaction.liquidColorHex);
        overflowMat.color.lerp(_targetLiquidColor, Math.min(1, delta * 5));
        const rimTopY = 1.48 + 2.38 * beakerScaleHCurrent;

        for (let i = 0; i < MAX_OVERFLOW; i++) {
          const seed = overflowSeeds[i];
          const prog = (seed.phase + elapsed * seed.speed) % 1;
          let r = 0.92 * beakerScaleRCurrent;
          let y = rimTopY;
          if (prog < 0.36) {
            const t = prog / 0.36;
            r = (0.90 + t * 0.06) * beakerScaleRCurrent;
            y = rimTopY - t * (rimTopY - 1.48);
          } else if (prog < 0.72) {
            const t = (prog - 0.36) / 0.36;
            r = 0.96 * beakerScaleRCurrent + t * (2.15 - 0.96 * beakerScaleRCurrent);
            y = 1.48 - t * t * 1.46;
          } else {
            // Flow continuously across the bench edge and drip onto the clearing pad at y = -1.33
            const t = (prog - 0.72) / 0.28;
            r = 2.15 + t * 1.45;
            y = 0.02 - t * t * 1.35;
          }
          _dummy.position.set(Math.cos(seed.angle) * r, y, Math.sin(seed.angle) * r);
          _dummy.rotation.set(0, seed.angle, 0);
          _dummy.scale.set(0.85, prog >= 0.36 ? 1.8 : 1.2, 0.85);
          _dummy.updateMatrix();
          overflowInstanced.setMatrixAt(i, _dummy.matrix);
        }
        overflowInstanced.instanceMatrix.needsUpdate = true;
      } else {
        overflowInstanced.visible = false;
      }

      if (phys.spilledMl > 0.2) {
        spillPuddleMesh.visible = true;
        groundPuddleMesh.visible = true;
        const targetPuddleScale = 0.95 + Math.sqrt(Math.min(1, phys.spilledMl / 220)) * 2.15;
        puddleScaleCurrent = THREE.MathUtils.damp(puddleScaleCurrent, targetPuddleScale, 4.0, delta);
        spillPuddleMesh.scale.set(puddleScaleCurrent, 1, puddleScaleCurrent);
        const groundScale = 0.95 + Math.sqrt(Math.min(1, phys.spilledMl / 260)) * 2.15;
        groundPuddleMesh.scale.set(groundScale, 1, groundScale);
        _targetLiquidColor.set(summary.reaction.liquidColorHex);
        spillPuddleMat.color.lerp(_targetLiquidColor, Math.min(1, delta * 3));
      } else {
        spillPuddleMesh.visible = false;
        groundPuddleMesh.visible = false;
        puddleScaleCurrent = 0.5;
      }

      // 15. Vigorous Chemical Reaction Effects (Sparks, Foam/Cryo Plume, Flare & Overhead Hazard Ring)
      const effectType = summary.reaction.effectType;
      const hazardRank = (lvl?: string) =>
        lvl === 'vigorous' ? 3 : lvl === 'danger' ? 2 : lvl === 'caution' ? 1 : 0;
      let highestHazardRank = hazardRank(summary.reaction.hazardLevel);
      for (const inst of reagents) {
        const reg = REAGENT_BY_ID.get(inst.reagentId);
        if (reg?.hazard) {
          highestHazardRank = Math.max(highestHazardRank, hazardRank(reg.hazard.level));
        }
      }

      if (highestHazardRank > 0 && phys.beakerStatus === 'intact') {
        hazardBeaconRing.visible = true;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * (highestHazardRank >= 3 ? 6.5 : 3.2));
        hazardBeaconRing.position.y = 4.18 + heightOffset + Math.sin(elapsed * 2.6) * 0.035;
        const ringScale = beakerScaleRCurrent * (1.0 + pulse * 0.06);
        hazardBeaconRing.scale.set(ringScale, ringScale, 1);
        hazardBeaconMat.color.set(
          highestHazardRank >= 3 ? '#F97316' : highestHazardRank === 2 ? '#F59E0B' : '#38BDF8',
        );
        hazardBeaconMat.opacity = 0.42 + pulse * 0.42;
      } else {
        hazardBeaconRing.visible = false;
      }

      const activeLiquidTopY = 1.58 + liquidHeightCurrent;
      const isIntactWithLiquid = phys.beakerStatus === 'intact' && phys.beakerLiquidMl > 0.5;

      if (isIntactWithLiquid && (effectType === 'spark-burst' || effectType === 'flame-flare')) {
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 26) * Math.cos(elapsed * 17);
        const fxColor = summary.reaction.flameColorHex || '#FB923C';
        _targetBurstColor.set(fxColor);
        burstMat.color.lerp(_targetBurstColor, Math.min(1, delta * 8));
        burstInstanced.visible = true;

        for (let i = 0; i < MAX_BURST; i++) {
          const seed = burstSeeds[i];
          const prog = (seed.phase + elapsed * seed.speed) % 1;
          const arcY = activeLiquidTopY + prog * seed.upVel - prog * prog * 1.15;
          const rad = (0.12 + prog * seed.radialVel * 1.8) * beakerScaleRCurrent;
          const wobble = Math.sin(elapsed * 14 + i) * 0.04;
          _dummy.position.set(
            Math.cos(seed.angle) * rad + wobble,
            arcY,
            Math.sin(seed.angle) * rad + wobble,
          );
          _dummy.rotation.set(elapsed * 8 + i, seed.angle, elapsed * 5);
          _dummy.scale.setScalar(seed.scale * Math.max(0.1, 1 - prog * 0.85));
          _dummy.updateMatrix();
          burstInstanced.setMatrixAt(i, _dummy.matrix);
        }
        burstInstanced.instanceMatrix.needsUpdate = true;

        reactionFlareMesh.visible = true;
        reactionFlareMesh.position.y = activeLiquidTopY + 0.62;
        const flareW = beakerScaleRCurrent * (0.85 + pulse * 0.35);
        const flareH = (effectType === 'flame-flare' ? 1.15 : 0.92) * (0.85 + pulse * 0.35);
        reactionFlareMesh.scale.set(flareW, flareH, flareW);
        reactionFlareMat.color.lerp(_targetBurstColor, Math.min(1, delta * 8));
        reactionFlareMat.opacity = 0.42 + pulse * 0.32;

        reactionFlashLight.color.copy(_targetBurstColor);
        reactionFlashLight.position.y = activeLiquidTopY + 0.8;
        reactionFlashLight.intensity = 2.4 + pulse * 3.0;

        // Subtle physical vibration during vigorous exothermic burst
        const vibAmp = effectType === 'spark-burst' ? 0.016 : 0.01;
        const vibX = Math.sin(elapsed * 47) * vibAmp;
        const vibZ = Math.cos(elapsed * 53) * vibAmp;
        beakerGroup.position.x = vibX;
        beakerGroup.position.z = vibZ;
        liquidGroup.position.x = vibX;
        liquidGroup.position.z = vibZ;
      } else {
        burstInstanced.visible = false;
        reactionFlareMesh.visible = false;
        reactionFlashLight.intensity = THREE.MathUtils.damp(reactionFlashLight.intensity, 0, 8, delta);
        beakerGroup.position.x = 0;
        beakerGroup.position.z = 0;
        liquidGroup.position.x = 0;
        liquidGroup.position.z = 0;
      }

      if (
        isIntactWithLiquid &&
        (effectType === 'foam-plume' || effectType === 'cryo-fog' || effectType === 'acid-heat')
      ) {
        reactionPlumeInstanced.visible = true;
        const isCryo = effectType === 'cryo-fog';
        const isFoam = effectType === 'foam-plume';
        _targetPlumeColor.set(isCryo ? '#E0F7FF' : isFoam ? '#FEF3C7' : '#CBD5E1');
        plumeMat.color.lerp(_targetPlumeColor, Math.min(1, delta * 6));
        plumeMat.opacity = isCryo ? 0.62 : isFoam ? 0.84 : 0.48;

        for (let i = 0; i < MAX_PLUME; i++) {
          const seed = plumeSeeds[i];
          const prog = (seed.phase + elapsed * seed.speed * (isFoam ? 1.2 : 0.7)) % 1;
          const ang = seed.angle + elapsed * (isCryo ? 0.4 : 0.8);
          let r = seed.radius * beakerScaleRCurrent;
          let y = activeLiquidTopY;
          if (isCryo) {
            // Cryogenic fog billows gently up to the rim and cascades down the outside
            if (prog < 0.45) {
              const t = prog / 0.45;
              r = seed.radius * beakerScaleRCurrent * (0.65 + t * 0.45);
              y = activeLiquidTopY + t * (1.85 + heightOffset - activeLiquidTopY + 2.25);
            } else {
              const t = (prog - 0.45) / 0.55;
              r = (0.98 + t * 1.15) * beakerScaleRCurrent;
              y = 3.9 + heightOffset - t * 3.6;
            }
          } else if (isFoam) {
            // Dense catalytic oxygen foam erupts up past the beaker rim
            r = seed.radius * beakerScaleRCurrent * (0.7 + prog * 0.85);
            y = activeLiquidTopY + prog * (2.6 + heightOffset * 0.8);
          } else {
            // Acid-base exothermic steam plume
            r = seed.radius * beakerScaleRCurrent * (0.6 + prog * 0.9);
            y = activeLiquidTopY + prog * (2.2 + heightOffset * 0.6);
          }
          _dummy.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
          _dummy.rotation.set(0, ang, 0);
          _dummy.scale.setScalar(seed.scale * (0.65 + Math.sin(prog * Math.PI) * 0.85));
          _dummy.updateMatrix();
          reactionPlumeInstanced.setMatrixAt(i, _dummy.matrix);
        }
        reactionPlumeInstanced.instanceMatrix.needsUpdate = true;
      } else {
        reactionPlumeInstanced.visible = false;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => handleResize()) : null;
    resizeObserver?.observe(container);

    return () => {
      disposed = true;
      clearKeysRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          (obj as THREE.InstancedMesh).dispose?.();
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      scaleTex250.dispose();
      scaleTex500.dispose();
      scaleTex1000.dispose();
      skyDomeTex.dispose();
      meadowTex.dispose();
      rockTex.dispose();
      benchTexture.dispose();
      shadowTex.dispose();
      lcdTex.dispose();
      envTex.dispose();

      controls.dispose();
      renderer.dispose();
      canvasRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#090F1E] text-slate-300">
        <div className="text-center">
          <p className="text-base font-semibold">3D grafik kontekst vaqtincha to‘xtatildi</p>
          <p className="mt-1 text-sm text-slate-400">Sahifani yangilab qayta urinib ko‘ring.</p>
        </div>
      </div>
    );
  }

  const hoverLabel =
    hoveredPart === 'beaker'
      ? physics.beakerStatus === 'cracked'
        ? 'Yorilgan shisha stakan (Muz kengayish bosimi)'
        : physics.beakerStatus === 'melted'
          ? 'Erigan borosilikat shisha massasi (≥1350 °C)'
          : `Borosilikat shisha stakan (${physics.beakerCapacityMl === 1000 ? '1 L' : `${physics.beakerCapacityMl} ml`})`
      : hoveredPart === 'burner'
        ? `Gorelka (${physics.burnerTier === 'plasma' ? 'Plazma 4.5×' : physics.burnerTier === 'turbo' ? 'Turbo 2.2×' : 'Standart 1×'})`
        : hoveredPart
          ? PART_LABELS_UZ[hoveredPart]
          : null;

  return (
    <div className="relative h-full w-full select-none overflow-hidden">
      <div ref={mountRef} className="h-full w-full" />

      {/* First-Person Center Crosshair / Shift Lock Reticle */}
      {playMode === 'first-person' && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-all ${
              shiftLockEnabled || isPointerLocked
                ? 'border-2 border-emerald-400/80 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
                : 'border border-white/25'
            }`}
          >
            <span
              className={`h-0.5 w-4 rounded-full transition-colors ${
                hoveredPart
                  ? 'bg-sky-300'
                  : shiftLockEnabled || isPointerLocked
                    ? 'bg-emerald-300'
                    : 'bg-white/60'
              }`}
            />
            <span
              className={`absolute h-4 w-0.5 rounded-full transition-colors ${
                hoveredPart
                  ? 'bg-sky-300'
                  : shiftLockEnabled || isPointerLocked
                    ? 'bg-emerald-300'
                    : 'bg-white/60'
              }`}
            />
            {(shiftLockEnabled || isPointerLocked) && (
              <span className="absolute h-1.5 w-1.5 rounded-full bg-white" />
            )}
          </div>
        </div>
      )}

      {hoverLabel && (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-sky-400/40 bg-[#0F172A]/95 px-3 py-1.5 text-xs text-slate-100 shadow-lg"
          style={{
            left: Math.min(hoverPos.x + 14, (mountRef.current?.clientWidth || 600) - 240),
            top: Math.max(12, hoverPos.y - 36),
          }}
        >
          <span className="font-medium text-sky-300">Chap tugma:</span> {hoverLabel}
        </div>
      )}
    </div>
  );
};
