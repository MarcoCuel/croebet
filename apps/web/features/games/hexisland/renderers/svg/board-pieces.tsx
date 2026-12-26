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

export function BoardBuilding({
  id,
  kind,
  owner,
  point,
  color,
  art,
}: {
  id: string;
  kind: "settlement" | "city";
  owner: string;
  point: Point;
  color: PlayerColor;
  art: string;
}) {
  const { x, y } = boardPoint(point);
  const { offsetY, scale } = board2D.building;

  return (
    <g transform={`translate(${x} ${y + offsetY})`}>
      <g
        data-building={id}
        data-kind={kind}
        data-owner={owner}
        data-board-motion="building"
        style={pieceStyle(color.fill, color.stroke)}
      >
        <g transform={`scale(${scale})`}>
          {kind === "settlement" ? (
            <g transform="translate(-16 -16)">
              {/* Corpo da casa */}
              <path
                d="M4.13294 24.4829L15.1273 29.9842C15.6903 30.2659 16.3531 30.2661 16.9162 29.9847L27.9251 24.4843C28.603 24.1456 29.0312 23.4529 29.0312 22.6952V14.5825C29.0312 13.8772 29.4297 13.2324 30.0606 12.917C30.571 12.6618 30.7338 12.0117 30.404 11.5461L23.5318 1.84413C22.9574 1.03324 21.8747 0.767043 20.9898 1.21914L1.48881 11.1819C1.1888 11.3352 1 11.6437 1 11.9805V12.3119C1 12.8264 1.54139 13.1609 2.00152 12.9309C2.46092 12.7012 3.00164 13.0344 3.00303 13.548L3.0279 22.6997C3.02996 23.4551 3.45741 24.1449 4.13294 24.4829Z"
                fill={color.fill}
                stroke={color.stroke}
                strokeWidth={1}
                strokeLinejoin="round"
              />

              {/* Iluminação da parede */}
              <path
                d="M3.03125 22.696V14.1648C3.03125 13.4088 3.45757 12.7174 4.13308 12.3778L7.41916 10.7262C8.3218 10.2725 9.42105 10.5632 9.98143 11.4038L15.8331 20.1813C15.942 20.3446 16.0004 20.5363 16.0011 20.7325L16.0312 29.3295C16.0268 29.8381 15.4908 30.166 15.036 29.9384L4.13629 24.4846C3.45902 24.1457 3.03125 23.4533 3.03125 22.696Z"
                fill="white"
                opacity={0.2}
              />

              {/* Iluminação do telhado */}
              <path
                d="M7.98978 7.86074L1.50255 11.1753C1.19491 11.3325 1.00342 11.6509 1.00882 11.9964C1.01922 12.6625 1.72075 13.09 2.31754 12.7939L7.45656 10.2443C8.35706 9.79752 9.44925 10.0886 10.008 10.9242L15.5448 19.2046C15.8268 19.6263 16.3693 19.7869 16.8353 19.5868C17.4509 19.3224 17.6662 18.5578 17.2789 18.011L10.5318 8.4857C9.9574 7.67478 8.87472 7.4086 7.98978 7.86074Z"
                fill="white"
                opacity={0.2}
              />

              {/* Porta */}
              <path
                d="M7.03125 17.7407C7.03125 17.369 7.42241 17.1272 7.75486 17.2934L10.2021 18.5171C10.7102 18.7711 11.0312 19.2905 11.0312 19.8587V28.9316L7.03125 26.9316V17.7407Z"
                fill={color.stroke}
              />

              {/* Contorno do telhado */}
              <path
                d="M1.50258 11.1749L20.9898 1.21914C21.8747 0.767042 22.9574 1.03324 23.5318 1.84414L30.3575 11.4805C30.7118 11.9806 30.5369 12.6788 29.9887 12.9529L17.6082 19.1432C16.707 19.5938 15.6113 19.3036 15.0512 18.466L10.008 10.9238C9.44925 10.0881 8.35706 9.79708 7.45656 10.2438L2.31752 12.7935C1.72074 13.0896 1.01923 12.662 1.00882 11.9959C1.00342 11.6505 1.19492 11.3321 1.50258 11.1749Z"
                fill="none"
                stroke={color.stroke}
                strokeWidth={1}
                strokeLinejoin="round"
              />
            </g>
          ) : (
            <g dangerouslySetInnerHTML={{ __html: art }} />
          )}
        </g>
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
