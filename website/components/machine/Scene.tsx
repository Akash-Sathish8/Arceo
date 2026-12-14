"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, Edges, Html, Line, QuadraticBezierLine, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { ACTIONS, LABEL_COLOR, OVERVIEW, OVERVIEW_NARROW, POINT, STATIONS, TIERS, byId, camFor, usd, type Effect, type StationId, type TierId } from "./data";

/* The scene. Light, quiet, drawn in the product's own colours: white blocks
   with hairline edges on the page grey, risk colours only where the product
   uses them. Nothing moves until the visitor does something; frames render
   on demand. */

const INK = "#09090b";
const LINE = "#d4d4d8";
const SOFT = "#a1a1aa";
const EFFECT_COLOR: Record<Effect, string> = { ALLOW: "#15803d", REQUIRE_APPROVAL: "#d97706", BLOCK: "#b91c1c" };

export interface Run {
  key: number;
  action: string;
  effect: Effect;
  /** Where the packet ends up once it leaves the gate. */
  exit: "approvals" | "executed" | "blocked";
}

export interface SceneProps {
  focus: StationId | null;
  hovered: StationId | null;
  onHover: (id: StationId | null) => void;
  onPick: (id: StationId) => void;
  run: Run | null;
  onRunDone: (r: Run) => void;
  counts: { approvals: number; executed: number; blocked: number };
  auditRows: number;
  tier: TierId;
  reducedMotion: boolean;
}

/* ── small pieces ─────────────────────────────────────────────────────── */

/** Whether the camera shows the whole table, and whether the screen is narrow. */
const ViewCtx = createContext({ overview: true, narrow: false });

