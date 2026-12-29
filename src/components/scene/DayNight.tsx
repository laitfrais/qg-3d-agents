"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { computeDayCycle } from "@/lib/day-cycle";
import { useAerial } from "./wall-view";

const skyVert = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const skyFrag = `
varying vec3 vWorld;
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform float daylight;
void main() {
  float h = clamp(normalize(vWorld).y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(horizonColor, topColor, pow(h, 0.85));
  gl_FragColor = vec4(col, 1.0);
}
`;

export function DayNight() {
  // Seen from above, the sky is only a backdrop: keep it neutral, day or night.
  const aerial = useAerial();
  const sun = useRef<THREE.DirectionalLight>(null);
  const moon = useRef<THREE.Mesh>(null);
  const sunMesh = useRef<THREE.Mesh>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const interior = useRef<THREE.PointLight>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          topColor: { value: new THREE.Color("#6ea8e0") },
          horizonColor: { value: new THREE.Color("#d7e7f5") },
          daylight: { value: 1 },
        },
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );
  const materialRef = useRef(material);
  const stars = useMemo(() => {
    const positions = new Float32Array(400 * 3);
    for (let i = 0; i < 400; i += 1) {
      const seed = (i * 9301 + 49297) % 233280;
      const r = 70 + (seed / 233280) * 20;
      const theta = ((i * 47) % 360) * (Math.PI / 180);
      const phi = ((i * 19) % 80) * (Math.PI / 180);
      positions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r;
      positions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    return positions;
  }, []);
  const starMat = useRef<THREE.PointsMaterial>(null);

  useFrame(() => {
    const cycle = computeDayCycle();
    const sky = materialRef.current;
    sky.uniforms.topColor.value.set(!aerial ? cycle.skyTop : cycle.isNight ? "#0d1220" : "#7f8da3");
    sky.uniforms.horizonColor.value.set(!aerial ? cycle.skyHorizon : cycle.isNight ? "#232c42" : "#aab4c4");
    sky.uniforms.daylight.value = cycle.daylight;
    const sx = Math.cos(cycle.sunAngle) * 40;
    const sy = Math.sin(cycle.sunAngle) * 28;
    if (sun.current) {
      sun.current.position.set(sx, Math.max(4, sy), 12);
      sun.current.intensity = cycle.sunIntensity;
    }
    if (sunMesh.current) sunMesh.current.position.set(sx, sy, 12);
    if (moon.current) moon.current.position.set(-sx, Math.max(6, -sy), -10);
    if (ambient.current) ambient.current.intensity = 0.28 + cycle.daylight * 0.22;
    if (hemi.current) hemi.current.intensity = 0.32 + cycle.daylight * 0.28;
    if (interior.current) interior.current.intensity = cycle.interior;
    if (starMat.current) starMat.current.opacity = cycle.isNight ? 0.9 : 0.05;
  });

  return (
    <>
      <mesh material={material}>
        <sphereGeometry args={[90, 24, 16]} />
      </mesh>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[stars, 3]} />
        </bufferGeometry>
        <pointsMaterial ref={starMat} color="#dbe7ff" size={0.35} transparent opacity={0.2} />
      </points>
      <mesh ref={sunMesh} visible={!aerial}>
        <sphereGeometry args={[1.6, 12, 12]} />
        <meshBasicMaterial color="#ffe08a" />
      </mesh>
      <mesh ref={moon} visible={!aerial}>
        <sphereGeometry args={[1.1, 12, 12]} />
        <meshBasicMaterial color="#d5def2" />
      </mesh>
      <ambientLight ref={ambient} intensity={0.35} />
      <hemisphereLight ref={hemi} args={["#ffe7c7", "#5c4636", 0.5]} />
      <directionalLight
        ref={sun}
        castShadow
        intensity={1}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-bias={-0.0004}
      />
      <pointLight ref={interior} position={[0, 2.6, -12]} distance={36} intensity={0.8} color="#ffe6c2" />
      <pointLight position={[-20, 2.6, -8]} distance={22} intensity={0.55} color="#ffe6c2" />
      <pointLight position={[20, 2.6, -4]} distance={22} intensity={0.55} color="#ffe6c2" />
      <pointLight position={[0, 2.6, 6]} distance={24} intensity={0.35} color="#dce9ff" />
    </>
  );
}
