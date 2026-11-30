"use client";

import {
  ChevronDown,
  ChevronsUpDown,
  Wallet,
  Settings,
  Moon,
  LogOut,
  UserRound,
  Hammer,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useRef, useState } from "react";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useSession } from "./session-context";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { useTheme } from "@/features/theme/theme-provider";

export function AccountMenu({
  name,
  sidebar = false,
}: {
  name: string;
  sidebar?: boolean;
}) {
  const { signOut, avatar, permissions, displayName, username } = useSession();
  const visibleName = displayName ?? name;
  const { theme, setTheme } = useTheme();
  const trigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const profile = { name: visibleName, avatarUrl: avatar };
  return (
    <>
      <DropdownMenu>
        {sidebar ? (
          <div className="flex h-11 w-full shrink-0 items-center rounded-panel hover:bg-contrast/10">
            <ProfileLink
              profile={{ ...profile, username }}
              aria-label={`Perfil de ${visibleName}`}
              className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-panel pl-1.5 text-sm"
            >
              <ProfileAvatar profile={{ ...profile, username }} />
              <span data-profile-name className="min-w-0 truncate text-left">{visibleName}</span>
            </ProfileLink>
            <DropdownMenuTrigger asChild>
              <Button ref={trigger} variant="ghost" size="icon-sm" className="h-11 w-6 rounded-panel sm:w-8" aria-label={`Conta de ${visibleName}`}>
                <ChevronsUpDown className="size-4 text-muted" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
          </div>
        ) : (
          <DropdownMenuTrigger asChild>
            <Button ref={trigger} variant="secondary" className="h-11 gap-1 px-1.5 py-0 pr-2" aria-label={`Conta de ${visibleName}`}>
              <ProfileAvatar profile={profile} />
              <ChevronDown className="size-4 text-muted" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        )}
        <DropdownMenuContent
          side={sidebar ? "top" : "bottom"}
          align={sidebar ? "start" : "end"}
          onCloseAutoFocus={(event) => {
            if (openingDialog.current) {
              event.preventDefault();
              openingDialog.current = false;
            }
          }}
        >
          {username && (
            <DropdownMenuItem asChild>
              <Link href={`/perfil/${encodeURIComponent(username)}`}>
                <UserRound className="size-4" aria-hidden="true" />
                Perfil
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              openingDialog.current = true;
              trigger.current?.focus();
              setSettingsOpen(true);
            }}
          >
            <Settings className="size-4" aria-hidden="true" />
            Configurações
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Moon className="size-4" aria-hidden="true" />
              Tema
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={theme}
                onValueChange={(value) => {
                  if (
                    value === "light" ||
                    value === "dark" ||
                    value === "dark-contrast" ||
                    value === "system"
                  )
                    setTheme(value);
                }}
              >
                <DropdownMenuRadioItem value="light">
                  Claro
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">Escuro</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark-contrast">Escuro (Contraste)</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  Sistema
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          {permissions.canManageSite && (
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <Hammer className="size-4" aria-hidden="true" />
                Admin
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href="/carteira">
              <Wallet className="size-4" aria-hidden="true" />
              Carteira
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={signOut}>
            <LogOut className="size-4" aria-hidden="true" />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      />
    </>
  );
}