function Label({ children, y = 2.4, dim = false, size = 13, weight = 600, detail = false }: { children: React.ReactNode; y?: number; dim?: boolean; size?: number; weight?: number; detail?: boolean }) {
  const { narrow, overview } = useContext(ViewCtx);
  if (detail && overview) return null;
  if (narrow && overview) size = Math.min(size, 10.5);
  return (
    <Html position={[0, y, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
      <div
        style={{
          whiteSpace: "nowrap", fontSize: size, fontWeight: weight, lineHeight: 1.2, letterSpacing: "-0.01em",
          color: dim ? "#71717a" : INK, textAlign: "center", fontFamily: "var(--font-inter), system-ui, sans-serif",
          textShadow: "0 0 3px #fafafa, 0 0 3px #fafafa, 0 0 6px #fafafa",
        }}
      >
        {children}
      </div>
    </Html>
  );
}

function Block({ size, color = "#ffffff", edge = LINE, radius = 0.06, position = [0, 0, 0] as [number, number, number] }: { size: [number, number, number]; color?: string; edge?: string; radius?: number; position?: [number, number, number] }) {
  return (
    <RoundedBox args={size} radius={radius} smoothness={3} position={position} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.85} metalness={0} />
      <Edges color={edge} threshold={20} />
    </RoundedBox>
  );
}

/** A station's plinth: a low slab that lifts a little when hovered. */
function Plinth({ id, w = 3.4, d = 3.4, hovered, focused, onHover, onPick, children, label, sub }: {
  id: StationId; w?: number; d?: number; hovered: boolean; focused: boolean; onHover: SceneProps["onHover"]; onPick: SceneProps["onPick"];
  children?: React.ReactNode; label: string; sub?: React.ReactNode;
}) {
  const g = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useFrame((_, dt) => {
    if (!g.current) return;
    const target = hovered || focused ? 0.12 : 0;
    const y = g.current.position.y;
    if (Math.abs(y - target) > 0.001) {
      g.current.position.y = THREE.MathUtils.damp(y, target, 12, dt);
      invalidate();
    }
  });
  const s = byId(id);
  const view = useContext(ViewCtx);
  const compact = view.narrow && view.overview;
  return (
    <group position={s.pos}>
      <group
        ref={g}
        onPointerOver={(e) => { e.stopPropagation(); onHover(id); document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { onHover(null); document.body.style.cursor = ""; }}
        onClick={(e) => { e.stopPropagation(); onPick(id); }}
      >
        <Block size={[w, 0.28, d]} position={[0, 0.14, 0]} edge={focused ? INK : LINE} radius={0.08} />
        {children}
        <Label y={3.1}>
          {label}
          {sub && !compact && (!view.overview || hovered) && <div style={{ fontWeight: 400, fontSize: 11.5, color: "#71717a", marginTop: 2 }}>{sub}</div>}
        </Label>
      </group>
    </group>
  );
}

/* ── stations ─────────────────────────────────────────────────────────── */

const INLETS = ["Code file", "GitHub repo", "GitHub Action", "MCP server", "Proxy"];

function ConnectStation(p: StationArgs) {
  return (
    <Plinth id="connect" {...p} w={3.8} d={4.2} label="Connect an agent" sub="5 ways in">
      {INLETS.map((name, i) => {
        const z = -1.6 + i * 0.8;
        return (
          <group key={name} position={[-1.3, 0.36, z]}>
            <Block size={[0.7, 0.16, 0.55]} color="#f4f4f5" />
            {p.focused && <Label y={0.35} size={10.5} weight={500} dim>{name}</Label>}
          </group>
        );
      })}
      {/* The agent: a block with its three tools on top. */}
      <group position={[0.7, 0.28, 0]}>
        <Block size={[1.5, 0.9, 1.5]} position={[0, 0.45, 0]} color="#ffffff" edge={INK} radius={0.1} />
        {(["Stripe", "SendGrid", "Zendesk"] as const).map((t, i) => (
          <group key={t} position={[-0.45 + i * 0.45, 1.08, 0]}>
            <Block size={[0.32, 0.32, 0.32]} color="#f4f4f5" />
          </group>
        ))}
        <Label y={2.05} size={11.5} weight={500} dim detail>Acme Support Copilot</Label>
      </group>
    </Plinth>
  );
}

const SIEVES = [
  { y: 0.55, label: "Catalog", color: "#f4f4f5" },
  { y: 1.15, label: "Keyword rules", color: "#ececee" },
  { y: 1.75, label: "Claude Haiku, 3 votes", color: "#e4e4e7" },
];

function ClassifyStation(p: StationArgs) {
  const chips = useMemo(
    () => [LABEL_COLOR.moves_money, LABEL_COLOR.touches_pii, LABEL_COLOR.sends_external, LABEL_COLOR.deletes_data, LABEL_COLOR.touches_pii, LABEL_COLOR.changes_production],
    [],
  );
  return (
    <Plinth id="classify" {...p} label="Labels" sub="10 kinds of risk">
      {SIEVES.map((s) => (
        <group key={s.label} position={[0, s.y, 0]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[1.15, 1.15, 0.09, 48]} />
            <meshStandardMaterial color={s.color} roughness={0.9} />
            <Edges color={LINE} threshold={40} />
          </mesh>
          {p.focused && <Label y={0.02} size={10.5} weight={500} dim><span style={{ position: "relative", left: 90 }}>{s.label}</span></Label>}
        </group>
      ))}
      {chips.map((c, i) => {
        const a = (i / chips.length) * Math.PI * 2;
        const level = SIEVES[i % 3].y + 0.12;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.7, level, Math.sin(a) * 0.7]} castShadow>
            <boxGeometry args={[0.22, 0.14, 0.22]} />
            <meshStandardMaterial color={c} roughness={0.7} />
          </mesh>
        );
      })}
    </Plinth>
  );
}

/** Action positions on the map, around the agent node. */
function actionPos(i: number): [number, number, number] {
  const a = -Math.PI / 2 + (i / ACTIONS.length) * Math.PI * 2;
  return [Math.cos(a) * 1.45, 0.75, Math.sin(a) * 1.45];
}
const TOOL_POS: Record<string, [number, number, number]> = {
  zendesk: [0.55, 1.35, -0.55], sendgrid: [-0.75, 1.35, 0.05], stripe: [0.45, 1.35, 0.75],
};

