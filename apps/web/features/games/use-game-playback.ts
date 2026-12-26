"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loveViewSchema, type GameRoom, type GameRoomSync } from "@croebet/shared";
import { retainLoveHand, revealConfirmedLoveHand } from "./love-letter/presentation-frames";
import { standardLogLength } from "./standard-decision";

const coupFrameSpacing = 220;
const coupQueueLimit = 3;
const soloQueueLimit = 4;

/** Public frames are presentation only. Commands always use the confirmed room. */
export function useGamePlayback(initialRoom: GameRoom | null = null, cue?: () => void) {
  const [room, setRoom] = useState<GameRoom | null>(initialRoom);
  const [animating, setAnimating] = useState(false);
  const [motionEpoch, setMotionEpoch] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [soloConfirmedVersion, setSoloConfirmedVersion] = useState(initialRoom?.version);
  const confirmed = useRef<GameRoom | null>(initialRoom);
  const queue = useRef<GameRoom[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presentationBusy = useRef(false);
  const waiting = useRef(false);
  const resume = useRef<() => void>(() => {});
  const logLength = useRef(standardLogLength(initialRoom?.state));
  const onCue = useRef(cue);
  useEffect(() => { onCue.current = cue; }, [cue]);
  const cueFrame = useCallback((state: unknown) => {
    const length = standardLogLength(state);
    if (length <= logLength.current) return;
    logLength.current = length;
    onCue.current?.();
  }, []);
  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    queue.current = [];
    waiting.current = false;
  }, []);
  const advance = useCallback(function nextFrame() {
    if (presentationBusy.current && !document.hidden) { waiting.current = true; return; }
    waiting.current = false;
    const next = queue.current.shift();
    if (!next || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stop(); setRoom(confirmed.current); setAnimating(false); logLength.current = standardLogLength(confirmed.current?.state); return;
    }
    cueFrame(next.state);
    setRoom(next);
    const summary = next.status !== "lobby" && next.state.phase === "summary";
    // The final frame waits for the table timeline and the shared result delay.
    // A confirmed Love Letter frame can also release the next decision without a frame interval.
    if ((next.status === "finished" || next.game === "love-letter") && !queue.current.length && next.version === confirmed.current?.version) {
      timer.current = null;
      setAnimating(false);
      return;
    }
    timer.current = setTimeout(nextFrame, next.game === "coup" ? coupFrameSpacing : next.game === "love-letter" ? summary ? 1800 : 1000 : summary ? 2400 : 1400);
  }, [stop, cueFrame]);
  useEffect(() => { resume.current = advance; }, [advance]);
  const setPresentationBusy = useCallback((busy: boolean) => {
    presentationBusy.current = busy;
    setPresenting(busy);
    if (!busy && waiting.current) {
      waiting.current = false;
      timer.current = setTimeout(() => resume.current(), 0);
    }
  }, []);
  // Each Solo frame starts after the previous commit has measured the table
  // and reported its animation. A burst of socket events cannot batch the frames away.
  useEffect(() => {
    if (room?.game !== "solo" || !animating || presenting || presentationBusy.current) return;
    const next = queue.current.shift();
    if (next) {
      cueFrame(next.state);
      setRoom(next);
    } else {
      setAnimating(false);
    }
  }, [room, animating, presenting, cueFrame]);
  const receive = useCallback((sync: GameRoomSync) => {
    const previous = confirmed.current;
    if (previous?.code === sync.room.code && previous.version > sync.room.version) return;
    confirmed.current = sync.room;
    const { room: latest } = sync;
    if (latest.status === "abandoned") {
      stop();
      setRoom(latest);
      setAnimating(false);
      return;
    }
    if (previous?.code === latest.code && previous.version === latest.version &&
        previous.participants.some((person, index) => person.equippedHatUrl !== latest.participants[index]?.equippedHatUrl)) {
      // Refresh the identity on queued frames without replaying their actions.
      queue.current = queue.current.map(frame => frame.version === latest.version ? latest : { ...frame, participants: latest.participants });
      setRoom(current => {
        if (current?.code !== latest.code) return current;
        return current.version === latest.version ? latest : { ...current, participants: latest.participants };
      });
      return;
    }
    if (latest.game === "solo") {
      setSoloConfirmedVersion(latest.version);
      const sameMatch = previous?.code === latest.code;
      if (sameMatch && previous.version === latest.version) {
        const last = queue.current.length - 1;
        if (queue.current[last]?.version === latest.version) queue.current[last] = latest;
        else setRoom(current => current?.code === latest.code && current.version === latest.version ? latest : current);
        return;
      }
      const canAnimate = sameMatch && previous.status === "playing" &&
        (latest.status === "playing" || latest.status === "finished") &&
        latest.version === previous.version + 1 && queue.current.length < soloQueueLimit &&
        !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (canAnimate) {
        queue.current.push(latest);
        setAnimating(true);
      } else {
        stop();
        if (sameMatch && previous.status === "playing") setMotionEpoch(epoch => epoch + 1);
        setPresenting(false);
        setRoom(latest);
        setAnimating(false);
        logLength.current = standardLogLength(latest.state);
      }
      return;
    }
    if (latest.game === "coup" && latest.status === "playing" && "choices" in latest.state &&
        latest.state.deadline !== null && latest.state.choices.some(choice => choice.key.includes("@"))) {
      // The deadline runs on the server. A viewer who can react needs the
      // current controls immediately, even with older animations queued.
      stop(); setRoom(latest); setAnimating(false); logLength.current = standardLogLength(latest.state); return;
    }
    if (previous?.code === sync.room.code && previous.status === "playing" && sync.room.game === "coup" &&
        (sync.room.status === "playing" || sync.room.status === "finished") &&
        !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Coup receives private snapshots, including after a local command.
      // Repeated snapshots should neither cut an animation nor replay it.
      if (previous.version === sync.room.version) {
        if (!timer.current) setRoom(sync.room);
        return;
      }
      if (sync.room.version !== previous.version + 1 || queue.current.length >= coupQueueLimit) {
        queue.current = [sync.room];
      } else {
        queue.current.push(sync.room);
      }
      if (!timer.current) { setAnimating(true); advance(); }
      return;
    }
    if (latest.game === "love-letter" && sync.reset && previous &&
        (previous.code !== latest.code || latest.version > previous.version + 1)) {
      setMotionEpoch(epoch => epoch + 1);
    }
    if (latest.game === "dixit" && latest.status !== "lobby" && "dixit" in latest.state && latest.state.dixit) {
      // Live hands transition between authorized viewer projections. Public frames omit the hand.
      stop();
      if (sync.reset && previous?.code === latest.code && latest.version > previous.version + 1) setMotionEpoch(epoch => epoch + 1);
      setRoom(latest);
      setAnimating(false);
      if (previous?.code === latest.code && latest.version > previous.version && !document.hidden) cueFrame(latest.state);
      else logLength.current = standardLogLength(latest.state);
      return;
    }
    // Skull receives viewer-specific snapshots, including for confirmed moves.
    if (latest.game === "skull" && !sync.frames.length && previous?.code === latest.code && previous.status === "playing" &&
        (latest.status === "playing" || latest.status === "finished") && latest.version === previous.version + 1 &&
        "skull" in previous.state && "skull" in latest.state && latest.state.step === previous.state.step + 1) {
      onCue.current?.();
    }
    if (previous?.code === sync.room.code && previous.version === sync.room.version) {
      if (sync.reset && latest.game !== "love-letter") { stop(); setAnimating(false); logLength.current = standardLogLength(sync.room.state); }
      if (!timer.current) setRoom(sync.room);
      return;
    }
    // Live single-revision snapshots also belong to the presentation queue.
    // A command receipt or the next bot update must not cut a reveal or a swap.
    if (latest.game === "love-letter" && previous?.code === latest.code &&
        previous.status === "playing" && latest.status !== "lobby" &&
        latest.version === previous.version + 1 && !sync.frames.length &&
        !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      queue.current.push(latest);
      if (!timer.current) { setAnimating(true); advance(); }
      return;
    }
    if (sync.reset || !previous || previous.code !== sync.room.code || sync.room.status === "lobby" || !sync.frames.length) {
      stop(); setRoom(sync.room); setAnimating(false); logLength.current = standardLogLength(sync.room.state); return;
    }
    const finalRoom = sync.room;
    const loveConfirmed = finalRoom.game === "love-letter" ? loveViewSchema.safeParse(finalRoom.state) : null;
    let lovePrevious = finalRoom.game === "love-letter" ? loveViewSchema.safeParse(previous.state) : null;
    const frames = sync.frames.filter(frame => frame.version > previous.version).map(frame => {
      // The last frame must preserve the confirmed lifecycle as well as its
      // authorized projection. A finished game cannot remain "playing" after
      // the queue releases its final frame without another timer tick.
      if (frame.version === finalRoom.version) return finalRoom;
      let state = frame.state;
      if (finalRoom.game === "love-letter") {
        let projected = loveViewSchema.parse(frame.state);
        if (lovePrevious?.success) projected = retainLoveHand(lovePrevious.data, projected);
        if (loveConfirmed?.success) projected = revealConfirmedLoveHand(projected, loveConfirmed.data);
        state = projected;
        lovePrevious = loveViewSchema.safeParse(state);
      }
      return { ...finalRoom, version: frame.version, status: "playing" as const, state };
    });
    if (document.hidden) {
      // A hidden tab advances the presentation logically and hears each new
      // action once; returning shows the confirmed state without replaying.
      for (const frame of frames) cueFrame(frame.state);
      stop(); setRoom(finalRoom); setAnimating(false); logLength.current = standardLogLength(finalRoom.state); return;
    }
    queue.current.push(...frames);
    if (!timer.current && queue.current.length) { setAnimating(true); advance(); }
  }, [advance, stop, cueFrame]);
  const clear = useCallback(() => { stop(); confirmed.current = null; setRoom(null); setAnimating(false); setPresenting(false); logLength.current = 0; }, [stop]);
  useEffect(() => {
    const skip = () => {
      if (document.hidden) {
        stop(); setRoom(confirmed.current); setAnimating(false);
        logLength.current = standardLogLength(confirmed.current?.state);
      }
    };
    document.addEventListener("visibilitychange", skip);
    return () => { stop(); document.removeEventListener("visibilitychange", skip); };
  }, [stop]);
  const catchingUp = room?.game === "solo" && room.version !== soloConfirmedVersion;
  return { room, receive, confirmed, animating: animating || ((room?.game === "solo" || room?.game === "love-letter") && presenting),
    presenting,
    catchingUp, clear, setPresentationBusy, motionEpoch };
}
