"use client";

import { Component, createRef, type ComponentPropsWithoutRef } from "react";
import { gsap } from "gsap";
import { floatingCard, tableTiming, travelCard, type Rect } from "../table-2d/motion";

const reducedMotion = "(prefers-reduced-motion: reduce)";
export const dixitCardBack = "/games/dixit/card.png";

type Pose = Rect & { rotation: number };
type Card = { pose: Pose; art: HTMLImageElement; element: HTMLElement };
type Flight = { piece: HTMLElement; destination?: Card };
type Props = ComponentPropsWithoutRef<"form"> & {
  scene: string;
  handSlots: readonly number[];
  motionEnabled: boolean;
};

function onScreen(pose: Pose, scroll?: DOMRect) {
  return pose.width > 0 && pose.height > 0 && pose.top < window.innerHeight && pose.top + pose.height > 0 &&
    pose.left < Math.min(window.innerWidth, scroll?.right ?? Infinity) && pose.left + pose.width > Math.max(0, scroll?.left ?? 0);
}

function below(pose: Pose): Pose {
  return { ...pose, top: Math.max(window.innerHeight + 12, pose.top + 32) };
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
    const anonymousPile = pileOrigins.filter(card => card.art.getAttribute("src") === dixitCardBack);
    const galleryArea = form.querySelector("[data-dixit-gallery]")?.getBoundingClientRect();
    const dealing = Array.from(current.keys()).some(id => id.startsWith("gallery:") && !before.has(id));
    const clearingGallery = Array.from(before.keys()).some(id => id.startsWith("gallery:") && !current.has(id));
    const consumed = new Set<string>();
    const context = gsap.context(() => {}, form);
    const timeline = context.add(() => {
      const movement = gsap.timeline({ paused: true });
      const fly = (id: string, art: HTMLImageElement, from: Pose, to: Pose, delay: number, duration: number, target?: Card) => {
        const piece = floatingCard(form, art, from);
        if (!piece) return;
        piece.dataset.dixitFlight = id;
        this.flights.set(id, { piece, destination: target });
        const start = { x: from.left, y: from.top, rotation: from.rotation };
        gsap.set(piece, { ...start, visibility: "visible" });
        travelCard(movement, piece, start,
          { x: to.left, y: to.top, width: to.width, height: to.height, rotation: to.rotation }, delay, duration);
        if (target) {
          gsap.set(target.element, { opacity: 0 });
          movement.set(target.element, { clearProps: "opacity" }, delay + duration);
          if (art.src !== target.art.src) {
            const front = piece.querySelector("img")!;
            const back = target.art.cloneNode() as HTMLImageElement;
            back.classList.add("absolute", "inset-0");
            piece.append(back);
            const half = duration / 2;
            gsap.set(back, { visibility: "hidden", rotationY: -90 });
            movement.to(front, { rotationY: 90, duration: half, ease: "power1.in" }, delay)
              .set(front, { visibility: "hidden" }, delay + half)
              .set(back, { visibility: "visible" }, delay + half)
              .to(back, { rotationY: 0, duration: half, ease: "power1.out" }, delay + half);
          }
        }
        movement.set(piece, { visibility: "hidden" }, delay + duration);
      };

      let dealingIndex = 0;
      for (const [id, destination] of current) {
        const isGallery = id.startsWith("gallery:");
        const pileIndex = pileIds.indexOf(id);
        const submittedId = isGallery ? `hand:${id.slice(8)}` : pileIndex >= 0 ? submitted[pileIndex - (pileIds.length - submitted.length)] : undefined;
        const sent = submittedId && submitted.includes(submittedId) ? before.get(submittedId) : undefined;
        const previousCard = sent ?? before.get(id);
        const { pose: to } = destination;
        if (previousCard && !sent && Math.abs(previousCard.pose.left - to.left) < 1 &&
            Math.abs(previousCard.pose.top - to.top) < 1 && Math.abs(previousCard.pose.width - to.width) < 1 &&
            previousCard.pose.rotation === to.rotation) continue;
        if (sent && submittedId) consumed.add(submittedId);
        const deal = isGallery && !previousCard;
        const fromPile = deal ? pileOrigins.find(card => card.art.src === destination.art.src)
          ?? (anonymousPile.length ? anonymousPile[dealingIndex % anonymousPile.length] : undefined) : undefined;
        const from = previousCard?.pose ?? fromPile?.pose ?? (deal && galleryArea ? {
          left: galleryArea.left + galleryArea.width / 2 - to.width * 0.35,
          top: galleryArea.top + galleryArea.height / 2 - to.height * 0.35,
          width: to.width * 0.7, height: to.height * 0.7, rotation: -4,
        } : pileIndex >= 0 ? { ...to, top: to.top - Math.min(to.height, 80) } : below(to));
        const delay = deal ? Math.min(dealingIndex++ * 0.055, 0.24) : clearingGallery && id.startsWith("hand:") ? 0.15 : 0;
        fly(id, previousCard?.art ?? fromPile?.art ?? destination.art, from, to, delay, sent || deal ? tableTiming.travel : 0.38, destination);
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
    };
    this.finish = finish;
    window.addEventListener("resize", finish);
    document.addEventListener("visibilitychange", finish);
    media.addEventListener("change", finish);
    timeline.eventCallback("onComplete", finish).play();
  }

  componentWillUnmount() {
    this.finish?.();
  }

  render() {
    const { scene: _scene, handSlots: _handSlots, motionEnabled: _motionEnabled, children, ...props } = this.props;
    void _scene; void _handSlots; void _motionEnabled;
    return <form ref={this.form} {...props}>
      {children}
      <div ref={this.layer} data-table-motion-layer aria-hidden="true" className="pointer-events-none fixed inset-0 z-30 overflow-hidden" />
    </form>;
  }
}
