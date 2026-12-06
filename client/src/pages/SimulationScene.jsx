import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const vertexShader = `
  uniform float uTime;
  varying vec2 vUv;
  varying float vWave;
  void main() {
    vUv = uv;
    vec3 displaced = position;
    float wave = sin(position.x * 2.8 + uTime * 1.35) * 0.035
      + cos(position.y * 3.2 - uTime * 1.1) * 0.022;
    displaced.z += wave;
    vWave = wave;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform float uStress;
  uniform vec3 uSafe;
  uniform vec3 uWatch;
  uniform vec3 uCritical;
  varying vec2 vUv;
  varying float vWave;
  void main() {
    vec3 color = mix(uSafe, uWatch, smoothstep(0.28, 0.68, uStress));
    color = mix(color, uCritical, smoothstep(0.68, 0.98, uStress));
    float grid = step(0.985, fract(vUv.x * 18.0)) + step(0.985, fract(vUv.y * 12.0));
    float shimmer = 0.06 * sin(uTime * 2.0 + vUv.x * 24.0 + vWave * 40.0);
    gl_FragColor = vec4(color + shimmer + grid * 0.12, 0.82);
  }
`;

function Basin({ level, stress }) {
  const surface = useRef(null);
  const targetLevel = useRef(level);
  const targetStress = useRef(stress);
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStress: { value: stress },
      uSafe: { value: new THREE.Color('#10b981') },
      uWatch: { value: new THREE.Color('#f59e0b') },
      uCritical: { value: new THREE.Color('#ef4444') }
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false
  }), []);

  targetLevel.current = level;
  targetStress.current = stress;

  useEffect(() => () => material.dispose(), [material]);
  useFrame((state, delta) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uStress.value = THREE.MathUtils.damp(material.uniforms.uStress.value, targetStress.current, 3, delta);
    if (surface.current) {
      surface.current.position.y = THREE.MathUtils.damp(surface.current.position.y, targetLevel.current, 3, delta);
    }
  });

  return <>
    <mesh position={[0, -0.83, 0]} receiveShadow>
      <boxGeometry args={[4.8, 0.2, 2.8]} />
      <meshStandardMaterial color="#17263a" metalness={0.25} roughness={0.72} />
    </mesh>
    <mesh position={[-2.15, -0.32, 0]}>
      <boxGeometry args={[0.42, 1.15, 2.8]} />
      <meshStandardMaterial color="#263448" roughness={0.8} />
    </mesh>
    <mesh position={[2.15, -0.32, 0]}>
      <boxGeometry args={[0.42, 1.15, 2.8]} />
      <meshStandardMaterial color="#263448" roughness={0.8} />
    </mesh>
    <mesh ref={surface} rotation={[-Math.PI / 2, 0, 0]} position={[0, level, 0]}>
      <planeGeometry args={[3.9, 2.45, 54, 34]} />
      <primitive object={material} attach="material" />
    </mesh>
    <gridHelper args={[5.2, 18, '#155e75', '#1e293b']} position={[0, -0.7, 0]} />
  </>;
}

export default function SimulationScene({ level, stress }) {
  return <div className="simulation-webgl">
    <Canvas
      camera={{ position: [4.1, 3.3, 5.2], fov: 40 }}
      dpr={[1, 1.25]}
      gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
      onCreated={({ camera }) => camera.lookAt(0, -0.1, 0)}
    >
      <ambientLight intensity={1.4} />
      <directionalLight position={[3, 5, 3]} intensity={1.2} color="#bae6fd" />
      <Basin level={level} stress={stress} />
    </Canvas>
  </div>;
}
