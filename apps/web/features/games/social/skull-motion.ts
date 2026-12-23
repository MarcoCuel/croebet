import type { RefObject } from "react";
import type { SocialView } from "@croebet/shared";
import { cardFace, flipCard, flyCardArt, relativeRect, tableAnchor, tableTiming, useTableTimeline, type Rect, type TableMotionOptions } from "../table-2d/motion";

type Piece = { rect: Rect; art: HTMLElement };
type Snapshot = {
  round: number;
  table: NonNullable<SocialView["skull"]>;
  scores: number[];
  pieces: Map<string, Piece>;
  anchors: Map<string, Rect>;
};

/** Only rendered, viewer-authorized artwork enters the shared motion layer. */
export function useSkullMotion(boardRef: RefObject<HTMLElement | null>, state: SocialView, ownSeat: number | undefined,
  motion: TableMotionOptions, onAnimating?: (busy: boolean) => void,
) {
  useTableTimeline(boardRef, state.step, `${motion.scope ?? ""}:${ownSeat ?? "public"}`, motion, (board): Snapshot => {
    const bounds = board.getBoundingClientRect();
    const pieces = new Map<string, Piece>();
    const anchors = new Map<string, Rect>();
    for (const anchor of board.querySelectorAll<HTMLElement>("[data-table-anchor]")) {
      anchors.set(anchor.dataset.tableAnchor!, relativeRect(anchor, bounds));
    }
    for (const element of board.querySelectorAll<HTMLElement>("[data-skull-piece]")) {
      const disc = element.querySelector<HTMLElement>("[data-skull-disc]");
      if (!disc) continue;
      const art = disc.cloneNode(true) as HTMLElement;
      art.style.width = "100%";
      art.style.height = "100%";
      pieces.set(element.dataset.skullPiece!, {rect: relativeRect(disc, bounds), art});
    }
    return {round: state.round, table: state.skull!, scores: state.players.map(p => p.score), pieces, anchors};
  }, (board, timeline, previous, current) => {
    if (!previous) return;
    const element = (key: string) => Array.from(board.querySelectorAll<HTMLElement>("[data-skull-piece]")).find(el => el.dataset.skullPiece === key)?.querySelector<HTMLElement>("[data-skull-disc]");
    function fly(piece: Piece, target: Rect, at: number, {reveal = false, turnBack = false, destination, fadeIn = false}: {
      reveal?: boolean; turnBack?: boolean; destination?: HTMLElement; fadeIn?: boolean;
    } = {}) {
      const floating = flyCardArt(board, timeline, piece.art, piece.rect, target, at, {reveal});
      if (!floating) return;
      if (fadeIn) timeline.fromTo(floating, {opacity: 0}, {opacity: 1, duration: tableTiming.travel, ease: "power1.out"}, at);
      if (turnBack) flipCard(timeline, cardFace(floating), 0, 180, at + 0.12);
      if (destination) {
        timeline.set(destination, {opacity: 0}, 0);
        timeline.set(destination, {clearProps: "opacity"}, at + tableTiming.travel);
      }
    }
    if (current.round !== previous.round) {
      let order = 0;
      for (const [key, piece] of previous.pieces) {
        if (!key.startsWith("reveal:") && !key.startsWith("stack:")) continue;
        const seat = Number(key.split(":")[1]);
        const hand = seat === ownSeat ? current.anchors.get(`hand:${seat}`) : current.anchors.get(`identity:${seat}`);
        if (hand) {
          const size = Math.min(piece.rect.width, hand.width, hand.height);
          const target = {left:hand.left+(hand.width-size)/2,top:hand.top+(hand.height-size)/2,width:size,height:size};
          fly(piece, target, order++ * 0.04, {turnBack: key.startsWith("reveal:") && seat !== ownSeat});
        }
      }
      const hand = ownSeat === undefined ? null : tableAnchor(board, `hand:${ownSeat}`);
      if (order && hand) {
        timeline.set(hand, {opacity: 0}, 0).set(hand, {clearProps:"opacity"}, timeline.duration());
      }
    } else {
      current.table.seats.forEach((pile, seat) => {
        const old = previous.table.seats[seat];
        if (pile.count > old.count) {
          const key = `stack:${seat}:${pile.count - 1}`;
          const target = current.pieces.get(key), destination = element(key);
          if (target && destination) {
            const played = seat === ownSeat ? previous.table.ownHand.find(card => previous.table.ownHand.filter(c => c === card).length > current.table.ownHand.filter(c => c === card).length) : undefined;
            const source = played ? previous.pieces.get(`hand:${seat}:${played}:0`) : undefined;
            const entryOffset = Number.parseFloat(getComputedStyle(board.ownerDocument.documentElement).fontSize);
            const origin = source?.rect ?? {...target.rect, top:target.rect.top-entryOffset};
            fly({rect:origin, art:source?.art ?? target.art}, target.rect, 0, {turnBack: !!source, destination, fadeIn: !source});
          }
        }
        for (let index = old.revealed.length; index < pile.revealed.length; index++) {
          const key = `reveal:${seat}:${index}`, target = current.pieces.get(key), destination = element(key);
          const source = previous.pieces.get(`stack:${seat}:${old.count - 1}`);
          // The new face has just become public. Its reverse remains the owner's common back.
          if (source && target && destination) fly({rect:source.rect, art:target.art}, target.rect, (index - old.revealed.length) * tableTiming.stagger, {reveal: true, destination});
        }
        const mat = board.querySelector<HTMLElement>(`[data-skull-motion-mat="${seat}"]`);
        if (mat && current.scores[seat] > previous.scores[seat]) {
          const at = timeline.duration();
          flipCard(timeline, mat, 180, 0, at, 0.5);
          timeline.set(mat, {clearProps:"transform"}, at + 0.5);
        } else if (mat && pile.remaining < old.remaining) {
          timeline.to(mat, {x: 6, duration: 0.06, repeat: 3, yoyo: true}, timeline.duration())
            .set(mat, {clearProps:"transform"});
        }
      });
      // Existing central discs slide aside when another disc joins the display.
      for (const [key, target] of current.pieces) {
        if (!key.startsWith("reveal:")) continue;
        const from = previous.pieces.get(key), disc = element(key);
        if (!from || !disc) continue;
        if (Math.abs(from.rect.left - target.rect.left) < 1 && Math.abs(from.rect.top - target.rect.top) < 1) continue;
        timeline.fromTo(disc, {x:from.rect.left-target.rect.left,y:from.rect.top-target.rect.top}, {x:0,y:0,duration:tableTiming.reorder,clearProps:"transform"}, 0);
      }
    }
  }, onAnimating, !motion.scope?.endsWith(":offline"));
}
