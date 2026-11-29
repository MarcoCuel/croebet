"use client";

import type { ComponentProps } from "react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useUserOnline } from "./online-users-provider";

export function UserAvatar({ username, children, className, ...props }: ComponentProps<typeof Avatar> & { username?: string | null }) {
  return <Avatar className={cn("overflow-visible", className)} {...props}>
    {children}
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
