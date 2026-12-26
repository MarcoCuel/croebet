"use client";

import { useId, useMemo } from "react";
import {
  generateBoard,
  hexToPoint,
  type HexTile,
  type HexislandProjection,
  type Point,
} from "@croebet/shared/hexisland";

import { classicSkin } from "../../skins/classic";
import type { Skin } from "../../skins/types";
import type { BoardRendererProps } from "../types";

import { board2D } from "./appearance";
import {
  BoardBuilding,
  BoardRoad,
  BoardRobber,
  PortBadge,
} from "./board-pieces";
import { BoardTargets } from "./board-targets";
import {
  gridEdgePath,
  roundedTilePath,
  tileCornerPaths,
} from "./layout";

const tileOutline = roundedTilePath();

function TokenInset({ id }: { id: string }) {
  const { offsetY, blur, color, opacity } = board2D.token.inset;

  return (
    <filter id={id} colorInterpolationFilters="sRGB">
      <feOffset in="SourceAlpha" dy={offsetY} />
      <feGaussianBlur
        stdDeviation={blur}
        result="shiftedAlpha"
      />
      <feComposite
        in="SourceAlpha"
        in2="shiftedAlpha"
        operator="out"
        result="insetAlpha"
      />
      <feFlood floodColor={color} floodOpacity={opacity} />
      <feComposite in2="insetAlpha" operator="in" />
      <feComposite in2="SourceGraphic" operator="over" />
    </filter>
  );
}

