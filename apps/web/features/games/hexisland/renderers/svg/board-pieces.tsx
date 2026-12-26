import { hexToPoint, type Board, type Point, type Port } from "@croebet/shared/hexisland";
import { pieceStyle } from "../../skins/svg";
import type { Skin } from "../../skins/types";
import { board2D } from "./appearance";
import { boardPoint, placeEdge } from "./layout";

type PlayerColor = Skin["playerColors"][number];

export function PortBadge({ port, board, skin }: { port: Port; board: Board; skin: Skin }) {
  const style = board2D.port;
  const edge = board.edges[port.edge]!;
  const land = board.hexes[edge.hexes[0]!]!;
  const center = hexToPoint(land, board2D.hexRadius);
  const point = boardPoint(edge.point);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const distance = Math.hypot(dx, dy) || 1;
  const cx = point.x + dx / distance * style.offset;
  const cy = point.y + dy / distance * style.offset;
  const resource = port.type === "any" ? null : skin.resources[port.type];
  return (
    <g data-port={port.type}>
      {port.vertices.map(id => {
        const vertex = boardPoint(board.vertices[id]!.point);
        return <line key={id} x1={vertex.x} y1={vertex.y} x2={cx} y2={cy} stroke={style.line} strokeWidth={style.lineWidth} strokeLinecap="round" />;
      })}
      <g transform={`translate(${cx} ${cy})`}>
        <circle r={style.radius} fill={style.fill} stroke={resource?.color ?? style.edge} strokeWidth={style.edgeWidth} />
        {resource && <svg x={-style.iconSize / 2} y={style.iconY} width={style.iconSize} height={style.iconSize}
          viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: resource.icon }} />}
        <text y={resource ? style.ratioY : 0} textAnchor="middle" dominantBaseline={resource ? undefined : "central"}
          fontSize={resource ? style.ratioSize : style.genericRatioSize} fontWeight={800} fill={style.text}>
          {resource ? "2:1" : "3:1"}
        </text>
      </g>
    </g>
  );
}

export function BoardRoad({ id, owner, from, to, color }: {
  id: string; owner: string; from: Point; to: Point; color: PlayerColor;
}) {
  const { transform, length } = placeEdge(from, to);
  const { endInset, outerWidth, innerWidth } = board2D.road;
  const half = Math.max(0, length / 2 - endInset);
  return (
    <g transform={transform}>
      <g data-road={id} data-owner={owner} data-board-motion="road" strokeLinecap="round">
        <line x1={-half} x2={half} stroke={color.stroke} strokeWidth={outerWidth} />
        <line x1={-half} x2={half} stroke={color.fill} strokeWidth={innerWidth} />
      </g>
    </g>
  );
}

export function BoardBuilding({ id, kind, owner, point, color, art }: {
  id: string; kind: "settlement" | "city"; owner: string; point: Point; color: PlayerColor; art: string;
}) {
  const { x, y } = boardPoint(point);
  const { offsetY, scale } = board2D.building;
  return (
    <g transform={`translate(${x} ${y + offsetY})`}>
      <g data-building={id} data-kind={kind} data-owner={owner} data-board-motion="building" style={pieceStyle(color.fill, color.stroke)}>
        <g transform={`scale(${scale})`} dangerouslySetInnerHTML={{ __html: art }} />
      </g>
    </g>
  );
}

export function BoardRobber({ hex, point, art }: { hex: string; point: Point; art: string }) {
  const { offsetY, scale } = board2D.robber;
  return (
    <g transform={`translate(${point.x} ${point.y + offsetY})`} pointerEvents="none">
      <g data-robber-fx="" data-board-motion="robber" data-hex-id={hex}>
        <g data-robber="" transform={`scale(${scale})`} dangerouslySetInnerHTML={{ __html: art }} />
      </g>
    </g>
  );
}