function MapStation(p: StationArgs & { chainsFocused: boolean }) {
  const center: [number, number, number] = [0, 2.0, 0];
  const pii = actionPos(0);
  const send = actionPos(2);
  const arcMid = new THREE.Vector3((pii[0] + send[0]) / 2, 2.3, (pii[2] + send[2]) / 2);
  // Score ring: 62% of a circle, in the High colour.
  const ring = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const n = 80;
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 * 0.62;
      pts.push(new THREE.Vector3(Math.cos(a) * 1.95, 0.3, Math.sin(a) * 1.95));
    }
    return pts;
  }, []);
  return (
    <Plinth id={p.chainsFocused ? "chains" : "map"} {...p} w={4.4} d={4.4} label="Risk score" sub="Acme Support Copilot: 62, High">
      <Line points={ring} color="#c2410c" lineWidth={4} />
      <mesh position={center} castShadow>
        <sphereGeometry args={[0.2, 32, 32]} />
        <meshStandardMaterial color={INK} roughness={0.6} />
      </mesh>
      {Object.entries(TOOL_POS).map(([t, pos]) => (
        <group key={t}>
          <mesh position={pos} castShadow>
            <sphereGeometry args={[0.12, 24, 24]} />
            <meshStandardMaterial color="#52525b" roughness={0.6} />
          </mesh>
          <Line points={[center, pos]} color={SOFT} lineWidth={1.2} />
        </group>
      ))}
      {ACTIONS.map((a, i) => {
        const pos = actionPos(i);
        const inChain = i === 0 || i === 2;
        return (
          <group key={a.name}>
            <mesh position={pos} castShadow>
              <boxGeometry args={[0.24, 0.24, 0.24]} />
              <meshStandardMaterial color={LABEL_COLOR[a.label]} roughness={0.6} />
            </mesh>
            <Line points={[TOOL_POS[a.tool], pos]} color={LINE} lineWidth={1} />
            {(p.focused || p.chainsFocused) && (p.chainsFocused ? inChain : true) && (
              <Html position={[pos[0], pos[1] - 0.38, pos[2]]} center style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
                <div style={{ fontFamily: "var(--font-code), ui-monospace, monospace", fontSize: 10.5, color: "#3f3f46", whiteSpace: "nowrap", textShadow: "0 0 3px #fff, 0 0 3px #fff" }}>{a.name}</div>
              </Html>
            )}
          </group>
        );
      })}
      <QuadraticBezierLine start={pii} end={send} mid={arcMid} color="#b91c1c" lineWidth={p.chainsFocused ? 3.5 : 2} dashed={!p.chainsFocused} dashSize={0.12} gapSize={0.08} />
      {p.chainsFocused && (
        <Html position={[arcMid.x, arcMid.y + 0.25, arcMid.z]} center style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#b91c1c", whiteSpace: "nowrap", textShadow: "0 0 3px #fafafa, 0 0 3px #fafafa" }}>Customer data sent outside · Critical</div>
        </Html>
      )}
    </Plinth>
  );
}

function SandboxStation(p: StationArgs) {
  return (
    <Plinth id="sandbox" {...p} label="Sandbox" sub="28 scenarios">
      <mesh position={[0, 1.38, 0]}>
        <boxGeometry args={[2.4, 2.2, 2.4]} />
        <meshBasicMaterial transparent opacity={0} />
        <Edges color={INK} />
      </mesh>
      <Block size={[0.7, 0.5, 0.7]} position={[0, 0.53, 0]} edge={INK} />
      {[[-0.75, -0.7], [0.8, -0.55], [-0.6, 0.75], [0.75, 0.7]].map(([x, z], i) => (
        <Block key={i} size={[0.36, 0.3, 0.36]} position={[x, 0.43, z]} color="#f4f4f5" />
      ))}
    </Plinth>
  );
}

const SLABS: { effect: Effect; label: string }[] = [
  { effect: "BLOCK", label: "Block" },
  { effect: "REQUIRE_APPROVAL", label: "Require approval" },
  { effect: "ALLOW", label: "Allow" },
];

function PoliciesStation(p: StationArgs) {
  return (
    <Plinth id="policies" {...p} label="Policies" sub="4 rules on this agent">
      {SLABS.map((s, i) => (
        <group key={s.effect} position={[0, 0.55 + (2 - i) * 0.5, 0]}>
          <Block size={[2.2 - i * 0.2, 0.2, 2.2 - i * 0.2]} edge={EFFECT_COLOR[s.effect]} />
          {p.focused && <Label y={0} size={10.5} weight={500}><span style={{ position: "relative", left: 105, color: EFFECT_COLOR[s.effect] }}>{s.label}</span></Label>}
        </group>
      ))}
    </Plinth>
  );
}

