import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundFx } from '../utils/soundFx';

function createRadialGlowTexture(innerStop = 'rgba(255,255,255,1)', midStop = 'rgba(255,220,160,0.45)') {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerStop);
  g.addColorStop(0.35, midStop);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export default function RocketLaunchIntro({ onComplete }) {
  const hostRef = useRef(null);
  const stageRef = useRef('ready');
  const timersRef = useRef([]);
  const countdownRafRef = useRef(0);

  // Stages: 'ready' | 'countdown' | 'liftoff' | 'galaxy' | 'welcome' | 'exiting'
  const [stage, setStage] = useState('ready');
  const [countdownVal, setCountdownVal] = useState(null);
  const [webglFallback, setWebglFallback] = useState(false);

  const setStageBoth = (next) => {
    stageRef.current = next;
    setStage(next);
  };

  useEffect(() => {
    return () => {
      if (countdownRafRef.current) cancelAnimationFrame(countdownRafRef.current);
      timersRef.current.forEach((id) => clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return undefined;

    let renderer;
    let frameId = 0;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return undefined;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0); // Transparent canvas over rich twilight-to-cosmos sky
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 220);
    camera.position.set(0, 0.35, 9.8);

    const glowTex = createRadialGlowTexture('rgba(255,255,255,1)', 'rgba(200,235,255,0.42)');
    const fireTex = createRadialGlowTexture('rgba(255,255,240,1)', 'rgba(255,130,40,0.55)');

    // Rich Pad Floodlights + Twilight Atmospheric Lighting
    scene.add(new THREE.AmbientLight(0xcbd5e1, 1.05));

    const sunKey = new THREE.DirectionalLight(0xfffbeb, 2.4);
    sunKey.position.set(5, 7, 6);
    scene.add(sunKey);

    const horizonRim = new THREE.PointLight(0x38bdf8, 5.2, 28);
    horizonRim.position.set(-4.8, 1.2, 4.2);
    scene.add(horizonRim);

    const floodAmber = new THREE.PointLight(0xf59e0b, 3.8, 16);
    floodAmber.position.set(2.4, -0.8, 3.2);
    scene.add(floodAmber);

    const padCyan = new THREE.PointLight(0x2dd4bf, 3.2, 16);
    padCyan.position.set(-2.2, -1.0, 2.8);
    scene.add(padCyan);

    // Thruster flame point light — strictly 0 until liftoff!
    const thrusterLight = new THREE.PointLight(0xff8c2a, 0, 18);
    thrusterLight.position.set(0, -1.6, 1.2);
    scene.add(thrusterLight);

    // --- 1. Deep-Space Starfield ---
    const starCount = 1350;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const starColors = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xdbeafe),
      new THREE.Color(0x99f6e4),
      new THREE.Color(0xfef08a),
      new THREE.Color(0xe9d5ff),
    ];
    for (let i = 0; i < starCount; i += 1) {
      starPos[i * 3] = (Math.random() - 0.5) * 84;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 70;
      starPos[i * 3 + 2] = -4 - Math.random() * 88;
      const c = starColors[i % starColors.length];
      starCol[i * 3] = c.r;
      starCol[i * 3 + 1] = c.g;
      starCol[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.34,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const starsPoints = new THREE.Points(starGeo, starMat);
    scene.add(starsPoints);

    // --- 2. Hyper-Real Spiral "BriefiFy" Galaxy (hidden at start!) ---
    const galaxyGroup = new THREE.Group();
    galaxyGroup.visible = false;
    galaxyGroup.position.set(0.2, 2.2, -62);
    galaxyGroup.rotation.x = Math.PI * 0.24;
    galaxyGroup.rotation.z = -Math.PI * 0.08;

    const galCount = 3800;
    const galPos = new Float32Array(galCount * 3);
    const galCol = new Float32Array(galCount * 3);
    const coreColor = new THREE.Color(0xfffbeb);
    const innerGold = new THREE.Color(0xfbbf24);
    const armRose = new THREE.Color(0xf472b6);
    const outerCyan = new THREE.Color(0x2dd4bf);
    const deepIndigo = new THREE.Color(0x6366f1);

    for (let i = 0; i < galCount; i += 1) {
      const distNorm = Math.pow(Math.random(), 1.35);
      const r = distNorm * 13.5;
      const armIndex = i % 4;
      const branchAngle = (armIndex / 4) * Math.PI * 2;
      const twist = r * 0.68;
      const scatter = (Math.random() - 0.5) * (0.28 + r * 0.22);
      const vertThickness = (Math.random() - 0.5) * (0.9 * Math.exp(-r * 0.35) + 0.14);

      galPos[i * 3] = Math.cos(branchAngle + twist) * r + scatter;
      galPos[i * 3 + 1] = vertThickness;
      galPos[i * 3 + 2] = Math.sin(branchAngle + twist) * r + (Math.random() - 0.5) * (0.28 + r * 0.22);

      let col;
      if (r < 1.6) {
        col = coreColor.clone().lerp(innerGold, r / 1.6);
      } else if (r < 4.5) {
        col = innerGold.clone().lerp(armRose, (r - 1.6) / 2.9);
      } else if (r < 9.2) {
        col = armRose.clone().lerp(outerCyan, (r - 4.5) / 4.7);
      } else {
        col = outerCyan.clone().lerp(deepIndigo, (r - 9.2) / 4.3);
      }
      galCol[i * 3] = col.r;
      galCol[i * 3 + 1] = col.g;
      galCol[i * 3 + 2] = col.b;
    }

    const galGeo = new THREE.BufferGeometry();
    galGeo.setAttribute('position', new THREE.BufferAttribute(galPos, 3));
    galGeo.setAttribute('color', new THREE.BufferAttribute(galCol, 3));
    const galMat = new THREE.PointsMaterial({
      size: 0.36,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    galaxyGroup.add(new THREE.Points(galGeo, galMat));

    const coreBulgeMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xfde68a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreBulge = new THREE.Sprite(coreBulgeMat);
    coreBulge.scale.set(9.5, 5.2, 1);
    galaxyGroup.add(coreBulge);

    const outerNebulaMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xa855f7,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerNebula = new THREE.Sprite(outerNebulaMat);
    outerNebula.scale.set(22, 11, 1);
    galaxyGroup.add(outerNebula);
    scene.add(galaxyGroup);

    // --- 3. Real Grounded Steel Launchpad & Gantry Service Tower ---
    const launchpadGroup = new THREE.Group();
    scene.add(launchpadGroup);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.35,
      roughness: 0.72,
    });
    const gantrySteelMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.72,
      roughness: 0.36,
    });
    const gantryDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.65,
      roughness: 0.45,
    });
    const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const hazardRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    // Heavy Octagonal Launch Deck beneath rocket
    const deckGeo = new THREE.CylinderGeometry(2.15, 2.55, 0.36, 8);
    const deckMesh = new THREE.Mesh(deckGeo, concreteMat);
    deckMesh.position.y = -1.16;
    launchpadGroup.add(deckMesh);

    // Sub-pad Pier / Flame Trench Pedestal down into horizon
    const pierGeo = new THREE.BoxGeometry(3.4, 1.4, 2.8);
    const pierMesh = new THREE.Mesh(pierGeo, gantryDarkMat);
    pierMesh.position.y = -2.02;
    launchpadGroup.add(pierMesh);

    // Heavy Exhaust Blast Ring directly under the rocket bell nozzle
    const blastRingGeo = new THREE.TorusGeometry(0.68, 0.095, 14, 40);
    const blastRingMesh = new THREE.Mesh(blastRingGeo, gantrySteelMat);
    blastRingMesh.rotation.x = Math.PI / 2;
    blastRingMesh.position.y = -0.96;
    launchpadGroup.add(blastRingMesh);

    // 4 Articulated Hold-Down Clamps resting solidly against the rocket skirt!
    const clampPivotGroups = [];
    const clampArmGeo = new THREE.BoxGeometry(0.11, 0.62, 0.14);
    const clampPadGeo = new THREE.BoxGeometry(0.18, 0.14, 0.22);
    const clampAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

    clampAngles.forEach((ang) => {
      const radialHolder = new THREE.Group();
      radialHolder.rotation.y = ang;

      const pivot = new THREE.Group();
      pivot.position.set(0.86, -0.96, 0);

      const arm = new THREE.Mesh(clampArmGeo, gantrySteelMat);
      arm.position.set(-0.16, 0.28, 0);
      arm.rotation.z = 0.44; // Leans inward firmly cradling the rocket skirt
      pivot.add(arm);

      const pad = new THREE.Mesh(clampPadGeo, hazardRedMat);
      pad.position.set(-0.29, 0.53, 0);
      pivot.add(pad);

      radialHolder.add(pivot);
      launchpadGroup.add(radialHolder);
      clampPivotGroups.push(pivot);
    });

    // Pad Deck Perimeter Floodlight Posts
    const lampPostGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.34, 8);
    const lampHeadGeo = new THREE.SphereGeometry(0.065, 12, 12);
    [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].forEach((a) => {
      const lx = Math.cos(a) * 1.82;
      const lz = Math.sin(a) * 1.82;
      const post = new THREE.Mesh(lampPostGeo, gantryDarkMat);
      post.position.set(lx, -0.82, lz);
      launchpadGroup.add(post);

      const bulb = new THREE.Mesh(lampHeadGeo, amberBeaconMat);
      bulb.position.set(lx, -0.63, lz);
      launchpadGroup.add(bulb);
    });

    // Vertical Open-Truss Service Gantry Tower on the left of the rocket
    const towerX = -1.52;
    const towerHeight = 3.55;
    const colGeo = new THREE.CylinderGeometry(0.045, 0.055, towerHeight, 10);
    const crossGeo = new THREE.BoxGeometry(0.54, 0.045, 0.045);
    const towerOffsets = [
      [-0.24, -0.24],
      [0.24, -0.24],
      [-0.24, 0.24],
      [0.24, 0.24],
    ];
    towerOffsets.forEach(([ox, oz]) => {
      const col = new THREE.Mesh(colGeo, gantrySteelMat);
      col.position.set(towerX + ox, -1.0 + towerHeight / 2, oz);
      launchpadGroup.add(col);
    });
    for (let level = 0; level < 6; level += 1) {
      const ly = -0.68 + level * 0.58;
      const frontBar = new THREE.Mesh(crossGeo, gantryDarkMat);
      frontBar.position.set(towerX, ly, 0.24);
      launchpadGroup.add(frontBar);

      const backBar = new THREE.Mesh(crossGeo, gantryDarkMat);
      backBar.position.set(towerX, ly, -0.24);
      launchpadGroup.add(backBar);
    }

    // Tower top cap & blinking aviation strobe
    const capGeo = new THREE.BoxGeometry(0.68, 0.14, 0.68);
    const capMesh = new THREE.Mesh(capGeo, gantryDarkMat);
    capMesh.position.set(towerX, 2.55, 0);
    launchpadGroup.add(capMesh);

    const spireLightGeo = new THREE.SphereGeometry(0.075, 12, 12);
    const spireLight = new THREE.Mesh(spireLightGeo, hazardRedMat);
    spireLight.position.set(towerX, 2.72, 0);
    launchpadGroup.add(spireLight);

    // Articulated Umbilical Fuel / Crew Swing Arm attached to rocket hull until liftoff
    const swingArmPivot = new THREE.Group();
    swingArmPivot.position.set(towerX + 0.26, 1.18, 0);
    const swingArmBarGeo = new THREE.BoxGeometry(0.86, 0.11, 0.12);
    const swingArmMesh = new THREE.Mesh(swingArmBarGeo, gantrySteelMat);
    swingArmMesh.position.set(0.43, 0, 0);
    swingArmPivot.add(swingArmMesh);

    const swingTipGeo = new THREE.BoxGeometry(0.14, 0.17, 0.22);
    const swingTipMesh = new THREE.Mesh(swingTipGeo, amberBeaconMat);
    swingTipMesh.position.set(0.84, 0, 0);
    swingArmPivot.add(swingTipMesh);
    launchpadGroup.add(swingArmPivot);

    // --- 4. Realistic Multi-Stage Aerospace Spaceship Resting on Stand ---
    const rocketGroup = new THREE.Group();
    rocketGroup.position.set(0, 0.52, 0); // Solidly cradled inside clamps (no floating!)
    scene.add(rocketGroup);

    const pearlWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.38,
      roughness: 0.28,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.78,
      roughness: 0.24,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.65,
      roughness: 0.36,
    });
    const redAccentMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x450a0a,
      emissiveIntensity: 0.3,
      metalness: 0.42,
      roughness: 0.28,
    });

    const hullProfile = [
      new THREE.Vector2(0.001, 2.02),
      new THREE.Vector2(0.08, 1.94),
      new THREE.Vector2(0.22, 1.72),
      new THREE.Vector2(0.36, 1.42),
      new THREE.Vector2(0.44, 1.12),
      new THREE.Vector2(0.46, 0.88),
      new THREE.Vector2(0.46, -0.78),
      new THREE.Vector2(0.51, -0.96),
      new THREE.Vector2(0.42, -0.96),
      new THREE.Vector2(0.001, -0.96),
    ];
    const hullGeo = new THREE.LatheGeometry(hullProfile, 40);
    const hullMesh = new THREE.Mesh(hullGeo, pearlWhiteMat);
    rocketGroup.add(hullMesh);

    const tipProfile = [
      new THREE.Vector2(0.001, 2.03),
      new THREE.Vector2(0.085, 1.94),
      new THREE.Vector2(0.19, 1.78),
      new THREE.Vector2(0.001, 1.78),
    ];
    const tipGeo = new THREE.LatheGeometry(tipProfile, 32);
    const tipMesh = new THREE.Mesh(tipGeo, redAccentMat);
    rocketGroup.add(tipMesh);

    const interstageGeo = new THREE.CylinderGeometry(0.465, 0.465, 0.22, 36);
    const interstageMesh = new THREE.Mesh(interstageGeo, carbonMat);
    interstageMesh.position.y = 0.72;
    rocketGroup.add(interstageMesh);

    const stripeGeo = new THREE.CylinderGeometry(0.466, 0.466, 0.075, 36);
    const stripeMesh = new THREE.Mesh(stripeGeo, redAccentMat);
    stripeMesh.position.y = -0.52;
    rocketGroup.add(stripeMesh);

    const frameGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 28);
    const frameMesh = new THREE.Mesh(frameGeo, steelMat);
    frameMesh.rotation.x = Math.PI / 2;
    frameMesh.position.set(0, 0.34, 0.41);
    rocketGroup.add(frameMesh);

    const glassGeo = new THREE.SphereGeometry(0.135, 22, 22);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.7,
      metalness: 0.3,
      roughness: 0.1,
    });
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.scale.set(1, 1, 0.55);
    glassMesh.position.set(0, 0.34, 0.46);
    rocketGroup.add(glassMesh);

    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0.18);
    finShape.quadraticCurveTo(0.28, -0.1, 0.56, -0.56);
    finShape.lineTo(0.56, -0.84);
    finShape.lineTo(0.02, -0.72);
    finShape.closePath();

    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    finGeo.translate(0, 0, -0.024);

    for (let i = 0; i < 4; i += 1) {
      const finHolder = new THREE.Group();
      finHolder.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
      const fin = new THREE.Mesh(finGeo, carbonMat);
      fin.position.set(0.45, -0.22, 0);
      finHolder.add(fin);
      rocketGroup.add(finHolder);
    }

    const bellProfile = [
      new THREE.Vector2(0.12, -0.94),
      new THREE.Vector2(0.18, -1.04),
      new THREE.Vector2(0.29, -1.24),
      new THREE.Vector2(0.33, -1.36),
      new THREE.Vector2(0.29, -1.36),
      new THREE.Vector2(0.16, -1.06),
    ];
    const nozzleGeo = new THREE.LatheGeometry(bellProfile, 32);
    const nozzleMesh = new THREE.Mesh(nozzleGeo, steelMat);
    rocketGroup.add(nozzleMesh);

    const vernierGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.18, 16);
    [-0.36, 0.36].forEach((vx) => {
      const v = new THREE.Mesh(vernierGeo, steelMat);
      v.position.set(vx, -1.04, 0);
      rocketGroup.add(v);
    });

    // --- 5. Realistic Multi-Layer Rocket Fire (HIDDEN UNTIL LAUNCH!) ---
    const flameGroup = new THREE.Group();
    flameGroup.visible = false;
    flameGroup.position.y = -1.35;
    rocketGroup.add(flameGroup);

    const flameOuterGeo = new THREE.ConeGeometry(0.42, 2.35, 28, 1, true);
    flameOuterGeo.translate(0, -1.17, 0);
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    flameGroup.add(flameOuter);

    const flameMidGeo = new THREE.ConeGeometry(0.27, 1.72, 24, 1, true);
    flameMidGeo.translate(0, -0.86, 0);
    const flameMidMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameMid = new THREE.Mesh(flameMidGeo, flameMidMat);
    flameGroup.add(flameMid);

    const flameCoreGeo = new THREE.ConeGeometry(0.14, 0.95, 20);
    flameCoreGeo.translate(0, -0.47, 0);
    const flameCoreMat = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameCore = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    flameGroup.add(flameCore);

    const fireCount = 320;
    const firePos = new Float32Array(fireCount * 3);
    const fireCol = new Float32Array(fireCount * 3);
    const fireVel = [];
    const colHot = new THREE.Color(0xfffbeb);
    const colFlame = new THREE.Color(0xff7711);
    const colEmber = new THREE.Color(0xdc2626);

    for (let i = 0; i < fireCount; i += 1) {
      firePos[i * 3] = 0;
      firePos[i * 3 + 1] = -1.35;
      firePos[i * 3 + 2] = 0;
      fireVel.push({
        vx: (Math.random() - 0.5) * 0.08,
        vy: -(0.16 + Math.random() * 0.28),
        vz: (Math.random() - 0.5) * 0.08,
      });
      const c = i % 3 === 0 ? colHot : i % 3 === 1 ? colFlame : colEmber;
      fireCol[i * 3] = c.r;
      fireCol[i * 3 + 1] = c.g;
      fireCol[i * 3 + 2] = c.b;
    }
    const fireGeo = new THREE.BufferGeometry();
    fireGeo.setAttribute('position', new THREE.BufferAttribute(firePos, 3));
    fireGeo.setAttribute('color', new THREE.BufferAttribute(fireCol, 3));
    const fireMat = new THREE.PointsMaterial({
      size: 0.42,
      map: fireTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fireParticles = new THREE.Points(fireGeo, fireMat);
    fireParticles.visible = false;
    scene.add(fireParticles);

    let flightElapsed = 0;
    let galaxyElapsed = 0;
    let lastTime = performance.now();

    const animate = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const cur = stageRef.current;

      // Aviation strobe blink on tower spire
      spireLight.visible = Math.sin(now * 0.005) > -0.25;

      if (cur === 'ready') {
        // Locked solidly onto physical launch stand (zero air-floating, zero fire!)
        flameGroup.visible = false;
        fireParticles.visible = false;
        thrusterLight.intensity = 0;
        galaxyGroup.visible = false;
        rocketGroup.position.set(0, 0.52, 0);
        rocketGroup.rotation.set(0, 0.22, 0);
      } else if (cur === 'countdown') {
        // 3..2..1 Countdown: clamps stay engaged, swing arm waits, ZERO fire until liftoff!
        flameGroup.visible = false;
        fireParticles.visible = false;
        thrusterLight.intensity = 0;
        galaxyGroup.visible = false;
        rocketGroup.position.set(0, 0.52, 0);
      } else if (cur === 'liftoff') {
        flightElapsed += dt;
        const p = Math.min(1, flightElapsed / 2.15);
        const accel = p * p;

        // Release umbilical swing arm & radial hold-down clamps cleanly at T-0!
        const releaseEase = Math.min(1, flightElapsed / 0.42);
        swingArmPivot.rotation.y = releaseEase * 1.15;
        clampPivotGroups.forEach((pivot) => {
          pivot.rotation.z = -releaseEase * 0.65;
        });

        // Drop launchpad platform & tower below as rocket accelerates upward into space
        launchpadGroup.position.y = -accel * 18;

        // Reveal distant spiral galaxy quietly ahead along the exact flight vector
        if (p > 0.55) {
          const preReveal = (p - 0.55) / 0.45;
          galaxyGroup.visible = true;
          galaxyGroup.position.set(0.08, 12.2, -38.5);
          galaxyGroup.rotation.x = Math.PI * 0.28;
          galaxyGroup.rotation.z = -Math.PI * 0.08;
          galaxyGroup.rotation.y += dt * 0.2;
          galMat.opacity = preReveal * 0.45;
          coreBulgeMat.opacity = preReveal * 0.24;
          outerNebulaMat.opacity = preReveal * 0.16;
        } else {
          galaxyGroup.visible = false;
        }

        // Erupt realistic turbulent multi-layer rocket fire!
        flameGroup.visible = true;
        fireParticles.visible = true;
        flameOuterMat.opacity = 0.78;
        flameMidMat.opacity = 0.88;
        fireMat.opacity = 0.94;
        thrusterLight.intensity = 12 + Math.random() * 5;

        const turb = 0.86 + Math.random() * 0.28;
        flameOuter.scale.set(1.0 * turb, (1.1 + accel * 1.15) * (0.9 + Math.random() * 0.25), 1.0 * turb);
        flameMid.scale.set(0.95 * turb, (1.05 + accel * 0.9) * turb, 0.95 * turb);
        flameCore.scale.set(1.0, 0.9 + Math.random() * 0.22, 1.0);

        // Rocket climbs upward-and-forward (+Y, -Z) pitched cleanly into its trajectory
        rocketGroup.position.x = 0;
        rocketGroup.position.y = 0.52 + accel * 7.2;
        rocketGroup.position.z = -accel * 13.5;
        rocketGroup.rotation.x = -accel * 0.68;
        rocketGroup.rotation.y += dt * (0.65 + accel * 1.35);
        rocketGroup.scale.setScalar(Math.max(0.44, 1 - accel * 0.56));

        const shake = Math.max(0, (1 - p * 1.35) * 0.06);
        camera.position.x = (Math.random() - 0.5) * shake;
        camera.position.y = 0.35 + accel * 3.8 + (Math.random() - 0.5) * shake;
        camera.position.z = 9.8 - accel * 6.8;
        camera.lookAt(0, 0.5 + accel * 6.2, -accel * 13.5);

        const posArr = starGeo.attributes.position.array;
        for (let i = 0; i < starCount; i += 1) {
          posArr[i * 3 + 1] -= dt * (8 + accel * 34);
          posArr[i * 3 + 2] += dt * (2 + accel * 16);
          if (posArr[i * 3 + 1] < -35) posArr[i * 3 + 1] = 35;
          if (posArr[i * 3 + 2] > 6) posArr[i * 3 + 2] = -84;
        }
        starGeo.attributes.position.needsUpdate = true;

        const fArr = fireGeo.attributes.position.array;
        for (let i = 0; i < fireCount; i += 1) {
          fArr[i * 3] += fireVel[i].vx;
          fArr[i * 3 + 1] += fireVel[i].vy * (1.2 + accel * 2.2);
          fArr[i * 3 + 2] += fireVel[i].vz;
          if (fArr[i * 3 + 1] < rocketGroup.position.y - 4.8 || Math.abs(fArr[i * 3]) > 1.6) {
            fArr[i * 3] = rocketGroup.position.x + (Math.random() - 0.5) * 0.26;
            fArr[i * 3 + 1] = rocketGroup.position.y - 1.35;
            fArr[i * 3 + 2] = rocketGroup.position.z + (Math.random() - 0.5) * 0.26;
          }
        }
        fireGeo.attributes.position.needsUpdate = true;
      } else if (cur === 'galaxy') {
        galaxyElapsed += dt;
        const g = Math.min(1, galaxyElapsed / 1.95);
        const gEase = g * (2 - g); // smooth deceleration into galactic core
        launchpadGroup.visible = false;

        // Keep Briefify galaxy positioned ahead along flight path & bring arms forward slightly
        galaxyGroup.visible = true;
        galaxyGroup.rotation.x = Math.PI * 0.28;
        galaxyGroup.rotation.z = -Math.PI * 0.08;
        galaxyGroup.rotation.y += dt * 0.28;
        galaxyGroup.position.x = 0.08;
        galaxyGroup.position.y = 12.2 - gEase * 0.8;
        galaxyGroup.position.z = -38.5 + gEase * 6.5;
        galMat.opacity = Math.min(0.96, 0.45 + gEase * 0.51);
        coreBulgeMat.opacity = Math.min(0.9, 0.24 + gEase * 0.66);
        outerNebulaMat.opacity = Math.min(0.42, 0.16 + gEase * 0.26);
        coreBulge.scale.set(9.5 + gEase * 3.0, 5.2 + gEase * 1.8, 1);

        // Continue rocket strictly along its upward-forward (+Y, -Z) vector directly INSIDE core!
        rocketGroup.position.x = gEase * 0.08;
        rocketGroup.position.y = 7.72 + gEase * 3.68;
        rocketGroup.position.z = -13.5 - gEase * 18.5;
        rocketGroup.rotation.x = -0.68 - gEase * 0.4;
        rocketGroup.rotation.y += dt * 1.45;
        rocketGroup.scale.setScalar(Math.max(0.13, 0.44 - gEase * 0.31));

        flameGroup.visible = true;
        fireParticles.visible = true;
        const fadeIntoCore = g > 0.8 ? Math.max(0.18, 1 - (g - 0.8) / 0.2) : 1;
        flameOuterMat.opacity = 0.78 * fadeIntoCore;
        flameMidMat.opacity = 0.88 * fadeIntoCore;
        fireMat.opacity = 0.9 * fadeIntoCore;
        thrusterLight.intensity = (11 + Math.random() * 4) * fadeIntoCore;

        const turb = 0.88 + Math.random() * 0.22;
        flameOuter.scale.set(turb, 1.45 * turb, turb);
        flameMid.scale.set(turb, 1.2 * turb, turb);

        // Smooth camera dive trailing rocket toward the spiral galaxy center (zero snap!)
        camera.position.x += (0.04 - camera.position.x) * 0.08;
        camera.position.y = 4.15 + gEase * 4.45;
        camera.position.z = 3.0 - gEase * 14.5;
        camera.lookAt(0.08 * gEase, 6.7 + gEase * 4.7, -13.5 - gEase * 18.5);

        const posArr = starGeo.attributes.position.array;
        for (let i = 0; i < starCount; i += 1) {
          posArr[i * 3 + 1] -= dt * 14;
          posArr[i * 3 + 2] += dt * 24;
          if (posArr[i * 3 + 1] < -35) posArr[i * 3 + 1] = 35;
          if (posArr[i * 3 + 2] > 6) posArr[i * 3 + 2] = -84;
        }
        starGeo.attributes.position.needsUpdate = true;
      } else {
        // Welcome & exiting: rocket continues gently deeper inside the bright core
        rocketGroup.position.z = Math.max(-35.5, rocketGroup.position.z - dt * 1.6);
        rocketGroup.scale.setScalar(Math.max(0.05, rocketGroup.scale.x - dt * 0.06));
        flameOuterMat.opacity = Math.max(0, flameOuterMat.opacity - dt * 1.4);
        flameMidMat.opacity = Math.max(0, flameMidMat.opacity - dt * 1.4);
        if (flameOuterMat.opacity <= 0.02) flameGroup.visible = false;
        fireParticles.visible = false;
        thrusterLight.intensity = 0;
        galaxyGroup.visible = true;
        galaxyGroup.rotation.y += dt * 0.18;
      }

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(animate);
    };

    frameId = requestAnimationFrame(animate);

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      glowTex.dispose();
      fireTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      galGeo.dispose();
      galMat.dispose();
      coreBulgeMat.dispose();
      outerNebulaMat.dispose();
      deckGeo.dispose();
      pierGeo.dispose();
      blastRingGeo.dispose();
      clampArmGeo.dispose();
      clampPadGeo.dispose();
      lampPostGeo.dispose();
      lampHeadGeo.dispose();
      colGeo.dispose();
      crossGeo.dispose();
      capGeo.dispose();
      spireLightGeo.dispose();
      swingArmBarGeo.dispose();
      swingTipGeo.dispose();
      hullGeo.dispose();
      tipGeo.dispose();
      interstageGeo.dispose();
      stripeGeo.dispose();
      frameGeo.dispose();
      glassGeo.dispose();
      glassMat.dispose();
      finGeo.dispose();
      nozzleGeo.dispose();
      vernierGeo.dispose();
      flameOuterGeo.dispose();
      flameOuterMat.dispose();
      flameMidGeo.dispose();
      flameMidMat.dispose();
      flameCoreGeo.dispose();
      flameCoreMat.dispose();
      fireGeo.dispose();
      fireMat.dispose();
      concreteMat.dispose();
      gantrySteelMat.dispose();
      gantryDarkMat.dispose();
      amberBeaconMat.dispose();
      hazardRedMat.dispose();
      pearlWhiteMat.dispose();
      steelMat.dispose();
      carbonMat.dispose();
      redAccentMat.dispose();
      renderer.dispose();
    };
  }, []);

  const handleStart = () => {
    if (stageRef.current !== 'ready') return;
    soundFx.playButtonTap();
    setStageBoth('countdown');

    // Unified rAF clock locks each visual 3·2·1 snap directly to its audio transient (600ms/beat)
    const startMs = performance.now();
    let firedStep = 4;

    const tickCountdown = (now) => {
      const elapsed = now - startMs;
      if (elapsed >= 80 && firedStep === 4) {
        firedStep = 3;
        setCountdownVal(3);
        soundFx.playCountdownBeep(3);
      } else if (elapsed >= 680 && firedStep === 3) {
        firedStep = 2;
        setCountdownVal(2);
        soundFx.playCountdownBeep(2);
      } else if (elapsed >= 1280 && firedStep === 2) {
        firedStep = 1;
        setCountdownVal(1);
        soundFx.playCountdownBeep(1);
      } else if (elapsed >= 1880 && firedStep === 1) {
        firedStep = 0;
        countdownRafRef.current = 0;
        setCountdownVal(null);
        setStageBoth('liftoff');
        soundFx.playRocketLaunch(4.2);
        return;
      }
      countdownRafRef.current = requestAnimationFrame(tickCountdown);
    };

    countdownRafRef.current = requestAnimationFrame(tickCountdown);

    const tGalaxy = setTimeout(() => {
      setStageBoth('galaxy');
    }, 4030);

    const tWelcome = setTimeout(() => {
      setStageBoth('welcome');
    }, 5980);

    const tExit = setTimeout(() => {
      setStageBoth('exiting');
    }, 7750);

    const tDone = setTimeout(() => {
      onComplete();
    }, 8300);

    timersRef.current.push(tGalaxy, tWelcome, tExit, tDone);
  };

  const isBlurred = stage === 'welcome' || stage === 'exiting';
  const isDeepSpaceFlight = stage === 'liftoff' || stage === 'galaxy' || stage === 'welcome' || stage === 'exiting';

  return (
    <div
      className={`rocket-launch-overlay ${stage === 'exiting' ? 'exiting' : ''} ${
        isDeepSpaceFlight ? 'space-flight' : 'pad-twilight'
      }`}
    >
      {/* Dynamic Atmospheric Twilight Pad Sky -> Deep Starry Cosmos Backdrop */}
      <div className={`intro-sky-backdrop ${isBlurred ? 'blurred' : ''}`} aria-hidden="true">
        <div className="intro-horizon-limb" />
      </div>

      <div
        ref={hostRef}
        className={`rocket-canvas-wrap ${isBlurred ? 'blurred' : ''}`}
      />

      {webglFallback && (
        <div className={`rocket-fallback-stage ${stage} ${isBlurred ? 'blurred' : ''}`}>
          <svg viewBox="0 0 180 250" width="150" height="220">
            {/* Simple fallback gantry stand */}
            <rect x="34" y="190" width="112" height="14" rx="3" fill="#334155" />
            <rect x="44" y="54" width="10" height="136" fill="#475569" />
            <line x1="54" y1="78" x2="72" y2="78" stroke="#64748b" strokeWidth="4" />
            <path d="M90 22 C106 48 114 72 114 98 L114 158 L66 158 L66 98 C66 72 74 48 90 22 Z" fill="#f8fafc" />
            <path d="M90 22 C97 34 102 46 104 56 L76 56 C78 46 83 34 90 22 Z" fill="#dc2626" />
            <circle cx="90" cy="106" r="11" fill="#38bdf8" stroke="#64748b" strokeWidth="3.5" />
            <polygon points="66,128 44,168 66,158" fill="#0f172a" />
            <polygon points="114,128 136,168 114,158" fill="#0f172a" />
            <polygon points="78,158 102,158 97,176 83,176" fill="#64748b" />
            {(stage === 'liftoff' || stage === 'galaxy') && (
              <polygon points="80,176 100,176 90,224" fill="#fb923c" />
            )}
          </svg>
        </div>
      )}

      {/* Symmetrical Top Text "READY TO GO" (vanishes immediately on clicking START) */}
      {stage === 'ready' && (
        <div className="ready-top-banner">
          <span className="ready-top-text">READY TO GO</span>
        </div>
      )}

      {/* Symmetrical Larger Circular Red START Button Directly Below the Rocket */}
      {stage === 'ready' && (
        <div className="rocket-launch-hud">
          <button
            type="button"
            className="rocket-start-btn"
            aria-label="Start rocket launch"
            onClick={handleStart}
          >
            <span className="rocket-start-inner">START</span>
          </button>
        </div>
      )}

      {/* Center Screen 3 · 2 · 1 Countdown */}
      {stage === 'countdown' && countdownVal !== null && (
        <div key={countdownVal} className="launch-countdown-center" role="status">
          <span className="countdown-digit">{countdownVal}</span>
        </div>
      )}

      {/* Blurred Background + Centered Welcome Banner */}
      {(stage === 'welcome' || stage === 'exiting') && (
        <div className="galaxy-welcome-banner" role="status">
          <h2 className="welcome-galaxy-title">
            Welcome to <span className="welcome-brand-vice">Briefify</span>
          </h2>
          <svg className="welcome-flare-line" viewBox="0 0 280 18" width="260" height="18" aria-hidden="true">
            <defs>
              <linearGradient id="welcomeFlareGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0" />
                <stop offset="35%" stopColor="#2dd4bf" stopOpacity="0.9" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="1" />
                <stop offset="65%" stopColor="#ff6eb4" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#ff6eb4" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1="0" y1="9" x2="280" y2="9" stroke="url(#welcomeFlareGrad)" strokeWidth="2" />
            <circle cx="140" cy="9" r="3" fill="#ffffff" />
          </svg>
        </div>
      )}
    </div>
  );
}
