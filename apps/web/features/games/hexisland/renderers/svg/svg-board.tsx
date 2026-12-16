"use client";
import { useMemo } from "react";
import { generateBoard, hexToPoint, type Board, type HexislandProjection, type Port } from "@croebet/shared/hexisland";
import { classicSkin } from "../../skins/classic";
import { pieceStyle } from "../../skins/svg";
import type { GameView } from "@croebet/shared/hexisland";
import type { Skin } from "../../skins/types";
import type { Interaction } from "../../ui/interaction";

type BoardProps = { view: GameView; skin: Skin; interaction: Interaction; onPick: (id: string) => void };

const S = 60; // raio do hexágono
const SQ3 = Math.sqrt(3);
const FONT = "ui-sans-serif, system-ui, sans-serif";

const corners = (r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((60 * i - 30) * Math.PI) / 180;
    return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");

const px = (p: { x: number; y: number }) => ({ x: p.x * S, y: p.y * S });

function PortBadge({ port, board, skin }: { port: Port; board: Board; skin: Skin }) {
  const e = board.edges[port.edge]!;
  const land = board.hexes[e.hexes[0]!]!;
  const hc = hexToPoint(land, S);
  const ec = px(e.point);
  const len = Math.hypot(ec.x - hc.x, ec.y - hc.y) || 1;
  const cx = ec.x + ((ec.x - hc.x) / len) * S * 0.7;
  const cy = ec.y + ((ec.y - hc.y) / len) * S * 0.7;
  const [a, b] = port.vertices.map((v) => px(board.vertices[v]!.point));
  const res = port.type === "any" ? null : skin.resources[port.type];
  return (
    <g data-port={port.type}>
      {[a!, b!].map((v, i) => (
        <line key={i} x1={v.x} y1={v.y} x2={cx} y2={cy} stroke="#7a4f27" strokeWidth={3.2} strokeLinecap="round" />
      ))}
      <circle cx={cx} cy={cy} r={S * 0.28} fill="#f7f1df" stroke={res?.color ?? "#5b6b85"} strokeWidth={3} />
      {res ? (
        <>
          <svg x={cx - 9} y={cy - 15} width={18} height={18} viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: res.icon }} />
          <text x={cx} y={cy + 12} textAnchor="middle" fontSize={9} fontWeight={800} fill="#3a342a" fontFamily={FONT}>2:1</text>
        </>
      ) : (
        <>
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={14} fontWeight={800} fill="#3a342a" fontFamily={FONT}>3:1</text>
        </>
      )}
    </g>
  );
}

