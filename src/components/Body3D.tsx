"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { BodyPart } from "@/components/BodyMap";

/**
 * A low-poly, rotatable human figure built from simple shapes (no model file to load).
 * Each mesh is a tappable body region. The torso and neck are split into front and
 * back halves, so turning the figure decides whether a tap means chest / stomach /
 * throat or back / neck.
 */

export interface Body3DColors {
  base: string;
  hover: string;
  picked: string;
  shadow: string;
}

/** Rotation is driven from outside (drag + Front/Back buttons) through this shared object. */
export interface SpinControl {
  angle: number; // current rotation around the vertical axis (radians)
  velocity: number; // radians / second, for a short glide after a flick
  target: number | null; // animate to this angle (Front/Back buttons)
  dragging: boolean;
}

interface Props {
  spin: React.RefObject<SpinControl>;
  isPicked: (p: BodyPart) => boolean;
  onPick: (p: BodyPart) => void;
  onHover: (p: BodyPart | null) => void;
  onFacing: (f: "front" | "back") => void;
  colors: Body3DColors;
}

const HALF = Math.PI;
const FRONT_START = -Math.PI / 2; // three.js cylinders: z = r·cos(θ) → θ∈[-π/2, π/2] is the front (+z)
const BACK_START = Math.PI / 2;

type Shape = {
  part: BodyPart;
  geo: THREE.BufferGeometry;
  pos: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  tint?: number; // darken slightly (eyes)
};

function useShapes(): Shape[] {
  return useMemo(() => {
    const sphere = (r: number) => new THREE.SphereGeometry(r, 32, 24);
    const halfCyl = (rt: number, rb: number, h: number, start: number) =>
      new THREE.CylinderGeometry(rt, rb, h, 32, 1, false, start, HALF);
    const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 8, 20);
    const torsoScale: [number, number, number] = [1, 1, 0.62];
    return [
      { part: "head", geo: sphere(0.42), pos: [0, 3.06, 0], scale: [0.92, 1, 0.98] },
      { part: "eyes", geo: sphere(0.065), pos: [-0.14, 3.1, 0.37], tint: 0.55 },
      { part: "eyes", geo: sphere(0.065), pos: [0.14, 3.1, 0.37], tint: 0.55 },
      { part: "ears", geo: sphere(0.1), pos: [-0.4, 3.05, 0], scale: [0.55, 1, 0.9] },
      { part: "ears", geo: sphere(0.1), pos: [0.4, 3.05, 0], scale: [0.55, 1, 0.9] },
      { part: "throat", geo: halfCyl(0.15, 0.17, 0.34, FRONT_START), pos: [0, 2.56, 0] },
      { part: "neck", geo: halfCyl(0.15, 0.17, 0.34, BACK_START), pos: [0, 2.56, 0] },
      { part: "chest", geo: halfCyl(0.58, 0.5, 0.86, FRONT_START), pos: [0, 2.0, 0], scale: torsoScale },
      { part: "back", geo: halfCyl(0.58, 0.5, 0.86, BACK_START), pos: [0, 2.0, 0], scale: torsoScale },
      { part: "stomach", geo: halfCyl(0.5, 0.52, 0.78, FRONT_START), pos: [0, 1.18, 0], scale: torsoScale },
      { part: "back", geo: halfCyl(0.5, 0.52, 0.78, BACK_START), pos: [0, 1.18, 0], scale: torsoScale },
      { part: "arms", geo: sphere(0.2), pos: [-0.64, 2.34, 0] },
      { part: "arms", geo: sphere(0.2), pos: [0.64, 2.34, 0] },
      { part: "arms", geo: capsule(0.13, 1.1), pos: [-0.75, 1.68, 0], rot: [0, 0, -0.1] },
      { part: "arms", geo: capsule(0.13, 1.1), pos: [0.75, 1.68, 0], rot: [0, 0, 0.1] },
      { part: "arms", geo: sphere(0.14), pos: [-0.83, 0.98, 0.02] },
      { part: "arms", geo: sphere(0.14), pos: [0.83, 0.98, 0.02] },
      { part: "legs", geo: capsule(0.18, 1.25), pos: [-0.24, 0.12, 0] },
      { part: "legs", geo: capsule(0.18, 1.25), pos: [0.24, 0.12, 0] },
      { part: "legs", geo: new THREE.BoxGeometry(0.26, 0.12, 0.42, 2, 1, 2), pos: [-0.25, -0.68, 0.08] },
      { part: "legs", geo: new THREE.BoxGeometry(0.26, 0.12, 0.42, 2, 1, 2), pos: [0.25, -0.68, 0.08] },
    ];
  }, []);
}

