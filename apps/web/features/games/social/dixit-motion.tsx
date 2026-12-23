"use client";

import { Component, createRef, type ComponentPropsWithoutRef } from "react";
import { gsap } from "gsap";
import { floatingPiece, tableTiming, travelCard, type Rect } from "../table-2d/motion";

const reducedMotion = "(prefers-reduced-motion: reduce)";
export const dixitCardBack = "/games/dixit/card.png";
const placementDuration = 0.4;
const placementStagger = 0.08;
const galleryDuration = 0.64;

type Pose = Rect & { rotation: number };
type Card = { pose: Pose; art: HTMLImageElement; element: HTMLElement };
type Flight = { piece: HTMLElement; destination?: Card };
type Props = ComponentPropsWithoutRef<"form"> & {
  scene: string;
  handSlots: readonly number[];
  motionEnabled: boolean;
  onAnimating: (busy: boolean) => void;
};

function onScreen(pose: Pose, scroll?: DOMRect) {
  return pose.width > 0 && pose.height > 0 && pose.top < window.innerHeight && pose.top + pose.height > 0 &&
    pose.left < Math.min(window.innerWidth, scroll?.right ?? Infinity) && pose.left + pose.width > Math.max(0, scroll?.left ?? 0);
}

function below(pose: Pose): Pose {
  return { ...pose, top: Math.max(window.innerHeight + 12, pose.top + 32) };
}

function abovePile(pose: Pose, index: number): Pose {
  const side = index % 2 ? 1 : -1;
  return {
    ...pose,
    left: pose.left + side * Math.min(pose.width * 0.4, 32),
    top: pose.top - Math.min(pose.height * 0.65, 88),
    rotation: pose.rotation + side * 12,
  };
}

function flightFace(art: HTMLImageElement) {
  const face = art.cloneNode() as HTMLImageElement;
  face.classList.add("absolute", "inset-0", "rounded-xl");
  face.classList.remove("rounded-[inherit]");
  face.loading = "eager";
  return face;
}

function takePileCard(pile: Card[], art: HTMLImageElement) {
  const exact = pile.findIndex(card => card.art.src === art.src);
  const index = exact >= 0 ? exact : pile.findIndex(card => card.art.getAttribute("src") === dixitCardBack);
  return index >= 0 ? pile.splice(index, 1)[0] : undefined;
}

function readCards(form: HTMLFormElement) {
  const cards = new Map<string, Card>();
  for (const element of form.querySelectorAll<HTMLElement>("[data-dixit-card]")) {
    const art = element.querySelector("img")!;
    const rect = art.getBoundingClientRect();
    const pose = {
      left: rect.left + (rect.width - art.offsetWidth) / 2,
      top: rect.top + (rect.height - art.offsetHeight) / 2,
      width: art.offsetWidth,
      height: art.offsetHeight,
      rotation: Number(element.dataset.dixitAngle ?? 0),
    };
    const scroll = element.closest("[data-dixit-scroll]")?.getBoundingClientRect();
    if (onScreen(pose, scroll)) cards.set(element.dataset.dixitCard!, { pose, art, element });
  }
  return cards;
}

// Capture the outgoing DOM before React moves or removes a row, including its latest scroll and selection.
export class DixitMotionForm extends Component<Props, object, Map<string, Card> | null> {
  private form = createRef<HTMLFormElement>();
  private layer = createRef<HTMLDivElement>();
  private flights = new Map<string, Flight>();
  private finish?: () => void;

  getSnapshotBeforeUpdate(previous: Props) {
    if (previous.scene === this.props.scene || !this.props.motionEnabled || document.hidden || matchMedia(reducedMotion).matches) return null;
    const cards = readCards(this.form.current!);
    for (const [id, { piece, destination }] of this.flights) {
      // A new phase can arrive mid-flight. Continue from the visible card rather than its landing point.
      if (piece.style.visibility === "hidden") {
        if (destination?.element.style.opacity === "0") cards.delete(id);
        continue;
      }
      const pose = {
        left: Number(gsap.getProperty(piece, "x")), top: Number(gsap.getProperty(piece, "y")),
        width: piece.offsetWidth, height: piece.offsetHeight, rotation: Number(gsap.getProperty(piece, "rotation")),
      };
      const art = Array.from(piece.querySelectorAll("img")).find(image => image.style.visibility !== "hidden");
      if (art && onScreen(pose)) cards.set(id, { pose, art, element: piece });
      else cards.delete(id);
    }
    return cards;
  }