function BoardDepth({
  terrain,
}: {
  terrain: { tile: HexTile; center: Point }[];
}) {
  const { depth, grid } = board2D;

  return (
    <g data-board-depth pointerEvents="none">
      {/* Sombra inferior */}
      <g
        data-board-shadow
        transform={`translate(0 ${depth.shadowOffsetY})`}
        fill={depth.shadowColor}
      >
        {terrain.map(({ tile, center }) => (
          <path
            key={tile.id}
            d={tileOutline}
            transform={`translate(${center.x} ${center.y})`}
          />
        ))}
      </g>

      {/* Espessura sólida */}
      <g
        data-board-extrusion
        transform={`translate(0 ${depth.offsetY})`}
        fill={depth.color}
        stroke={depth.color}
        strokeWidth={grid.width}
        strokeLinejoin="round"
      >
        {terrain.map(({ tile, center }) => (
          <path
            key={tile.id}
            d={tileOutline}
            transform={`translate(${center.x} ${center.y})`}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    </g>
  );
}

function ProductionToken({
  value,
  colors,
}: {
  value: number;
  colors: Skin["token"];
  insetId: string;
}) {
  const style = board2D.token;
  const ink =
    value === 6 || value === 8
      ? colors.hotText
      : colors.text;

  const pips = 6 - Math.abs(7 - value);
  const diameter = style.radius * 2;

  return (
    <g data-production-token={value}>
      <foreignObject
        x={-style.radius}
        y={-style.radius}
        width={diameter}
        height={diameter}
        overflow="visible"
        pointerEvents="none"
      >
        <div
          className="size-full rounded-full backdrop-blur-md"
          style={{
            backgroundColor: `color-mix(in srgb, ${colors.fill} 65%, transparent)`,
            boxShadow: `
              0 4px 12px rgb(0 0 0 / 35%),
              inset 0 0 8px rgb(255 255 255 / 50%),
              inset 0 -2px 4px rgb(255 255 255 / 30%)
            `,
          }}
        />
      </foreignObject>

      <text
        y={style.textY}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={style.textSize}
        fontWeight={800}
        fill={ink}
      >
        {value}
      </text>

      {Array.from({ length: pips }, (_, index) => (
        <circle
          key={index}
          cx={(index - (pips - 1) / 2) * style.pipGap}
          cy={style.pipY}
          r={style.pipRadius}
          fill={ink}
        />
      ))}
    </g>
  );
}

function TerrainTile({
  tile,
  center,
  terrain,
  tokenColors,
  clipId,
  insetId,
}: {
  tile: HexTile;
  center: Point;
  terrain: Skin["terrain"][HexTile["terrain"]];
  tokenColors: Skin["token"];
  clipId: string;
  insetId: string;
}) {
  const radius = board2D.hexRadius;

  return (
    <g transform={`translate(${center.x} ${center.y})`}>
      <g
        data-hex={tile.id}
        data-terrain={tile.terrain}
        data-board-motion="terrain"
      >
        <path d={tileOutline} fill={terrain.base} />

        {terrain.image && (
          <image
            href={terrain.image}
            x={-radius}
            y={-radius}
            width={radius * 2}
            height={radius * 2}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clipId})`}
          />
        )}

        {tile.token !== null && (
          <ProductionToken
            value={tile.token}
            colors={tokenColors}
            insetId={insetId}
          />
        )}
      </g>
    </g>
  );
}

export function SvgBoard({
  view,
  skin,
  interaction,
  onPick,
}: BoardRendererProps) {
  const { board } = view;

  const id = useId();
  const clipId = `hex-terrain-${id}`;
  const insetId = `hex-token-inset-${id}`;

  const { terrain, viewBox, gridPath } = useMemo(() => {
    const { hexRadius, margin } = board2D;

    const terrain = Object.values(board.hexes).map(tile => ({
      tile,
      center: hexToPoint(tile, hexRadius),
    }));

    const xs = terrain.map(({ center }) => center.x);
    const ys = terrain.map(({ center }) => center.y);

    const horizontalPadding =
      (Math.sqrt(3) / 2) * hexRadius + margin;

    const verticalPadding = hexRadius + margin;

    const left = Math.min(...xs) - horizontalPadding;
    const top = Math.min(...ys) - verticalPadding;

    const width =
      Math.max(...xs) + horizontalPadding - left;

    const height =
      Math.max(...ys) + verticalPadding - top;

    const edges = Object.values(board.edges).map(
      ({ vertices: [from, to] }) =>
        gridEdgePath(
          board.vertices[from]!.point,
          board.vertices[to]!.point,
        ),
    );

    const corners = terrain.map(({ center }) =>
      tileCornerPaths(center),
    );

    const gridPath = [...edges, ...corners].join(" ");

    return {
      terrain,
      viewBox: `${left} ${top} ${width} ${height}`,
      gridPath,
    };
  }, [board]);

  const colorOf = (owner: string) => {
    const seat = Math.max(
      0,
      view.players.findIndex(player => player.id === owner),
    );

    return skin.playerColors[
      seat % skin.playerColors.length
    ]!;
  };

  const robber = hexToPoint(
    board.hexes[view.robberHex]!,
    board2D.hexRadius,
  );

  return (
    <svg
      data-board-root
      viewBox={viewBox}
      className="size-full select-none"
      role="group"
      aria-label="Tabuleiro"
      preserveAspectRatio="xMidYMid meet"
      fontFamily={board2D.font}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={tileOutline} />
        </clipPath>

        <TokenInset id={insetId} />
      </defs>

      <g pointerEvents="none">
        {/* 1. Profundidade e sombra do tabuleiro */}
        <BoardDepth terrain={terrain} />

        {/* 2. Portos e pontes */}
        {board.ports.map(port => (
          <PortBadge
            key={port.edge}
            port={port}
            board={board}
            skin={skin}
          />
        ))}

        {/* 3. Superfície dos terrenos */}
        {terrain.map(({ tile, center }) => (
          <TerrainTile
            key={tile.id}
            tile={tile}
            center={center}
            terrain={skin.terrain[tile.terrain]}
            tokenColors={skin.token}
            clipId={clipId}
            insetId={insetId}
          />
        ))}

        {/* 4. Grade superior */}
        <path
          d={gridPath}
          fill="none"
          stroke={board2D.grid.color}
          strokeWidth={board2D.grid.width}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* 5. Estradas */}
        {Object.entries(view.roads).map(([id, owner]) => {
          const [from, to] = board.edges[id]!.vertices;

          return (
            <BoardRoad
              key={id}
              id={id}
              owner={owner}
              from={board.vertices[from]!.point}
              to={board.vertices[to]!.point}
              color={colorOf(owner)}
            />
          );
        })}

        {/* 6. Aldeias e cidades */}
        {Object.entries(view.buildings).map(
          ([id, { kind, owner }]) => (
            <BoardBuilding
              key={id}
              id={id}
              kind={kind}
              owner={owner}
              point={board.vertices[id]!.point}
              color={colorOf(owner)}
              art={skin.pieces[kind]}
            />
          ),
        )}

        {/* 7. Ladrão */}
        <BoardRobber
          hex={view.robberHex}
          point={robber}
          art={skin.pieces.robber}
        />
      </g>

      {/* 8. Camada interativa */}
      <BoardTargets
        board={board}
        interaction={interaction}
        skin={skin}
        onPick={onPick}
      />
    </svg>
  );
}

export function HexislandReplayBoard({
  state,
}: {
  state: HexislandProjection;
}) {
  const board = useMemo(
    () => generateBoard(state.boardSeed),
    [state.boardSeed],
  );

  return (
    <div className="mx-auto aspect-[1.06] w-full max-w-[min(75dvh,850px)]">
      <SvgBoard
        view={{ ...state, board }}
        skin={classicSkin}
        interaction={{
          kind: null,
          legal: [],
          hint: null,
        }}
        onPick={() => {}}
      />
    </div>
  );
}