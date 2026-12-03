import type { ComponentProps, ReactNode, RefObject } from "react";
import { MatchHeader } from "@/components/layout/match-navbar";
import { cn } from "@/lib/utils";
import { TableHeading, type TableHeader } from "./components";
import { GameTable, TableCenter, TableMotionLayer, TableSeats } from "./layout";
import { tableSeats } from "./seat-layout";

type Props = ComponentProps<"section"> & {
  board: RefObject<HTMLElement | null>;
  label: string;
  count: number;
  localSeat?: number;
  header?: TableHeader;
  status?: ReactNode;
  actions: ReactNode;
  center: ReactNode;
  fillViewport?: boolean;
  seat: (seat: number, local: boolean) => ReactNode;
};

/** Card games with the same seat grid as the influence table and a scrollable local hand. */
export function CardTable({ board, label, count, localSeat, header, status, actions, center, fillViewport = false, seat, className, ...props }: Props) {
  const { seats, expanded, lastRow } = tableSeats(count, localSeat);
  const heading = <TableHeading header={header} />;
  return <GameTable {...props} ref={board} aria-label={label} className={cn("@container/table-2d flex flex-col gap-3", fillViewport && "min-h-[calc(100dvh-var(--header-height)-2rem)] pb-2", className)}>
    <div data-table-toolbar className="relative z-20 grid min-w-0 gap-2">
      {header ? <MatchHeader identity={header.identity} controls={header.controls}>{heading}</MatchHeader> : heading}
      {status && <div className="flex justify-center">{status}</div>}
    </div>
    <div data-table-playfield className="relative flex min-w-0 flex-1 flex-col gap-2">
      <div className={cn(
        "relative grid min-h-[min(42dvh,24rem)] w-full grid-cols-12 items-center gap-y-2 px-1 py-2 sm:gap-y-3",
        fillViewport && "min-h-[min(52dvh,24rem)] flex-1 gap-y-3 pt-6 sm:pt-10",
        expanded && "sm:grid-cols-[repeat(24,minmax(0,1fr))]",
      )} style={{ gridTemplateRows: `repeat(${lastRow},minmax(min-content,1fr))` }}>
        <TableCenter data-table-surface className={cn("pointer-events-none",
          fillViewport
            ? cn("top-14 bottom-0 @[47rem]/table-2d:top-[22%]", expanded ? "inset-x-[10%]" : "inset-x-[15%]")
            : "inset-x-[8%] inset-y-[9%] sm:inset-x-[13%]")} />
        <div className={cn("relative z-10 col-start-5 col-end-9 row-start-2 grid place-items-center",
          expanded && "sm:col-start-7 sm:col-end-19")} style={{ gridRowEnd: Math.max(3, lastRow) }}>
          {center}
        </div>
        <TableSeats>
          {seats.map(({ seat: id, style }) => <li key={id} style={style} className={cn(
            "relative z-10 grid min-w-0 justify-items-center",
            expanded && "[grid-column:var(--table-seat-column)/span_4] sm:[grid-column:var(--table-desktop-column)/span_6]",
          )}>{seat(id, false)}</li>)}
        </TableSeats>
      </div>
      {localSeat !== undefined && <div className={cn("relative z-10 mx-auto w-full min-w-0 max-w-4xl px-1", fillViewport && "-mt-8")}>{seat(localSeat, true)}</div>}
    </div>
    {actions && <div data-table-footer className="relative z-20 min-w-0">{actions}</div>}
    <TableMotionLayer />
  </GameTable>;
}