function GateStation(p: StationArgs) {
  return (
    <Plinth id="gate" {...p} w={2.6} d={3.4} label="Runtime check" sub="Allow, hold or block">
      <Block size={[0.3, 2.2, 0.3]} position={[0, 1.38, -1.1]} edge={INK} />
      <Block size={[0.3, 2.2, 0.3]} position={[0, 1.38, 1.1]} edge={INK} />
      <Block size={[0.4, 0.3, 2.6]} position={[0, 2.6, 0]} edge={INK} />
    </Plinth>
  );
}

const EXITS = [
  { key: "approvals" as const, station: "approvals" as StationId, label: "Approvals", color: EFFECT_COLOR.REQUIRE_APPROVAL, pos: [16.5, 0, -2.8] as [number, number, number] },
  { key: "executed" as const, station: "gate" as StationId, label: "Executed", color: EFFECT_COLOR.ALLOW, pos: [16.5, 0, 0] as [number, number, number] },
  { key: "blocked" as const, station: "gate" as StationId, label: "Blocked", color: EFFECT_COLOR.BLOCK, pos: [16.5, 0, 2.8] as [number, number, number] },
];

function Exits({ counts, onPick, onHover }: Pick<SceneProps, "counts" | "onPick" | "onHover">) {
  return (
    <>
      {EXITS.map((e) => (
        <group
          key={e.key}
          position={e.pos}
          onPointerOver={(ev) => { ev.stopPropagation(); onHover(e.station); document.body.style.cursor = "pointer"; }}
          onPointerOut={() => { onHover(null); document.body.style.cursor = ""; }}
          onClick={(ev) => { ev.stopPropagation(); onPick(e.station); }}
        >
          <Block size={[1.9, 0.22, 1.9]} position={[0, 0.11, 0]} edge={e.color} />
          <Label y={1.05} size={12}>
            <span style={{ color: e.color }}>{e.label}</span>{" "}
            <span style={{ fontWeight: 400, color: "#71717a" }}>{counts[e.key]}</span>
          </Label>
          {Array.from({ length: Math.min(counts[e.key], 8) }).map((_, i) => (
            <mesh key={i} position={[-0.55 + (i % 4) * 0.37, 0.34, -0.3 + Math.floor(i / 4) * 0.5]} castShadow>
              <boxGeometry args={[0.24, 0.24, 0.24]} />
              <meshStandardMaterial color={e.color} roughness={0.7} />
            </mesh>
          ))}
        </group>
      ))}
      <Line points={[[13.6, 0.4, 0], [15.5, 0.4, -2.8]]} color={LINE} lineWidth={1} dashed dashSize={0.15} gapSize={0.1} />
      <Line points={[[13.6, 0.4, 0], [15.5, 0.4, 0]]} color={LINE} lineWidth={1} dashed dashSize={0.15} gapSize={0.1} />
      <Line points={[[13.6, 0.4, 0], [15.5, 0.4, 2.8]]} color={LINE} lineWidth={1} dashed dashSize={0.15} gapSize={0.1} />
    </>
  );
}

function AuditStation(p: StationArgs & { rows: number }) {
  const shown = Math.min(p.rows, 12);
  return (
    <Plinth id="audit" {...p} w={2.2} d={6.6} label="History" sub={`${p.rows} entries, hash-chained`}>
      {Array.from({ length: shown }).map((_, i) => {
        const z = 2.7 - i * 0.48;
        const last = i === shown - 1;
        return (
          <group key={i}>
            <Block size={[1.2, 0.26, 0.32]} position={[0, 0.43, z]} edge={last && p.rows > 6 ? INK : LINE} />
            {i > 0 && (
              <mesh position={[0, 0.43, z + 0.24]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.035, 0.035, 0.18, 8]} />
                <meshStandardMaterial color={SOFT} />
              </mesh>
            )}
          </group>
        );
      })}
    </Plinth>
  );
}

