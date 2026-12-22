import { Html } from "@react-three/drei";
import { seatLabelPosition, type SeatPlacement } from "./layout";
import { TableSeatBadge, type TableSeatSummary } from "./seat-badge";
import type { ReactNode } from "react";
export function TableSeat({ seat, name, username, avatarUrl, equippedHatUrl, active, local, compact, scale, onActivate, summary, label, disabled, selected, children }: {
  seat: SeatPlacement; name: string; username?: string; avatarUrl?: string | null; equippedHatUrl?: string | null; scale: number; active: boolean; local: boolean; compact: boolean; onActivate: () => void; summary?: TableSeatSummary; label?: string; disabled?: boolean; selected?: boolean;
  children?: ReactNode;
}) {
  return <Html position={seatLabelPosition(seat, scale, local)} center zIndexRange={[10, 0]} style={{ pointerEvents: "auto" }}>
    <TableSeatBadge name={name} username={username} avatarUrl={avatarUrl} equippedHatUrl={equippedHatUrl} active={active} local={local} compact={compact} onActivate={onActivate} summary={summary} label={label} disabled={disabled} selected={selected} />
    {children}
  </Html>;
}
