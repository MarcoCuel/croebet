"use client";

import type { ComponentProps } from "react";
import { Avatar } from "@/components/ui/avatar";
import { useUserOnline } from "./online-users-provider";

export function UserAvatar({ username, children, ...props }: ComponentProps<typeof Avatar> & { username?: string | null }) {
  return <Avatar {...props}>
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
      className="pointer-events-none absolute right-[12.5%] bottom-[12.5%] size-1/4 rounded-full border border-surface bg-tertiary"
    />
  ) : null;
}
