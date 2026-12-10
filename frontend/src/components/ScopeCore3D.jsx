import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ScopeCore3D({ score, color }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({ score, color });

  useEffect(() => {
    stateRef.current = { score, color };
  }, [score, color]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
      });
    } catch {
      return;
    }

    const size = 380;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(size, size);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
    camera.position.z = 5.9;

    const group = new THREE.Group();
    scene.add(group);

    // Outer orbital ring framing the radial wheel
    const outerGeo = new THREE.TorusGeometry(2.14, 0.02, 12, 96);
    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.58,
    });
    const outerRing = new THREE.Mesh(outerGeo, outerMat);
    outerRing.rotation.x = 0.28;
    group.add(outerRing);

    // Secondary tilted gyroscope ring
    const midGeo = new THREE.TorusGeometry(2.32, 0.014, 12, 96);
    const midMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#2dd4bf'),
      transparent: true,
      opacity: 0.35,
    });
    const midRing = new THREE.Mesh(midGeo, midMat);
    midRing.rotation.y = 0.45;
    group.add(midRing);

    // Orbiting energy particles around the wheel perimeter
    const pCount = 56;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i += 1) {
      const a = (i / pCount) * Math.PI * 2;
      const rad = 2.22 + (Math.random() - 0.5) * 0.24;
      pPos[i * 3] = Math.cos(a) * rad;
      pPos[i * 3 + 1] = Math.sin(a) * rad;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 0.35;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: new THREE.Color(color),
      size: 0.055,
      transparent: true,
      opacity: 0.8,
    });
    const particles = new THREE.Points(pGeo, pMat);
    group.add(particles);

    let rafId = 0;
    const targetColor = new THREE.Color();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const { score: s, color: c } = stateRef.current;
      const speed = 0.0035 + (s / 100) * 0.007;

      targetColor.set(c);
      outerMat.color.lerp(targetColor, 0.08);
      pMat.color.lerp(targetColor, 0.08);

      outerRing.rotation.z += speed;
      outerRing.rotation.y += speed * 0.4;
      midRing.rotation.z -= speed * 0.85;
      midRing.rotation.x += speed * 0.5;
      particles.rotation.z += speed * 0.65;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      outerGeo.dispose();
      outerMat.dispose();
      midGeo.dispose();
      midMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="radial-three-canvas" />;
}