function SpendStation(p: StationArgs & { tier: TierId }) {
  const t = TIERS.find((x) => x.id === p.tier)!;
  // $ → height. $8,520 (the widest band's top) fits under 3.2 units.
  const h = (v: number) => 0.4 + (v / 8600) * 2.9;
  const lo = useRef<THREE.Group>(null);
  const hi = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  useFrame((_, dt) => {
    let moving = false;
    for (const [ref, target] of [[lo, h(POINT * t.lo)], [hi, h(POINT * t.hi)]] as const) {
      if (!ref.current) continue;
      const y = ref.current.position.y;
      if (Math.abs(y - target) > 0.002) {
        ref.current.position.y = p.reducedMotion ? target : THREE.MathUtils.damp(y, target, 6, dt);
        moving = true;
      }
    }
    if (moving) invalidate();
  });
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => 0.25 + 0.35 * Math.abs(Math.sin(i * 1.7 + 0.4)) + (i > 9 ? 0.15 : 0)), []);
  return (
    <Plinth id="spend" {...p} w={4.6} d={2.8} label="Spend" sub={`${usd(POINT)}/mo, ${usd(POINT * t.lo)}–${usd(POINT * t.hi)}`}>
      {days.map((v, i) => (
        <mesh key={i} position={[-1.9 + i * 0.2, 0.28 + v / 2, 0.6]} castShadow>
          <boxGeometry args={[0.13, v, 0.13]} />
          <meshStandardMaterial color="#d4d4d8" roughness={0.8} />
        </mesh>
      ))}
      {/* The forecast: a point and its range, on a post. */}
      <group position={[1.4, 0, -0.2]}>
        <mesh position={[0, 1.8, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 3.1, 8]} />
          <meshStandardMaterial color={LINE} />
        </mesh>
        <group ref={lo} position={[0, h(POINT * t.lo), 0]}>
          <Block size={[0.9, 0.06, 0.9]} edge={INK} />
        </group>
        <group ref={hi} position={[0, h(POINT * t.hi), 0]}>
          <Block size={[0.9, 0.06, 0.9]} edge={INK} />
        </group>
        <mesh position={[0, h(POINT), 0]} castShadow>
          <sphereGeometry args={[0.16, 24, 24]} />
          <meshStandardMaterial color={INK} />
        </mesh>
      </group>
    </Plinth>
  );
}

function LibraryStation(p: StationArgs) {
  return (
    <Plinth id="library" {...p} label="Library" sub="319 prompts">
      {Array.from({ length: 9 }).map((_, i) => (
        <Block key={i} size={[1.7, 0.1, 1.2]} position={[Math.sin(i * 1.3) * 0.08, 0.35 + i * 0.13, Math.cos(i * 0.9) * 0.06]} radius={0.03} />
      ))}
    </Plinth>
  );
}

function CheckStation(p: StationArgs) {
  return (
    <Plinth id="check" {...p} label="Prompt check" sub="Warns only when something is wrong">
      <Block size={[1.7, 0.1, 1.2]} position={[0, 0.5, 0]} radius={0.03} />
      <Block size={[0.2, 1.6, 0.2]} position={[0, 1.1, -0.95]} edge={INK} />
      <Block size={[0.2, 1.6, 0.2]} position={[0, 1.1, 0.95]} edge={INK} />
      <Block size={[0.24, 0.16, 2.1]} position={[0, 1.95, 0]} edge={INK} />
      <mesh position={[0, 1.2, 0]}>
        <boxGeometry args={[0.02, 1.4, 1.7]} />
        <meshBasicMaterial color="#b91c1c" transparent opacity={0.12} />
      </mesh>
    </Plinth>
  );
}

function SendStation(p: StationArgs) {
  const tiles = useMemo(() => Array.from({ length: 47 }, (_, i) => [(i % 7) - 3, Math.floor(i / 7) - 3] as const), []);
  return (
    <Plinth id="send" {...p} label="Send" sub="47 apps">
      {tiles.map(([x, z], i) => (
        <mesh key={i} position={[x * 0.36, 0.36, z * 0.36]} castShadow>
          <boxGeometry args={[0.26, 0.12 + ((i * 7) % 5) * 0.03, 0.26]} />
          <meshStandardMaterial color={i < 24 ? "#3f3f46" : i < 37 ? "#a1a1aa" : "#e4e4e7"} roughness={0.8} />
        </mesh>
      ))}
    </Plinth>
  );
}

type StationArgs = { hovered: boolean; focused: boolean; onHover: SceneProps["onHover"]; onPick: SceneProps["onPick"]; reducedMotion: boolean };

/* ── flows, lanes, the moving action ─────────────────────────────────── */

