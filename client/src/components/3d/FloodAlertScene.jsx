import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';

const stateColors = {
  idle: '#06b6d4',
  typing: '#22d3ee',
  loading: '#6366f1',
  error: '#ef4444',
  success: '#10b981'
};

const landPolygons = [
  [[-168, 72], [-140, 74], [-125, 60], [-110, 58], [-96, 49], [-83, 51], [-62, 45], [-53, 25], [-80, 8], [-95, 15], [-108, 23], [-118, 29], [-130, 51], [-150, 58]],
  [[-81, 12], [-66, 8], [-50, -3], [-35, -12], [-48, -30], [-55, -52], [-68, -56], [-75, -40], [-80, -14]],
  [[-52, 60], [-43, 82], [-23, 80], [-19, 62], [-35, 57]],
  [[-11, 36], [-10, 58], [15, 70], [45, 72], [70, 72], [93, 78], [127, 70], [160, 63], [178, 52], [150, 45], [135, 35], [120, 20], [110, 5], [92, 8], [85, 20], [70, 22], [55, 25], [45, 40], [30, 40], [15, 38]],
  [[-18, 37], [10, 37], [32, 30], [50, 12], [44, -11], [32, -31], [17, -35], [8, -18], [-5, -2], [-16, 14]],
  [[112, -10], [154, -11], [153, -39], [134, -45], [115, -34]],
  [[47, -13], [51, -14], [50, -25], [46, -24]],
  [[129, 32], [142, 45], [146, 36], [138, 30]],
  [[-9, 58], [2, 59], [1, 50], [-7, 50]]
];

const pointVertexShader = `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPointScale;
  uniform float uPulse;
  uniform float uWave;
  varying float vAlpha;
  void main() {
    float waveA = sin(position.x * 10.0 + uTime * 1.2) * cos(position.z * 8.0 - uTime * 0.8);
    float waveB = sin(position.y * 7.0 - uTime * 0.55 + position.x * 3.0);
    vec3 displacedPosition = position + normalize(position) * (waveA * 0.004 + waveB * 0.002) * uWave;
    vec4 viewPosition = modelViewMatrix * vec4(displacedPosition, 1.0);
    float twinkle = 0.62 + 0.38 * sin(uTime * 1.6 + aPhase * 6.28318);
    vAlpha = twinkle * uPulse;
    gl_PointSize = aSize * uPointScale / max(1.0, -viewPosition.z);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const pointFragmentShader = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float distanceFromCenter = length(gl_PointCoord - vec2(0.5));
    float point = smoothstep(0.5, 0.12, distanceFromCenter);
    if (point < 0.02) discard;
    gl_FragColor = vec4(uColor, point * vAlpha);
  }
`;

const arcVertexShader = `
  varying vec2 vUv;
  varying float vPhase;
  attribute float aPhase;
  void main() {
    vUv = uv;
    vPhase = aPhase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const arcFragmentShader = `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uIntensity;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vPhase;
  void main() {
    float travel = fract(vUv.x - uTime * uSpeed + vPhase);
    float pulse = pow(max(0.0, 1.0 - abs(travel - 0.5) * 7.0), 2.0);
    float baseLine = 0.12 + 0.18 * uIntensity;
    float glow = baseLine + pulse * uIntensity;
    gl_FragColor = vec4(uColor * glow, min(0.95, baseLine + pulse * 0.75));
  }
`;

const atmosphereVertexShader = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const atmosphereFragmentShader = `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.4);
    gl_FragColor = vec4(uColor, fresnel * uIntensity);
  }
