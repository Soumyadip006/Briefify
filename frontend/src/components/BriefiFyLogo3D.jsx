import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export default function BriefiFyLogo3D({ size = 46 }) {
  const hostRef = useRef(null);
  const hoverRef = useRef({ active: false, nx: 0, ny: 0 });
  const [fallbackSvg, setFallbackSvg] = useState(false);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return undefined;

    let renderer;
    let frameId = 0;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setFallbackSvg(true);
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0, 4.9);

    const logoGroup = new THREE.Group();
    scene.add(logoGroup);

    // Clean balanced rim lighting
    scene.add(new THREE.AmbientLight(0xe2e8f0, 1.1));

    const pinkLight = new THREE.PointLight(0xff6eb4, 4.8, 18);
    pinkLight.position.set(2.2, 1.8, 2.6);
    scene.add(pinkLight);

    const tealLight = new THREE.PointLight(0x2dd4bf, 4.4, 18);
    tealLight.position.set(-2.2, -1.6, 2.2);
    scene.add(tealLight);

    // Simple sleek faceted prism core
    const coreGeo = new THREE.OctahedronGeometry(0.95, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff6eb4,
      emissive: 0x311042,
      emissiveIntensity: 0.38,
      metalness: 0.45,
      roughness: 0.22,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.scale.set(0.85, 1.15, 0.85);
    logoGroup.add(coreMesh);

    // Single thin subtle teal ring
    const ringGeo = new THREE.TorusGeometry(1.36, 0.045, 12, 48);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x0f766e,
      emissiveIntensity: 0.35,
      metalness: 0.65,
      roughness: 0.24,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI * 0.34;
    ring.rotation.y = Math.PI * 0.12;
    logoGroup.add(ring);

    let lastT = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;

      // Calm, minimal rotation + gentle hover tilt
      const speed = hoverRef.current.active ? 0.72 : 0.36;
      coreMesh.rotation.y += dt * speed;
      logoGroup.position.y = Math.sin(now * 0.0016) * 0.07;

      const targetX = hoverRef.current.active ? hoverRef.current.ny * 0.24 : 0;
      const targetY = hoverRef.current.active ? hoverRef.current.nx * 0.28 : 0;
      logoGroup.rotation.x += (targetX - logoGroup.rotation.x) * 0.08;
      logoGroup.rotation.y += (targetY - logoGroup.rotation.y) * 0.08;

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      coreGeo.dispose();
      coreMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
    };
  }, [size]);

  if (fallbackSvg) {
    return (
      <div
        className="briefify-logo-3d"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 46 46" width={size - 2} height={size - 2}>
          <ellipse cx="23" cy="23" rx="18" ry="7" fill="none" stroke="#5eead4" strokeWidth="1.6" transform="rotate(-20 23 23)" />
          <polygon points="23,6 33,23 23,40 13,23" fill="#ff6eb4" stroke="#ffffff" strokeWidth="1.1" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className="briefify-logo-3d"
      style={size !== 46 ? { width: size, height: size } : undefined}
      aria-hidden="true"
      onMouseEnter={() => {
        hoverRef.current.active = true;
      }}
      onMouseLeave={() => {
        hoverRef.current.active = false;
        hoverRef.current.nx = 0;
        hoverRef.current.ny = 0;
      }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        hoverRef.current.nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        hoverRef.current.ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      }}
    />
  );
}
