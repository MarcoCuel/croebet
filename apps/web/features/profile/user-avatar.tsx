"use client";

import Image from "next/image";
import type { ComponentProps } from "react";
import { Avatar } from "@/components/ui/avatar";
import { useUserOnline } from "./online-users-provider";

export function UserAvatar({ username, equippedHatUrl, children, ...props }: ComponentProps<typeof Avatar> & { username?: string | null; equippedHatUrl?: string | null }) {
  return <Avatar {...props}>
    {children}
    {equippedHatUrl && <Image
      data-slot="avatar-hat"
      src={equippedHatUrl}
      alt=""
      aria-hidden="true"
      width={64}
      height={64}
      unoptimized
      className="pointer-events-none absolute -top-[29%] -left-[29%] z-10 size-[72%] object-contain"
    />}
    {username && <PresenceDot username={username} />}
  </Avatar>;
}

function PresenceDot({ username }: { username: string }) {
  const online = useUserOnline(username);
  return online ? (
    <span
      aria-hidden="true"
      data-slot="avatar-presence"
      className="pointer-events-none absolute right-[15%] bottom-[15%] size-[30%] min-h-2 min-w-2 max-h-3.5 max-w-3.5 translate-x-1/2 translate-y-1/2 rounded-full border border-surface bg-tertiary"
    />
  ) : null;
}
