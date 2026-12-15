import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ElementData } from '../types/chemistry';
import { detectSoftwareWebGL } from '../three/proceduralTextures';

export type AtomViewMode = 'bohr' | 'lattice';

interface Atom3DSceneProps {
  element: ElementData;
  viewMode: AtomViewMode;
  temperatureC: number;
  onPartClick: (partKey: 'nucleus' | 'electrons' | 'lattice') => void;
}

const _dummy = new THREE.Object3D();

export const Atom3DScene: React.FC<Atom3DSceneProps> = ({
  element,
  viewMode,
  temperatureC,
  onPartClick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const propsRef = useRef({ element, viewMode, temperatureC, onPartClick });
  propsRef.current = { element, viewMode, temperatureC, onPartClick };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080E1C');
    scene.fog = new THREE.FogExp2('#080E1C', 0.032);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 3.2, 8.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#BAE6FD', '#0F172A', 0.7);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFF7ED', 2.0);
    key.position.set(6, 8, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#38BDF8', 1.2);
    rim.position.set(-6, -3, -5);
    scene.add(rim);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 16;

    // -------------------------------------------------
    // BOHR 3D GROUP
    // -------------------------------------------------
    const bohrGroup = new THREE.Group();
    scene.add(bohrGroup);

    // Nucleus InstancedMesh (protons + neutrons)
    const MAX_NUCLEONS = 300;
    const nucleonGeo = new THREE.SphereGeometry(0.14, 14, 14);
    const protonMat = new THREE.MeshStandardMaterial({
      color: '#F43F5E',
      roughness: 0.25,
      metalness: 0.45,
      emissive: '#881337',
      emissiveIntensity: 0.35,
    });
    const neutronMat = new THREE.MeshStandardMaterial({
      color: '#64748B',
      roughness: 0.35,
      metalness: 0.65,
    });

    const protonMesh = new THREE.InstancedMesh(nucleonGeo, protonMat, MAX_NUCLEONS);
    const neutronMesh = new THREE.InstancedMesh(nucleonGeo, neutronMat, MAX_NUCLEONS);
    protonMesh.frustumCulled = false;
    neutronMesh.frustumCulled = false;
    protonMesh.userData.partKey = 'nucleus';
    neutronMesh.userData.partKey = 'nucleus';
    bohrGroup.add(protonMesh);
    bohrGroup.add(neutronMesh);

    // Shells & Electrons Group
    const shellsGroup = new THREE.Group();
    bohrGroup.add(shellsGroup);

    const MAX_ELECTRONS = 120;
    const electronGeo = new THREE.SphereGeometry(0.088, 12, 12);
    const electronMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0284C7',
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.2,
    });
    const electronMesh = new THREE.InstancedMesh(electronGeo, electronMat, MAX_ELECTRONS);
    electronMesh.frustumCulled = false;
    electronMesh.userData.partKey = 'electrons';
    bohrGroup.add(electronMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.28,
    });
    const valenceRingMat = new THREE.MeshBasicMaterial({
      color: '#F59E0B',
      transparent: true,
      opacity: 0.48,
    });

    // -------------------------------------------------
    // CRYSTAL LATTICE / MATTER STATE GROUP
    // -------------------------------------------------
    const latticeGroup = new THREE.Group();
    scene.add(latticeGroup);

    const LATTICE_COUNT = 27; // 3x3x3
    const latticeAtomGeo = new THREE.SphereGeometry(0.32, 22, 22);
    const latticeAtomMat = new THREE.MeshPhysicalMaterial({
      color: element.cpkColor || '#38BDF8',
      roughness: 0.22,
      metalness: element.category.includes('metal') ? 0.78 : 0.15,
      clearcoat: 0.6,
    });
    const latticeMesh = new THREE.InstancedMesh(latticeAtomGeo, latticeAtomMat, LATTICE_COUNT);
    latticeMesh.frustumCulled = false;
    latticeMesh.userData.partKey = 'lattice';
    latticeGroup.add(latticeMesh);

    const latticeSeeds = Array.from({ length: LATTICE_COUNT }, (_, idx) => {
      const ix = (idx % 3) - 1;
      const iy = (Math.floor(idx / 3) % 3) - 1;
      const iz = Math.floor(idx / 9) - 1;
      return {
        baseX: ix * 1.15,
        baseY: iy * 1.15,
        baseZ: iz * 1.15,
        vx: (Math.sin(idx * 2.7) * 0.8 + 0.3) * (idx % 2 === 0 ? 1 : -1),
        vy: (Math.cos(idx * 1.9) * 0.8 + 0.3) * (idx % 3 === 0 ? 1 : -1),
        vz: (Math.sin(idx * 3.3) * 0.8 + 0.3) * (idx % 2 === 1 ? 1 : -1),
        phase: idx * 0.7,
      };
    });

    // Track rebuilt element ID to refresh static ring geometries
    let builtElementNumber = -1;
    let ringSpecs: Array<{
      radius: number;
      tiltX: number;
      tiltZ: number;
      count: number;
      speed: number;
      isValence: boolean;
    }> = [];

    const rebuildElementGeometry = (el: ElementData) => {
      builtElementNumber = el.number;

      // Clear old rings
      while (shellsGroup.children.length > 0) {
        const child = shellsGroup.children.pop() as THREE.Mesh;
        child.geometry.dispose();
      }

      // Pack Protons & Neutrons in Fibonacci sphere
      const protons = el.number;
      const massRounded = Math.max(protons, Math.round(el.atomicMass));
      const neutrons = massRounded - protons;
      const total = Math.min(MAX_NUCLEONS, protons + neutrons);
      const nucleonRadiusScale = total > 120 ? 0.72 : total > 40 ? 0.85 : 1.0;

      let pIdx = 0;
      let nIdx = 0;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));

      for (let i = 0; i < total; i++) {
        const y = 1 - (i / Math.max(1, total - 1)) * 2;
        const rShell = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * i;
        const layerDist = total === 1 ? 0 : 0.14 * Math.cbrt(i + 1) * nucleonRadiusScale;

        _dummy.position.set(
          Math.cos(theta) * rShell * layerDist,
          y * layerDist,
          Math.sin(theta) * rShell * layerDist,
        );
        _dummy.scale.setScalar(nucleonRadiusScale);
        _dummy.updateMatrix();

        const placeProton = pIdx < protons && (i % 2 === 0 || nIdx >= neutrons);
        if (placeProton) {
          protonMesh.setMatrixAt(pIdx++, _dummy.matrix);
        } else if (nIdx < neutrons) {
          neutronMesh.setMatrixAt(nIdx++, _dummy.matrix);
        }
      }
      protonMesh.count = pIdx;
      neutronMesh.count = nIdx;
      protonMesh.instanceMatrix.needsUpdate = true;
      neutronMesh.instanceMatrix.needsUpdate = true;

      // Build orbital rings
      ringSpecs = el.shells.map((count, idx) => {
        const isValence = idx === el.shells.length - 1;
        const radius = 1.05 + idx * 0.52;
        const tiltX = ((idx % 3) - 1) * 0.36 + 0.25;
        const tiltZ = ((idx % 2 === 0 ? 1 : -1) * 0.24);
        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(radius, isValence ? 0.018 : 0.012, 10, 72),
          isValence ? valenceRingMat : ringMat,
        );
        torus.rotation.set(Math.PI / 2 + tiltX, 0, tiltZ);
        torus.userData.partKey = 'electrons';
        shellsGroup.add(torus);

        return {
          radius,
          tiltX,
          tiltZ,
          count,
          speed: (1.8 / (1 + idx * 0.45)) * (idx % 2 === 0 ? 1 : -1),
          isValence,
        };
      });

      // Update lattice color & metalness
      latticeAtomMat.color.set(el.cpkColor || '#38BDF8');
      latticeAtomMat.metalness = el.category.includes('metal') ? 0.8 : 0.15;
    };

    rebuildElementGeometry(propsRef.current.element);

    // Raycasting (Left-Click)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    let lastHover = 0;

    const getHitPart = (clientX: number, clientY: number): 'nucleus' | 'electrons' | 'lattice' | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const targets =
        propsRef.current.viewMode === 'bohr'
          ? [protonMesh, neutronMesh, electronMesh, shellsGroup]
          : [latticeMesh];
      const hits = raycaster.intersectObjects(targets, true);
      for (const hit of hits) {
        const key = hit.object.userData.partKey as 'nucleus' | 'electrons' | 'lattice' | undefined;
        if (key) return key;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0) downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const part = getHitPart(e.clientX, e.clientY);
      if (part) {
        propsRef.current.onPartClick(part);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHover < 50) return;
      lastHover = now;
      const part = getHitPart(e.clientX, e.clientY);
      if (part) {
        const rect = renderer.domElement.getBoundingClientRect();
        setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        setHoveredLabel(
          part === 'nucleus'
            ? 'Atom yadrosi (Proton va Neytronlar)'
            : part === 'electrons'
              ? 'Elektron qobiqlar va Valent elektronlar'
              : 'Atom panjarasi / Agregat holat',
        );
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredLabel(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    const _euler = new THREE.Euler();
    const _quat = new THREE.Quaternion();
    const _pos = new THREE.Vector3();
    const _color = new THREE.Color();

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
      const { element: curEl, viewMode: mode, temperatureC: tempC } = propsRef.current;

      if (curEl.number !== builtElementNumber) {
        rebuildElementGeometry(curEl);
      }

      controls.update();

      bohrGroup.visible = mode === 'bohr';
      latticeGroup.visible = mode === 'lattice';

      if (mode === 'bohr') {
        bohrGroup.rotation.y += delta * 0.14;
        let eIdx = 0;
        for (const ring of ringSpecs) {
          _euler.set(ring.tiltX, 0, ring.tiltZ);
          _quat.setFromEuler(_euler);
          _color.set(ring.isValence ? '#FBBF24' : '#38BDF8');

          for (let j = 0; j < ring.count && eIdx < MAX_ELECTRONS; j++) {
            const angle = (j / ring.count) * Math.PI * 2 + elapsed * ring.speed;
            _pos.set(Math.cos(angle) * ring.radius, 0, Math.sin(angle) * ring.radius);
            _pos.applyQuaternion(_quat);
            _dummy.position.copy(_pos);
            _dummy.scale.setScalar(ring.isValence ? 1.25 : 0.92);
            _dummy.updateMatrix();
            electronMesh.setMatrixAt(eIdx, _dummy.matrix);
            electronMesh.setColorAt(eIdx, _color);
            eIdx++;
          }
        }
        electronMesh.count = eIdx;
        electronMesh.instanceMatrix.needsUpdate = true;
        if (electronMesh.instanceColor) electronMesh.instanceColor.needsUpdate = true;
      } else {
        // Matter state & thermal vibration simulation based on element melting/boiling points
        const melt = curEl.meltingPointC ?? 800;
        const boil = curEl.boilingPointC ?? 1800;
        const isGas = tempC >= boil;
        const isLiquid = !isGas && tempC >= melt;

        latticeGroup.rotation.y += delta * (isGas ? 0.05 : 0.25);

        for (let i = 0; i < LATTICE_COUNT; i++) {
          const s = latticeSeeds[i];
          if (isGas) {
            // Fast chaotic gas motion inside bounded volume
            const t = elapsed * 2.4;
            _dummy.position.set(
              Math.sin(t * s.vx + s.phase) * 2.3,
              Math.cos(t * s.vy + s.phase) * 1.9,
              Math.sin(t * s.vz + s.phase * 1.3) * 2.3,
            );
          } else if (isLiquid) {
            // Fluid sloshing near center
            const t = elapsed * 1.6;
            _dummy.position.set(
              s.baseX * 0.92 + Math.sin(t + s.phase) * 0.45,
              s.baseY * 0.72 + Math.cos(t * 1.3 + s.phase) * 0.35 - 0.3,
              s.baseZ * 0.92 + Math.sin(t * 0.9 + s.phase) * 0.45,
            );
          } else {
            // Solid crystal lattice with thermal vibration amplitude
            const thermalRatio = Math.max(0.05, Math.min(1, (tempC + 273.15) / Math.max(300, melt + 273.15)));
            const amp = 0.08 * thermalRatio;
            _dummy.position.set(
              s.baseX + Math.sin(elapsed * 14 + s.phase) * amp,
              s.baseY + Math.cos(elapsed * 16 + s.phase) * amp,
              s.baseZ + Math.sin(elapsed * 12 + s.phase * 2) * amp,
            );
          }
          _dummy.scale.setScalar(1.0);
          _dummy.updateMatrix();
          latticeMesh.setMatrixAt(i, _dummy.matrix);
        }
        latticeMesh.instanceMatrix.needsUpdate = true;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 520;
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
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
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
      scene.environment?.dispose?.();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative h-full w-full select-none overflow-hidden">
      <div ref={mountRef} className="h-full w-full" />
      {hoveredLabel && (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-sky-400/40 bg-[#0F172A]/95 px-3 py-1.5 text-xs text-slate-100 shadow-lg"
          style={{
            left: Math.min(hoverPos.x + 14, (mountRef.current?.clientWidth || 500) - 220),
            top: Math.max(12, hoverPos.y - 36),
          }}
        >
          <span className="font-medium text-sky-300">Chap tugma:</span> {hoveredLabel}
        </div>
      )}
    </div>
  );
};
