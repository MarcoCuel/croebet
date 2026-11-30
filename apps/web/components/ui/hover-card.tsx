"use client";

import * as HoverCardPrimitive from "@radix-ui/react-hover-card";
import { Slot } from "@radix-ui/react-slot";
import { useImperativeHandle, useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const HoverCard = HoverCardPrimitive.Root;

function PointerTarget({ anchor, ref, ...props }: ComponentProps<typeof Slot> & { anchor?: HTMLElement | null }) {
  // Radix ignores touch pointer hover, but its touchstart default also suppresses the link tap.
  const { onTouchStart, onFocus, ...target } = props;
  void onTouchStart;
  const targetRef = useRef<HTMLElement>(null);
  // Radix positions from this ref while pointer and focus events stay on the trigger.
  useImperativeHandle(ref, () => anchor ?? targetRef.current!, [anchor]);
  return <Slot {...target} ref={targetRef} onFocus={event => {
    if (event.currentTarget.matches(":focus-visible")) onFocus?.(event);
  }} />;
}

export function HoverCardTrigger({ anchor, children, ...props }: ComponentProps<typeof HoverCardPrimitive.Trigger> & { anchor?: HTMLElement | null }) {
  return <HoverCardPrimitive.Trigger {...props} asChild><PointerTarget anchor={anchor}>{children}</PointerTarget></HoverCardPrimitive.Trigger>;
}

export function HoverCardContent({ className, align = "start", sideOffset = 6, container, ...props }:
  ComponentProps<typeof HoverCardPrimitive.Content> & { container?: HTMLElement | null }) {
  return <HoverCardPrimitive.Portal container={container}>
    <HoverCardPrimitive.Content
      data-slot="hover-card-content"
      align={align}
      sideOffset={sideOffset}
      collisionPadding={12}
      hideWhenDetached
      className={cn("z-[60] w-72 max-w-[calc(100vw-1.5rem)] rounded-panel border border-contrast/10 bg-surface p-4 text-sm text-foreground shadow-lg", className)}
      {...props}
    />
  </HoverCardPrimitive.Portal>;
}