  componentDidUpdate(previous: Props, _state: object, before: Map<string, Card> | null) {
    if (!this.props.motionEnabled || previous.scene !== this.props.scene) this.finish?.();
    if (!before) return;

    const form = this.form.current!;
    const current = readCards(form);
    const hands = new Set(this.props.handSlots);
    const submitted = Array.from(before.keys()).filter(id => id.startsWith("hand:") && !hands.has(Number(id.slice(5))));
    const pileIds = Array.from(current.keys()).filter(id => id.startsWith("pile:"));
    const pileOrigins = Array.from(before.entries()).filter(([id]) => id.startsWith("pile:")).map(([, card]) => card);
    const remainingPile = [...pileOrigins];
    const pileEnd = pileOrigins.at(-1)?.pose;
    const galleryArea = form.querySelector("[data-dixit-gallery]")?.getBoundingClientRect();
    const dealing = Array.from(current.keys()).some(id => id.startsWith("gallery:") && !before.has(id));
    const galleryCount = form.querySelectorAll('[data-dixit-card^="gallery:"]').length;
    const incomingCount = dealing && pileEnd ? Math.max(0, galleryCount - pileOrigins.length - submitted.length) : 0;
    const dealStart = incomingCount > 0 ? placementDuration + (incomingCount - 1) * placementStagger : 0;
    const clearingGallery = Array.from(before.keys()).some(id => id.startsWith("gallery:") && !current.has(id));
    const consumed = new Set<string>();
    const context = gsap.context(() => {}, form);
    const timeline = context.add(() => {
      const movement = gsap.timeline({ paused: true });
      const fly = (id: string, art: HTMLImageElement, from: Pose, to: Pose, delay: number, duration: number, target?: Card,
        placement?: { from: Pose; at: number }, reveal = false) => {
        const front = flightFace(art);
        const piece = floatingPiece(form, front, placement?.from ?? from, "invisible [perspective:700px]");
        if (!piece) return;
        piece.dataset.dixitFlight = id;
        this.flights.set(id, { piece, destination: target });
        const start = { x: from.left, y: from.top, rotation: from.rotation };
        if (placement) {
          const { from: entry, at } = placement;
          gsap.set(piece, { x: entry.left, y: entry.top, rotation: entry.rotation, opacity: 0, zIndex: 1 });
          movement.set(piece, { visibility: "visible" }, at)
            .to(piece, { opacity: 1, duration: 0.15 }, at);
          travelCard(movement, piece, { x: entry.left, y: entry.top, rotation: entry.rotation }, start, at, placementDuration, "power3.out");
        } else {
          gsap.set(piece, { ...start, visibility: "visible" });
        }
        if (duration > 0) {
          travelCard(movement, piece, start,
            { x: to.left, y: to.top, width: to.width, height: to.height, rotation: to.rotation }, delay, duration);
        }
        if (target) {
          gsap.set(target.element, { opacity: 0 });
          movement.set(target.element, { clearProps: "opacity" }, delay + duration);
          if (art.src !== target.art.src) {
            const back = flightFace(target.art);
            piece.append(back);
            const half = Math.min(duration, tableTiming.flip) / 2;
            const turnAt = delay + (reveal ? duration - half * 2 : (duration - half * 2) / 2);
            gsap.set(back, { visibility: "hidden", rotationY: -90 });
            movement.to(front, { rotationY: 90, duration: half, ease: "power1.in" }, turnAt)
              .set(front, { visibility: "hidden" }, turnAt + half)
              .set(back, { visibility: "visible" }, turnAt + half)
              .to(back, { rotationY: 0, duration: half, ease: "power1.out" }, turnAt + half);
          }
        }
        movement.set(piece, { visibility: "hidden", opacity: 0 }, delay + duration);
      };

      let dealingIndex = 0;
      let incomingIndex = 0;
      for (const [id, destination] of current) {
        const isGallery = id.startsWith("gallery:");
        const pileIndex = pileIds.indexOf(id);
        const submittedId = isGallery ? `hand:${id.slice(8)}` : pileIndex >= 0 ? submitted[pileIndex - (pileIds.length - submitted.length)] : undefined;
        const sent = submittedId && submitted.includes(submittedId) ? before.get(submittedId) : undefined;
        const previousCard = sent ?? before.get(id);
        const { pose: to } = destination;
        if (previousCard && !sent && Math.abs(previousCard.pose.left - to.left) < 1 &&
            Math.abs(previousCard.pose.top - to.top) < 1 && Math.abs(previousCard.pose.width - to.width) < 1 &&
            Math.abs(previousCard.pose.height - to.height) < 1 && previousCard.pose.rotation === to.rotation &&
            previousCard.art.src === destination.art.src) continue;
        if (sent && submittedId) consumed.add(submittedId);
        const deal = isGallery && !previousCard;
        const fromPile = deal ? takePileCard(remainingPile, destination.art) : undefined;
        const newEntry = pileIndex >= 0 && !previousCard;
        if (newEntry) {
          const at = incomingIndex++ * placementStagger;
          fly(id, destination.art, to, to, at + placementDuration, 0, destination, { from: abovePile(to, pileIndex), at });
          continue;
        }
        const lateEntry = deal && !fromPile && pileEnd && incomingIndex < incomingCount;
        const from = previousCard?.pose ?? fromPile?.pose ?? (lateEntry ? pileEnd : deal && galleryArea ? {
          left: galleryArea.left + galleryArea.width / 2 - to.width * 0.35,
          top: galleryArea.top + galleryArea.height / 2 - to.height * 0.35,
          width: to.width * 0.7, height: to.height * 0.7, rotation: -4,
        } : below(to));
        const art = previousCard?.art ?? fromPile?.art ?? (deal ? flightFace(destination.art) : destination.art);
        if (deal && !fromPile) art.src = dixitCardBack;
        const placement = lateEntry ? { from: abovePile(from, pileOrigins.length + incomingIndex), at: incomingIndex++ * placementStagger } : undefined;
        const delay = deal ? dealStart + Math.min(dealingIndex++ * 0.075, 0.38)
          : clearingGallery && id.startsWith("hand:") ? 0.15 : 0;
        fly(id, art, from, to, delay, deal ? galleryDuration : sent ? tableTiming.travel : 0.38, destination, placement, deal);
      }
      for (const [id, card] of before) {
        if (current.has(id) || consumed.has(id) || (dealing && id.startsWith("pile:"))) continue;
        fly(id, card.art, card.pose, below(card.pose), 0, 0.34);
      }
      return movement;
    });
    if (!timeline.duration()) {
      context.revert();
      return;
    }

    const media = matchMedia(reducedMotion);
    const finish = () => {
      this.finish = undefined;
      context.revert();
      this.flights.clear();
      this.layer.current?.replaceChildren();
      window.removeEventListener("resize", finish);
      document.removeEventListener("visibilitychange", finish);
      media.removeEventListener("change", finish);
      this.props.onAnimating(false);
    };
    this.finish = finish;
    window.addEventListener("resize", finish);
    document.addEventListener("visibilitychange", finish);
    media.addEventListener("change", finish);
    this.props.onAnimating(true);
    timeline.eventCallback("onComplete", finish).play();
  }

  componentWillUnmount() {
    this.finish?.();
  }

  render() {
    const { scene: _scene, handSlots: _handSlots, motionEnabled: _motionEnabled, onAnimating: _onAnimating, children, ...props } = this.props;
    void _scene; void _handSlots; void _motionEnabled; void _onAnimating;
    return <form ref={this.form} {...props}>
      {children}
      <div ref={this.layer} data-table-motion-layer aria-hidden="true" className="pointer-events-none fixed inset-0 z-30 overflow-hidden" />
    </form>;
  }
}
