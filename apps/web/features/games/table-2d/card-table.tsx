import { useRef, type ComponentProps, type ReactNode, type RefObject } from "react";
import { MatchHeader } from "@/components/layout/match-navbar";
import { GameActionBar } from "../game-action-bar";
import { cn } from "@/lib/utils";
import { TableHeading, type TableHeader } from "./components";
import { GameTable, TableLocalHand, TableMotionLayer } from "./layout";
import { OvalTable, tableCardWidths } from "./oval-table";

type Props = ComponentProps<"section"> & {
  board: RefObject<HTMLElement | null>;
  header?: TableHeader;
  isReplay: boolean;
  tableOnly?: boolean;
  hand?: ReactNode;
  actionBar?: Omit<ComponentProps<typeof GameActionBar>, "anchor" | "above" | "aboveClassName" | "contained">;
  table: Omit<ComponentProps<typeof OvalTable>, "ref" | "live">;
};

export function CardTable({ board, header, isReplay, tableOnly, hand, actionBar, table, className, ...props }: Props) {
  const playArea = useRef<HTMLDivElement>(null);
  return <GameTable {...props} ref={board} className={cn("@container [container-name:table-2d_table-oval]", className)}>
    {header && <MatchHeader identity={header.identity} controls={header.controls}><TableHeading header={header} /></MatchHeader>}
    <div className={cn(
      tableCardWidths,
      !isReplay && !tableOnly && "pb-56 sm:pb-60 @[47rem]/table-oval:pb-0",
    )}>
      <OvalTable {...table} ref={playArea} className={cn("@container", tableOnly && "min-h-0", table.className)} live={!isReplay} />
      {tableOnly ? <TableLocalHand>{hand}</TableLocalHand> : actionBar && <GameActionBar {...actionBar} contained={isReplay} anchor={playArea} above={hand}
        aboveClassName="w-[min(56rem,var(--game-action-anchor-width,100%),100%)]" />}
    </div>
    <TableMotionLayer />
  </GameTable>;
}