`;

function isInsidePolygon(longitude, latitude, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const crosses = (yi > latitude) !== (yj > latitude)
      && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function surfacePoint(longitude, latitude, radius = 1) {
  const longitudeRadians = THREE.MathUtils.degToRad(longitude);
  const latitudeRadians = THREE.MathUtils.degToRad(latitude);
  return new THREE.Vector3(
    -radius * Math.cos(latitudeRadians) * Math.cos(longitudeRadians),
    radius * Math.sin(latitudeRadians),
    radius * Math.cos(latitudeRadians) * Math.sin(longitudeRadians)
  );
}

function createLandGeometry() {
  const positions = [];
  const sizes = [];
  const phases = [];
  for (let i = 0; i < 14500; i += 1) {
    const longitude = Math.random() * 360 - 180;
    const latitude = Math.asin(Math.random() * 2 - 1) * 180 / Math.PI;
    if (!landPolygons.some(polygon => isInsidePolygon(longitude, latitude, polygon))) continue;
    const point = surfacePoint(longitude, latitude, 1.012);
    positions.push(point.x, point.y, point.z);
    sizes.push(1.1 + Math.random() * 1.25);
    phases.push(Math.random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  return geometry;
}

function createArcGeometries() {
  return Array.from({ length: 18 }, () => {
    const start = surfacePoint(Math.random() * 360 - 180, Math.random() * 140 - 70, 1.02);
    let end = surfacePoint(Math.random() * 360 - 180, Math.random() * 140 - 70, 1.02);
    let attempts = 0;
    while (start.dot(end) < -0.75 && attempts < 8) {
      end = surfacePoint(Math.random() * 360 - 180, Math.random() * 140 - 70, 1.02);
      attempts += 1;
    }
    const control = start.clone().add(end).normalize().multiplyScalar(1.36);
    const curve = new THREE.QuadraticBezierCurve3(start, control, end);
    const geometry = new THREE.TubeGeometry(curve, 72, 0.0065, 5, false);
    const phase = Math.random();
    const phases = new Float32Array(geometry.getAttribute('position').count).fill(phase);
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    return geometry;
  });
}

function InteractiveGlobeScene({ authState }) {
  const globe = useRef(null);
  const previousAuthState = useRef('idle');
  const errorStartedAt = useRef(0);
  const { camera, pointer, size } = useThree();
  const landGeometry = useMemo(createLandGeometry, []);
  const arcGeometries = useMemo(createArcGeometries, []);
  const pointMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(stateColors.idle) },
      uTime: { value: 0 },
      uPulse: { value: 1 },
      uWave: { value: 0.8 },
      uPointScale: { value: 12 }
    },
    vertexShader: pointVertexShader,
    fragmentShader: pointFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  }), []);
  const arcMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(stateColors.idle) },
      uTime: { value: 0 },
      uSpeed: { value: 0.15 },
      uIntensity: { value: 0.85 }
    },
    vertexShader: arcVertexShader,
    fragmentShader: arcFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  }), []);
  const atmosphereMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(stateColors.idle) },
      uIntensity: { value: 0.48 }
    },
    vertexShader: atmosphereVertexShader,
    fragmentShader: atmosphereFragmentShader,
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  }), []);
  const targetColor = useMemo(() => new THREE.Color(), []);
  const targetPosition = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => () => {
    landGeometry.dispose();
    arcGeometries.forEach(geometry => geometry.dispose());
    pointMaterial.dispose();
    arcMaterial.dispose();
    atmosphereMaterial.dispose();
  }, [landGeometry, arcGeometries, pointMaterial, arcMaterial, atmosphereMaterial]);

  useFrame((state, delta) => {
    if (previousAuthState.current !== authState) {
      previousAuthState.current = authState;
      if (authState === 'error') errorStartedAt.current = state.clock.elapsedTime;
    }
    const loading = authState === 'loading';
    const typing = authState === 'typing';
    const error = authState === 'error';
    const success = authState === 'success';
    const pulse = loading ? 1.7 : typing ? 1.22 : success ? 1.55 : 1;
    const wave = loading ? 2.4 : typing ? 1.45 : success ? 2 : error ? 1.8 : 0.8;
    const speed = loading ? 0.62 : typing ? 0.22 : success ? 0.36 : 0.15;
    const color = stateColors[authState] || stateColors.idle;
    targetColor.set(color);
    pointMaterial.uniforms.uTime.value = state.clock.elapsedTime;
    pointMaterial.uniforms.uPulse.value = THREE.MathUtils.damp(pointMaterial.uniforms.uPulse.value, pulse, 4, delta);
    pointMaterial.uniforms.uWave.value = THREE.MathUtils.damp(pointMaterial.uniforms.uWave.value, wave, 4, delta);
    pointMaterial.uniforms.uColor.value.lerp(targetColor, 1 - Math.exp(-delta * 3));
    arcMaterial.uniforms.uTime.value = state.clock.elapsedTime;
    arcMaterial.uniforms.uSpeed.value = THREE.MathUtils.damp(arcMaterial.uniforms.uSpeed.value, speed, 4, delta);
    arcMaterial.uniforms.uIntensity.value = THREE.MathUtils.damp(arcMaterial.uniforms.uIntensity.value, pulse, 4, delta);
    arcMaterial.uniforms.uColor.value.lerp(targetColor, 1 - Math.exp(-delta * 3));
    atmosphereMaterial.uniforms.uColor.value.lerp(targetColor, 1 - Math.exp(-delta * 3));
    atmosphereMaterial.uniforms.uIntensity.value = THREE.MathUtils.damp(atmosphereMaterial.uniforms.uIntensity.value, success ? 0.75 : 0.48, 4, delta);

    const globeScale = size.width < 700 ? 0.88 : 1;
    const baseX = size.width < 700 ? 0 : -0.75;
    if (globe.current) {
      globe.current.scale.lerp(targetPosition.setScalar(globeScale), 1 - Math.exp(-delta * 3));
      globe.current.rotation.x = THREE.MathUtils.damp(globe.current.rotation.x, pointer.y * 0.16, 3, delta);
      globe.current.rotation.y += delta * (typing ? 0.14 : 0.065);
      globe.current.rotation.y += (pointer.x * 0.24 - globe.current.rotation.y * 0.035) * delta;
      globe.current.position.x = THREE.MathUtils.damp(globe.current.position.x, baseX, 3, delta);
      const errorAge = state.clock.elapsedTime - errorStartedAt.current;
      const shake = error ? Math.max(0, 1 - errorAge / 0.7) : 0;
      globe.current.position.y = Math.sin(state.clock.elapsedTime * 48) * 0.018 * shake;
    }

    const cameraDepth = loading ? 4.65 : success ? 5.7 : 5.2;
    camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraDepth, 2.1, delta);
  });

  return <>
    <color attach="background" args={['#050810']} />
    <group ref={globe}>
      <mesh>
        <sphereGeometry args={[0.99, 48, 48]} />
        <meshBasicMaterial color="#071321" wireframe transparent opacity={0.12} />
      </mesh>
      <points geometry={landGeometry} material={pointMaterial} frustumCulled={false} />
      <mesh scale={1.055}>
        <sphereGeometry args={[1, 48, 48]} />
        <primitive object={atmosphereMaterial} attach="material" />
      </mesh>
      {arcGeometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={arcMaterial} frustumCulled={false} />
      ))}
    </group>
    <OrbitControls
      makeDefault
      enablePan={false}
      enableZoom={false}
      enableDamping
      dampingFactor={0.07}
      rotateSpeed={0.38}
      minAzimuthAngle={-1.2}
      maxAzimuthAngle={1.2}
      minPolarAngle={0.72}
      maxPolarAngle={2.42}
    />
    <EffectComposer multisampling={0}>
      <Bloom luminanceThreshold={0.28} luminanceSmoothing={0.78} intensity={0.9} mipmapBlur />
    </EffectComposer>
  </>;
}

export default function InteractiveGlobeCanvas({ authState }) {
  return <div className="auth-webgl-layer tw-pointer-events-none tw-fixed tw-inset-0 tw-z-0" aria-hidden="true">
    <Canvas
      camera={{ position: [0, 0, 5.2], fov: 36 }}
      dpr={[1, 1.35]}
      gl={{ alpha: false, antialias: false, powerPreference: 'high-performance' }}
      fallback={<div className="auth-globe-fallback" />}
      style={{ pointerEvents: 'auto', touchAction: 'pan-y' }}
    >
      <Suspense fallback={null}>
        <InteractiveGlobeScene authState={authState} />
      </Suspense>
    </Canvas>
    <div className="auth-space-vignette tw-pointer-events-none" />
  </div>;
}
