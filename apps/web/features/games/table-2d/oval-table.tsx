import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TableCenter, TableSeats } from "./layout";
import { tableSeats } from "./seat-layout";

export const tableCardWidths = "[--table-card-width:clamp(1.75rem,min(8.5vw,11dvh),3.25rem)] max-sm:[--table-card-width:clamp(2.375rem,13.5cqi,3.25rem)] @[66rem]/table-oval:[--table-card-width:clamp(3.25rem,min(5vw,11dvh),5.75rem)]";

type Props = ComponentProps<"div"> & {
  count: number;
  localSeat?: number;
  live: boolean;
  /** Let a viewport-sized parent allocate room for the hand and action bar. */
  fitHeight?: boolean;
  center: ReactNode;
  centerSpace: ReactNode;
  speechSpace?: boolean;
  left?: ReactNode;
  seat: (seat: number, compact: boolean) => ReactNode;
  surfaceClassName?: string;
  surfaceData?: Record<`data-${string}`, boolean | string>;
};

export function OvalTable({ count, localSeat, live, fitHeight = false, center, centerSpace, speechSpace = false, left, seat, surfaceData, surfaceClassName, className, ...props }: Props) {
  const { seats, expanded, lastRow } = tableSeats(count, localSeat);
  const spectator = localSeat === undefined;
  return <div {...props} data-table-playfield className={cn(
    "min-w-0",
    live && !fitHeight && "min-h-[calc(100dvh-var(--header-height))] max-sm:min-h-0 @[47rem]/table-oval:min-h-0",
    fitHeight && "h-full min-h-0",
    className,
  )}>
    <div className={cn(
      "relative grid w-full min-h-72 grid-cols-12 items-center gap-y-6 px-1 py-14",
      lastRow === 4 ? "grid-rows-[auto_minmax(0,1fr)_minmax(0,1fr)_auto]" : "grid-rows-[auto_minmax(0,1fr)_auto]",
      expanded && "sm:grid-cols-[repeat(24,minmax(0,1fr))]",
      live && !fitHeight && "min-h-[max(19rem,calc(100dvh-22rem))] @[47rem]/table-oval:h-[max(25rem,calc(100dvh-12.5rem))]",
      live && !fitHeight && expanded && [
        "@[47rem]/table-oval:pt-[clamp(0rem,calc(100dvh-42rem),3.5rem)] @[47rem]/table-oval:pb-0 @[47rem]/table-oval:gap-y-0",
        lastRow === 4 && "@[47rem]/table-oval:grid-rows-[repeat(4,minmax(0,1fr))]",
      ],
      !fitHeight && "max-sm:gap-y-3 max-sm:pt-6 max-sm:pb-12",
      speechSpace && "pt-18 max-sm:pt-16 @[47rem]/table-oval:pt-[clamp(3rem,calc(100dvh-42rem),3.5rem)]",
      !fitHeight && spectator && "max-sm:pb-6",
      live && !fitHeight && spectator && !expanded && "@[47rem]/table-oval:pb-0",
      !fitHeight && (live ? "max-sm:min-h-[calc(100dvh-var(--header-height)-7.5rem)]" : "max-sm:min-h-[calc(3.5rem+85cqi)]"),
      fitHeight && "h-full min-h-0 gap-y-1 py-2",
    )}>
      <TableCenter {...surfaceData} data-table-surface className={cn(
        !fitHeight && "pointer-events-none bottom-0 top-[8%] my-auto max-h-[min(74cqi,18rem)] @[47rem]/table-oval:top-[22%] @[47rem]/table-oval:max-h-none",
        expanded ? "inset-x-[10%]" : "inset-x-[15%]",
        !fitHeight && "max-sm:top-14 max-sm:my-0 max-sm:max-h-none max-sm:[--table-card-width:clamp(2rem,10cqi,2.75rem)]",
        fitHeight && "pointer-events-none inset-y-[10%] max-h-none",
        surfaceClassName,
      )}>{center}</TableCenter>
      {left && <div className="relative z-10 col-start-1 col-end-5 row-start-2 flex min-w-0 justify-center">{left}</div>}
      <TableSeats>
        {seats.map(({ seat: id, row, column, style }) => {
          const insetSeat = !expanded && (
            (row === 1 && seats.length === 5) || (spectator && seats.length === 6)
          );
          return <li key={id} style={style} className={cn(
            "relative z-10 grid w-full min-w-0 justify-items-center",
            expanded && "[grid-column:var(--table-seat-column)/span_4] sm:[grid-column:var(--table-desktop-column)/span_6]",
            expanded && "sm:[--table-card-width:clamp(2.25rem,min(8cqi,calc((100dvh-28rem)/6)),4.75rem)]",
            !fitHeight && !spectator && !expanded && row === 1 && "sm:translate-y-5 @[47rem]/table-oval:translate-y-0",
            !fitHeight && !spectator && count === 4 && row === 2 && "sm:-translate-y-3 @[47rem]/table-oval:-translate-y-8",
            // Usa a margem sob a mesa que abriga a mão local na visão de jogador.
            live && !fitHeight && spectator && !expanded && row === lastRow && "@[47rem]/table-oval:-mb-16",
            insetSeat && column === 1 && "translate-x-0.5 @[30rem]/table-oval:translate-x-3 @[47rem]/table-oval:translate-x-[15%]",
            insetSeat && column === 9 && "-translate-x-0.5 @[30rem]/table-oval:-translate-x-3 @[47rem]/table-oval:-translate-x-[15%]",
          )}>{seat(id, expanded)}</li>;
        })}
      </TableSeats>
      <div aria-hidden="true" className={cn(
        "invisible relative col-start-5 col-end-9 row-start-2 flex items-center justify-center gap-2 sm:gap-4 max-sm:[--table-card-width:clamp(2rem,10cqi,2.75rem)]",
        expanded && "sm:col-start-10 sm:col-end-16", lastRow === 4 && "row-end-4",
      )}>{centerSpace}</div>
    </div>
  </div>;
}