function Flows() {
  const setup: [number, number, number][] = [[-10.1, 0.45, 0], [-8.2, 0.45, 0], [-4.8, 0.45, 0], [-3.2, 0.45, 0], [1.2, 0.45, 0], [2.7, 0.45, 0]];
  const prompts: [number, number, number][] = [[-7.3, 0.45, 7.5], [-4.7, 0.45, 7.5], [-1.3, 0.45, 7.5], [1.3, 0.45, 7.5]];
  return (
    <>
      {[0, 2, 4].map((i) => <Line key={i} points={[setup[i], setup[i + 1]]} color={SOFT} lineWidth={1.4} />)}
      {[0, 2].map((i) => <Line key={`p${i}`} points={[prompts[i], prompts[i + 1]]} color={SOFT} lineWidth={1.4} />)}
      {/* The prompt check and the agent labels share one rulebook. */}
      <Line points={[[-3, 0.45, 5.8], [-6.5, 0.45, 1.8]]} color={LINE} lineWidth={1} dashed dashSize={0.18} gapSize={0.12} />
      {/* Live calls feed the forecast. */}
      <Line points={[[13, 0.45, -1.7], [13, 0.45, -5.2], [8.8, 0.45, -7.5]]} color={LINE} lineWidth={1} dashed dashSize={0.18} gapSize={0.12} />
      {/* Policies sit on the gate's path. */}
      <Line points={[[10.7, 0.45, 0], [11.7, 0.45, 0]]} color={SOFT} lineWidth={1.4} />
      {/* The chain fix becomes a policy. */}
      <QuadraticBezierLine start={[0.6, 0.45, 1.6]} end={[8.2, 0.45, 1.6]} mid={[4.5, 0.45, 3.4]} color={LINE} lineWidth={1} dashed dashSize={0.18} gapSize={0.12} />
    </>
  );
}

function LaneLabel({ position, children }: { position: [number, number, number]; children: React.ReactNode }) {
  return (
    <Html position={position} center style={{ pointerEvents: "none" }} zIndexRange={[10, 0]}>
      <div style={{ fontSize: 12, color: "#71717a", whiteSpace: "nowrap", fontWeight: 500 }}>{children}</div>
    </Html>
  );
}

/** The action a visitor sends: agent → over the setup stations → policies → gate → its exit → History. */
function Packet({ run, onDone, reducedMotion }: { run: Run; onDone: (r: Run) => void; reducedMotion: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  const done = useRef(false);
  const invalidate = useThree((s) => s.invalidate);
  const exitPos = EXITS.find((e) => e.key === run.exit)!.pos;
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-11.3, 1.6, 0),
    new THREE.Vector3(-6, 5.2, -1.5),
    new THREE.Vector3(2, 5.4, -1.5),
    new THREE.Vector3(8, 3.2, 0),
    new THREE.Vector3(9, 2.2, 0),
    new THREE.Vector3(13, 1.3, 0),
    new THREE.Vector3(exitPos[0], 0.7, exitPos[2]),
  ], false, "catmullrom", 0.4), [exitPos]);
  const tail = useMemo(() => curve.getPoints(90), [curve]);
  useEffect(() => { invalidate(); }, [invalidate]);
  useFrame((_, dt) => {
    if (!ref.current || done.current) return;
    t.current = reducedMotion ? 1 : Math.min(1, t.current + dt / 3.2);
    const eased = t.current < 0.5 ? 2 * t.current * t.current : 1 - Math.pow(-2 * t.current + 2, 2) / 2;
    ref.current.position.copy(curve.getPointAt(eased));
    invalidate();
    if (t.current >= 1) { done.current = true; onDone(run); }
  });
  return (
    <>
      <Line points={tail} color={EFFECT_COLOR[run.effect]} lineWidth={1.2} dashed dashSize={0.12} gapSize={0.1} transparent opacity={0.6} />
      <group ref={ref} position={[-11.3, 1.6, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.36, 0.36, 0.36]} />
          <meshStandardMaterial color={EFFECT_COLOR[run.effect]} roughness={0.5} />
        </mesh>
        <Html position={[0, 0.55, 0]} center style={{ pointerEvents: "none" }} zIndexRange={[30, 0]}>
          <div style={{ fontFamily: "var(--font-code), ui-monospace, monospace", fontSize: 11.5, color: INK, background: "#fff", border: "1px solid #e4e4e7", borderRadius: 4, padding: "2px 6px", whiteSpace: "nowrap" }}>{run.action}</div>
        </Html>
      </group>
    </>
  );
}

