import type { Point } from "@croebet/shared/hexisland";
import { board2D } from "./appearance";

function hexCorners(radius: number) {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (index * 60 - 30) * Math.PI / 180;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

export function hexOutline(radius: number) {
  return hexCorners(radius).map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

const cornerRadius = Math.min(board2D.grid.cornerRadius, board2D.hexRadius * Math.sqrt(3) / 2);
const cornerInset = cornerRadius / Math.sqrt(3);
const svgPoint = ({ x, y }: Point) => `${x.toFixed(3)} ${y.toFixed(3)}`;
const near = (from: Point, toward: Point, fraction: number): Point => ({
  x: from.x + (toward.x - from.x) * fraction,
  y: from.y + (toward.y - from.y) * fraction,
});

function roundedCorners(center: Point) {
  const corners = hexCorners(board2D.hexRadius);
  const fraction = cornerInset / board2D.hexRadius;
  return corners.map((corner, index) => {
    const previous = near(corner, corners[(index + 5) % 6]!, fraction);
    const next = near(corner, corners[(index + 1) % 6]!, fraction);
    return {
      start: svgPoint({ x: center.x + previous.x, y: center.y + previous.y }),
      arc: `A${cornerRadius} ${cornerRadius} 0 0 1 ${svgPoint({ x: center.x + next.x, y: center.y + next.y })}`,
    };
  });
}

export function roundedTilePath() {
  return roundedCorners({ x: 0, y: 0 }).map(({ start, arc }, index) => `${index === 0 ? "M" : "L"}${start}${arc}`).join(" ") + "Z";
}

export function tileCornerPaths(center: Point) {
  return roundedCorners(center).map(({ start, arc }) => `M${start}${arc}`).join(" ");
}

export function gridEdgePath(from: Point, to: Point) {
  const a = boardPoint(from);
  const b = boardPoint(to);
  const fraction = cornerInset / Math.hypot(b.x - a.x, b.y - a.y);
  return `M${svgPoint(near(a, b, fraction))}L${svgPoint(near(b, a, fraction))}`;
}

export function boardPoint(point: Point): Point {
  return { x: point.x * board2D.hexRadius, y: point.y * board2D.hexRadius };
}

export function placeEdge(from: Point, to: Point) {
  const a = boardPoint(from);
  const b = boardPoint(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return {
    length: Math.hypot(dx, dy),
    transform: `translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) rotate(${angle})`,
  };
}
