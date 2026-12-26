import type { KeyboardEvent } from "react";
import { hexToPoint, type Board } from "@croebet/shared/hexisland";
import type { Skin } from "../../skins/types";
import type { Interaction } from "../../ui/interaction";
import { board2D } from "./appearance";
import styles from "./board-targets.module.css";
import { boardPoint, hexOutline, placeEdge } from "./layout";

const hexTarget = hexOutline(board2D.hexRadius - board2D.target.hexInset);

export function BoardTargets({ board, interaction, skin, onPick }: {
  board: Board; interaction: Interaction; skin: Skin; onPick: (id: string) => void;
}) {
  const { kind, legal } = interaction;
  if (!kind || !legal.length) return null;

  const ids = new Set(legal);
  const dimensions = board2D.target;
  const action = (id: string, label: string) => ({
    className: styles.target,
    role: "button",
    tabIndex: 0,
    "aria-label": label,
    "data-pick": id,
    onClick: () => onPick(id),
    onKeyDown: (event: KeyboardEvent<SVGElement>) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onPick(id);
    },
  });

  if (kind === "robber") {
    return <g>{Object.values(board.hexes).filter(tile => ids.has(tile.id)).map(tile => {
      const { x, y } = hexToPoint(tile, board2D.hexRadius);
      const terrain = skin.terrain[tile.terrain].label;
      const token = tile.token === null ? "" : ` ${tile.token}`;
      return <g key={tile.id} transform={`translate(${x} ${y})`} {...action(tile.id, `Mover o ladrão para ${terrain}${token}`)}>
        <polygon points={hexTarget} fill="transparent" />
        <polygon points={hexTarget} className={styles.hexMarker} data-board-motion="target" />
      </g>;
    })}</g>;
  }

  if (kind === "road") {
    return <g>{Object.values(board.edges).filter(edge => ids.has(edge.id)).map(edge => {
      const [from, to] = edge.vertices;
      const { transform, length } = placeEdge(board.vertices[from]!.point, board.vertices[to]!.point);
      return <g key={edge.id} transform={transform} {...action(edge.id, "Construir estrada aqui")}>
        <line x1={-length / 2} x2={length / 2} stroke="transparent" strokeWidth={dimensions.roadHitWidth} strokeLinecap="round" />
        <g className={styles.marker}>
          <line data-board-motion="target" x1={-length / 2} x2={length / 2} stroke="rgba(255,255,255,.9)" strokeWidth={dimensions.roadWidth} strokeLinecap="round" />
        </g>
      </g>;
    })}</g>;
  }

  const city = kind === "city";
  const radius = city ? dimensions.cityRadius : dimensions.settlementRadius;
  return <g>{Object.values(board.vertices).filter(vertex => ids.has(vertex.id)).map(vertex => {
    const { x, y } = boardPoint(vertex.point);
    return <g key={vertex.id} transform={`translate(${x} ${y})`}
      {...action(vertex.id, city ? "Evoluir para cidade" : "Construir povoado aqui")}>
      <circle r={radius} fill="transparent" stroke="transparent" strokeWidth={city ? 3 : 2} />
      <g className={styles.marker}>
        <circle data-board-motion="target" r={radius} fill={city ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.9)"}
          stroke="#fff" strokeWidth={city ? 3 : 2} />
      </g>
    </g>;
  })}</g>;
}