function shortest(from: number, to: number) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function Figure({ spin: spinRef, isPicked, onPick, onHover, onFacing, colors }: Props) {
  const group = useRef<THREE.Group>(null);
  const shapes = useShapes();
  const [hovered, setHovered] = useState<BodyPart | null>(null);
  const facing = useRef<"front" | "back">("front");
  const base = useMemo(() => new THREE.Color(colors.base), [colors.base]);
  const hover = useMemo(() => new THREE.Color(colors.hover), [colors.hover]);
  const picked = useMemo(() => new THREE.Color(colors.picked), [colors.picked]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const spin = spinRef.current;
    if (spin.target !== null) {
      const d = shortest(spin.angle, spin.target);
      spin.angle += d * Math.min(1, dt * 9);
      if (Math.abs(d) < 0.002) {
        spin.angle = spin.target;
        spin.target = null;
      }
    } else if (!spin.dragging && Math.abs(spin.velocity) > 0.01) {
      spin.angle += spin.velocity * dt;
      spin.velocity *= Math.pow(0.005, dt); // glide to a stop within about a second
    }
    g.rotation.y = spin.angle;
    const f = Math.cos(spin.angle) >= 0 ? "front" : "back";
    if (f !== facing.current) {
      facing.current = f;
      onFacing(f);
    }
  });

  const over = (p: BodyPart) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(p);
    onHover(p);
    document.body.style.cursor = "pointer";
  };
  const out = () => {
    setHovered(null);
    onHover(null);
    document.body.style.cursor = "";
  };
  useEffect(() => () => void (document.body.style.cursor = ""), []);

  return (
    <group ref={group}>
      {shapes.map((s, i) => {
        const on = isPicked(s.part);
        const color = (on ? picked : hovered === s.part ? hover : base).clone();
        if (s.tint && !on) color.multiplyScalar(s.tint);
        return (
          <mesh
            key={i}
            geometry={s.geo}
            position={s.pos}
            rotation={s.rot ?? [0, 0, 0]}
            scale={s.scale ?? [1, 1, 1]}
            onPointerOver={over(s.part)}
            onPointerOut={out}
            onClick={(e) => {
              e.stopPropagation();
              if (e.delta > 6) return; // it was a drag to rotate, not a tap
              onPick(s.part);
            }}
          >
            <meshStandardMaterial
              color={color}
              roughness={0.55}
              metalness={0.05}
              emissive={on ? picked : hovered === s.part ? hover : "#000000"}
              emissiveIntensity={on ? 0.35 : hovered === s.part ? 0.15 : 0}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
      {/* soft floor shadow */}
      <mesh position={[0, -0.75, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.75, 40]} />
        <meshBasicMaterial color={colors.shadow} transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

export default function Body3D(props: Props) {
  return (
    <Canvas
      camera={{ position: [0, 1.35, 7.4], fov: 34 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={({ camera }) => camera.lookAt(0, 1.25, 0)}
      onPointerMissed={() => props.onHover(null)}
    >
      <hemisphereLight args={["#ffffff", "#445566", 0.9]} />
      <directionalLight position={[3, 5, 5]} intensity={1.2} />
      <directionalLight position={[-4, 3, -4]} intensity={0.45} />
      <Figure {...props} />
    </Canvas>
  );
}
