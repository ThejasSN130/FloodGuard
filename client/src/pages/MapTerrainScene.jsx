import { useEffect, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

const riskColors = {
  Low: '#10b981',
  Moderate: '#f59e0b',
  High: '#ef4444',
  Severe: '#ef4444'
};

function reliefHeight(x, z) {
  return Math.sin(x * 1.15) * Math.cos(z * 1.25) * 0.2 + Math.sin((x + z) * 0.7) * 0.11;
}

function mapPosition(item, center, span) {
  const [longitude, latitude] = item.location.coordinates;
  const x = ((longitude - center.longitude) / span) * 3.8;
  const z = -((latitude - center.latitude) / span) * 3.8;
  return [x, reliefHeight(x, z) + 0.09, z];
}

function Terrain({ reports, shelters }) {
  const geometry = useMemo(() => {
    const terrain = new THREE.PlaneGeometry(8, 8, 64, 64);
    const positions = terrain.getAttribute('position');
    const colors = [];
    const low = new THREE.Color('#0f172a');
    const high = new THREE.Color('#164e63');
    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const z = positions.getY(index);
      const height = reliefHeight(x, z);
      positions.setZ(index, height);
      colors.push(...low.clone().lerp(high, Math.min(1, Math.max(0, (height + 0.32) / 0.64))).toArray());
    }
    terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    terrain.computeVertexNormals();
    return terrain;
  }, []);

  const validItems = [...reports, ...shelters].filter(item => item.location?.coordinates?.length === 2);
  const coordinates = validItems.map(item => item.location.coordinates);
  const center = coordinates.length
    ? { longitude: coordinates.reduce((sum, point) => sum + point[0], 0) / coordinates.length, latitude: coordinates.reduce((sum, point) => sum + point[1], 0) / coordinates.length }
    : { longitude: 77.5946, latitude: 12.9716 };
  const span = Math.max(0.015, ...coordinates.flatMap(point => [Math.abs(point[0] - center.longitude), Math.abs(point[1] - center.latitude)]));

  useEffect(() => () => geometry.dispose(), [geometry]);

  return <>
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.22, 0]} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.78} metalness={0.12} />
    </mesh>
    <gridHelper args={[8, 24, '#155e75', '#1e293b']} position={[0, -0.18, 0]} />
    {reports.map(report => {
      const position = mapPosition(report, center, span);
      const color = riskColors[report.severity] || '#22d3ee';
      return <mesh key={report._id} position={position}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} />
      </mesh>;
    })}
    {shelters.map(shelter => <mesh key={shelter._id} position={mapPosition(shelter, center, span)}>
      <octahedronGeometry args={[0.085, 0]} />
      <meshStandardMaterial color="#22d3ee" emissive="#06b6d4" emissiveIntensity={0.55} />
    </mesh>)}
  </>;
}

export default function MapTerrainScene({ reports, shelters }) {
  const visibleReports = reports.filter(item => !item.isDemo && item.location?.coordinates?.length === 2);
  const visibleShelters = shelters.filter(item => !item.isDemo && item.location?.coordinates?.length === 2);

  return <div className="terrain-webgl">
    <Canvas camera={{ position: [5.4, 5.2, 6.1], fov: 40 }} dpr={[1, 1.25]} frameloop="demand" gl={{ antialias: false, powerPreference: 'high-performance' }}>
      <ambientLight intensity={1.2} />
      <directionalLight position={[4, 7, 3]} color="#bae6fd" intensity={1.5} />
      <Terrain reports={visibleReports} shelters={visibleShelters} />
      <OrbitControls enablePan={false} enableZoom={false} enableDamping dampingFactor={0.08} />
    </Canvas>
    <span className="terrain-preview-label">SCHEMATIC RELIEF · ELEVATION DATA NOT CONNECTED</span>
  </div>;
}