export function SvgBoard({ view, skin, interaction, onPick }: BoardProps) {
  const { board } = view;

  const { hexes, box } = useMemo(() => {
    const list = Object.values(board.hexes).map((h) => ({ h, c: hexToPoint(h, S) }));
    const xs = list.map((x) => x.c.x), ys = list.map((x) => x.c.y);
    const M = S * 1.05;
    const x0 = Math.min(...xs) - (SQ3 / 2) * S - M, x1 = Math.max(...xs) + (SQ3 / 2) * S + M;
    const y0 = Math.min(...ys) - S - M, y1 = Math.max(...ys) + S + M;
    return { hexes: list, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  }, [board]);

  const colorOf = (owner: string) => {
    const i = Math.max(0, view.players.findIndex((p) => p.id === owner));
    return skin.playerColors[i % skin.playerColors.length]!;
  };
  const legal = new Set(interaction.legal);
  const pick = (id: string) => () => onPick(id);
  const key = (id: string) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(id); } };
  const robberHex = board.hexes[view.robberHex]!;
  const rc = hexToPoint(robberHex, S);

  return (
    <svg
      data-board-root viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="select-none" style={{ width: "100%", height: "100%" }}
      role="group" aria-label="Tabuleiro" preserveAspectRatio="xMidYMid meet" fontFamily={FONT}
    >
      <style>{`
        @keyframes hx-pulse{0%,100%{opacity:.95}50%{opacity:.5}}
        .hx-spot{cursor:pointer;animation:hx-pulse 1.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center;transition:transform .12s}
        .hx-spot:hover,.hx-spot:focus-visible{animation:none;opacity:1;transform:scale(1.3);outline:none}
        .hx-hexpick{cursor:pointer;fill:rgba(255,255,255,.04);stroke:rgba(255,255,255,.9);stroke-width:2.5;stroke-dasharray:6 5;transition:fill .15s}
        .hx-hexpick:hover,.hx-hexpick:focus-visible{fill:rgba(255,255,255,.34);outline:none}
        @media (prefers-reduced-motion:reduce){.hx-spot{animation:none}}
      `}</style>
      <defs>
        <linearGradient id="hx-ocean" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.ocean.top} /><stop offset="1" stopColor={skin.ocean.bottom} />
        </linearGradient>
        <pattern id="hx-waves" width="26" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 8Q6.5 2 13 8T26 8" fill="none" stroke="rgba(255,255,255,.13)" strokeWidth="1.6" />
        </pattern>
        <clipPath id="hx-clip"><polygon points={corners(S - 5)} /></clipPath>
        {Object.entries(skin.terrain).map(([k, t]) => (
          <linearGradient key={k} id={`hx-g-${k}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={t.base} /><stop offset="1" stopColor={t.shade} />
          </linearGradient>
        ))}
      </defs>

      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={S * 0.7} fill="url(#hx-ocean)" stroke={skin.ocean.frame} strokeWidth={5} />
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={S * 0.7} fill="url(#hx-waves)" />

      {board.ports.map((p) => <PortBadge key={p.edge} port={p} board={board} skin={skin} />)}

      {hexes.map(({ h, c }) => {
        const t = skin.terrain[h.terrain];
        const hot = h.token === 6 || h.token === 8;
        const pips = h.token ? 6 - Math.abs(7 - h.token) : 0;
        return (
          <g key={h.id} transform={`translate(${c.x} ${c.y})`}>
            <polygon data-hex={h.id} points={corners(S)} fill="none" pointerEvents="none" />
            <polygon points={corners(S - 1)} fill={`url(#hx-g-${h.terrain})`} stroke={t.shade} strokeWidth={2.5} strokeLinejoin="round" />
            <g clipPath="url(#hx-clip)"><g transform={`scale(${S / 50})`} dangerouslySetInnerHTML={{ __html: t.art }} /></g>
            <polygon points={corners(S - 5)} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={1.5} />
            {h.token && (
              <g>
                <circle r={S * 0.3} fill={skin.token.fill} stroke={skin.token.stroke} strokeWidth={1.8} />
                <text y={-S * 0.03} textAnchor="middle" dominantBaseline="central" fontSize={S * 0.3} fontWeight={800} fill={hot ? skin.token.hotText : skin.token.text}>{h.token}</text>
                {Array.from({ length: pips }, (_, i) => (
                  <circle key={i} cx={(i - (pips - 1) / 2) * 3.6} cy={S * 0.2} r={1.35} fill={hot ? skin.token.hotText : skin.token.text} />
                ))}
              </g>
            )}
          </g>
        );
      })}

      {Object.entries(view.roads).map(([id, owner]) => {
        const e = board.edges[id]!;
        const [a, b] = e.vertices.map((v) => px(board.vertices[v]!.point));
        const len = Math.hypot(b!.x - a!.x, b!.y - a!.y) || 1;
        const ux = (b!.x - a!.x) / len, uy = (b!.y - a!.y) / len, t = S * 0.13;
        const [x1, y1, x2, y2] = [a!.x + ux * t, a!.y + uy * t, b!.x - ux * t, b!.y - uy * t];
        const col = colorOf(owner);
        return (
          <g key={id}>
            <g data-road={id} data-owner={owner}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col.stroke} strokeWidth={S * 0.18} strokeLinecap="round" />
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col.fill} strokeWidth={S * 0.1} strokeLinecap="round" />
            </g>
          </g>
        );
      })}

      {Object.entries(view.buildings).map(([id, b]) => {
        const p = px(board.vertices[id]!.point);
        const col = colorOf(b.owner);
        return (
          <g key={id} transform={`translate(${p.x} ${p.y - 2})`}>
              <g
                data-building={id} data-kind={b.kind} data-owner={b.owner} style={pieceStyle(col.fill, col.stroke)}
                transform={`scale(${S * 0.034})`} dangerouslySetInnerHTML={{ __html: skin.pieces[b.kind] }}
              />
          </g>
        );
      })}

      <g transform={`translate(${rc.x} ${rc.y - S * 0.1})`} pointerEvents="none">
        <g data-robber-fx>
          <g data-robber transform={`scale(${S * 0.03})`} dangerouslySetInnerHTML={{ __html: skin.pieces.robber }} />
        </g>
      </g>

      {/* seleção */}
      {interaction.kind === "robber" && hexes.filter(({ h }) => legal.has(h.id)).map(({ h, c }) => (
        <polygon
          key={h.id} className="hx-hexpick" data-pick={h.id} transform={`translate(${c.x} ${c.y})`} points={corners(S - 4)}
          role="button" tabIndex={0} aria-label={`Mover o ladrão para ${skin.terrain[h.terrain].label}${h.token ? ` ${h.token}` : ""}`}
          onClick={pick(h.id)} onKeyDown={key(h.id)}
        />
      ))}
      {interaction.kind === "road" && Object.values(board.edges).filter((e) => legal.has(e.id)).map((e) => {
        const [a, b] = e.vertices.map((v) => px(board.vertices[v]!.point));
        return (
          <g key={e.id} className="hx-spot" data-pick={e.id} role="button" tabIndex={0} aria-label="Construir estrada aqui" onClick={pick(e.id)} onKeyDown={key(e.id)}>
            <line x1={a!.x} y1={a!.y} x2={b!.x} y2={b!.y} stroke="rgba(255,255,255,.9)" strokeWidth={S * 0.14} strokeLinecap="round" />
            <line x1={a!.x} y1={a!.y} x2={b!.x} y2={b!.y} stroke="transparent" strokeWidth={S * 0.3} strokeLinecap="round" />
          </g>
        );
      })}
      {(interaction.kind === "settlement" || interaction.kind === "city") && Object.values(board.vertices).filter((v) => legal.has(v.id)).map((v) => (
        <circle
          key={v.id} className="hx-spot" data-pick={v.id} cx={v.point.x * S} cy={v.point.y * S} r={S * (interaction.kind === "city" ? 0.27 : 0.17)}
          fill={interaction.kind === "city" ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.9)"} stroke="#fff" strokeWidth={interaction.kind === "city" ? 3 : 2}
          role="button" tabIndex={0} aria-label={interaction.kind === "city" ? "Evoluir para cidade" : "Construir povoado aqui"}
          onClick={pick(v.id)} onKeyDown={key(v.id)}
        />
      ))}
    </svg>
  );
}

export function HexislandReplayBoard({ state }: { state: HexislandProjection }) {
  const board = useMemo(() => generateBoard(state.boardSeed), [state.boardSeed]);
  return <div className="mx-auto aspect-[1.06] w-full max-w-[min(75dvh,850px)]">
    <SvgBoard view={{ ...state, board }} skin={classicSkin}
      interaction={{ kind: null, legal: [], hint: null }} onPick={() => {}} />
  </div>;
}