/** Moves the camera when the focus changes. The visitor can still orbit. */
function Rig({ focus, reducedMotion }: { focus: StationId | null; reducedMotion: boolean }) {
  const ref = useRef<CameraControls>(null);
  const size = useThree((s) => s.size);
  const aspect = size.width / Math.max(size.height, 1);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const tall = aspect < 1;
    const [pos, target] = focus ? camFor(byId(focus)) : tall ? OVERVIEW_NARROW : OVERVIEW;
    // The camera spots are set for a wide frame. A taller frame backs off so
    // the same width still fits.
    const k = !focus && tall ? 1.42 : Math.min(2.1, Math.max(1, (focus ? 1.25 : 1.45) / aspect));
    const p = new THREE.Vector3(...pos).sub(new THREE.Vector3(...target)).multiplyScalar(k).add(new THREE.Vector3(...target));
    c.setLookAt(p.x, p.y, p.z, target[0], target[1], target[2], !reducedMotion);
  }, [focus, aspect, reducedMotion]);
  return (
    <CameraControls
      ref={ref}
      makeDefault
      minPolarAngle={0.25}
      maxPolarAngle={1.25}
      minDistance={6}
      maxDistance={90}
      smoothTime={0.45}
      // No wheel zoom (the page scrolls) and no one-finger drag (the page scrolls on phones).
      mouseButtons={{ left: 1, middle: 0, right: 2, wheel: 0 }}
      touches={{ one: 0, two: 0, three: 0 }}
    />
  );
}

function View({ focus, children }: { focus: StationId | null; children: React.ReactNode }) {
  const width = useThree((s) => s.size.width);
  const value = useMemo(() => ({ overview: focus === null, narrow: width < 640 }), [focus, width]);
  return <ViewCtx.Provider value={value}>{children}</ViewCtx.Provider>;
}

export default function Scene(props: SceneProps) {
  const { focus, hovered, onHover, onPick, run, onRunDone, counts, auditRows, tier, reducedMotion } = props;
  const args = (id: StationId): StationArgs => ({ hovered: hovered === id, focused: focus === id, onHover, onPick, reducedMotion });
  const [ready, setReady] = useState(false);

  return (
    <Canvas
      frameloop="demand"
      flat
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={[1, 2]}
      camera={{ position: OVERVIEW[0], fov: 30, near: 0.1, far: 200 }}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false }}
      onCreated={() => setReady(true)}
      onPointerMissed={() => onHover(null)}
      style={{ touchAction: "pan-y", opacity: ready ? 1 : 0, transition: "opacity 300ms ease-out" }}
      aria-hidden="true"
    >
      <hemisphereLight args={["#ffffff", "#f4f4f5", 1.75]} />
      <directionalLight position={[8, 18, 10]} intensity={1.15} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-26} shadow-camera-right={26} shadow-camera-top={16} shadow-camera-bottom={-16} shadow-bias={-0.0005} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[4, 0, 1]} receiveShadow>
        <planeGeometry args={[80, 60]} />
        <shadowMaterial opacity={0.07} />
      </mesh>

      <Rig focus={focus} reducedMotion={reducedMotion} />
      <View focus={focus}>

      <LaneLabel position={[-15.6, 0.05, 0]}>Before launch</LaneLabel>
      <LaneLabel position={[16.5, 0.05, 5]}>In production</LaneLabel>
      <LaneLabel position={[-12.6, 0.05, 7.5]}>Prompts</LaneLabel>

      <ConnectStation {...args("connect")} />
      <ClassifyStation {...args("classify")} />
      <MapStation {...args("map")} hovered={hovered === "map" || hovered === "chains"} chainsFocused={focus === "chains"} />
      <SandboxStation {...args("sandbox")} />
      <PoliciesStation {...args("policies")} />
      <GateStation {...args("gate")} />
      <Exits counts={counts} onPick={onPick} onHover={onHover} />
      <AuditStation {...args("audit")} rows={auditRows} />
      <SpendStation {...args("spend")} tier={tier} />
      <LibraryStation {...args("library")} />
      <CheckStation {...args("check")} />
      <SendStation {...args("send")} />
      <Flows />

      {run && <Packet key={run.key} run={run} onDone={onRunDone} reducedMotion={reducedMotion} />}
      </View>
    </Canvas>
  );
}

export { STATIONS };
