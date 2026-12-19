"use client";

import { DecorativeBanner } from "./decorative-banner";

export function CroinBanner({ className }: { className?: string }) {
  return <DecorativeBanner kind="croin" className={className} />;
}
