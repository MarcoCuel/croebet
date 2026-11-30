"use client";

import { Settings } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { actionBarPositions, gameShortcutKeys, shortcutLabel, type useGameActionBar } from "./use-game-action-bar";

type ActionBarPreferences = ReturnType<typeof useGameActionBar>;

export function GameActionBar({ children, status, wide = false, contained = false, above, settings }: {
  children?: ReactNode;
  status?: ReactNode;
  wide?: boolean;
  contained?: boolean;
  above?: ReactNode;
  settings?: ActionBarPreferences;
}) {
  return (
    <div className={cn(
      "pointer-events-none z-30 flex flex-col items-center gap-2",
      contained ? "relative w-full shrink-0" : "fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] px-4",
    )} data-game-actions>
      {above}
      <div data-game-action-panel className={cn(
        "pointer-events-auto max-w-full rounded-panel border border-contrast/6 bg-surface/95 p-2 shadow-lg backdrop-blur-md",
        settings?.position === "left" && "self-start",
        settings?.position === "right" && "self-end",
        settings
          ? "grid h-28 w-md grid-rows-[2.5rem_minmax(0,1fr)] gap-1"
          : cn("flex flex-wrap items-center justify-center gap-4 [&:not(:has(button,summary))_h2]:p-2", wide ? "w-xl" : "w-fit"),
      )}>
        {settings ? <>
          <div className="grid min-w-0 grid-cols-[2.25rem_minmax(0,1fr)_2.25rem] grid-rows-[minmax(0,1fr)] items-start">
            <div role="status" aria-live="polite" className="col-start-2 max-h-full self-center overflow-y-auto wrap-anywhere text-center text-sm leading-5 font-medium" data-lenis-prevent>
              {status}
            </div>
            <ActionBarSettings settings={settings} />
          </div>
          <div className="min-h-0 overflow-auto" data-lenis-prevent>
            <div className="flex min-h-full flex-wrap items-center justify-center gap-2 text-center">{children}</div>
          </div>
        </> : children}
      </div>
    </div>
  );
}

function ActionBarSettings({ settings }: { settings: ActionBarPreferences }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="flat" size="icon-sm" className="col-start-3" aria-label="Configurar barra de ações" title="Configurar barra de ações">
          <Settings className="size-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Barra de ações</DialogTitle>
        <div className="mt-5 grid gap-5">
          <fieldset className="grid grid-cols-3 gap-2">
            <legend className="mb-2 text-sm font-medium">Posição da barra</legend>
            {actionBarPositions.map(({ id: position, label }) => (
              <Button key={position} size="sm" variant={settings.position === position ? "default" : "secondary"}
                aria-pressed={settings.position === position} onClick={() => settings.setPosition(position)}>
                {label}
              </Button>
            ))}
          </fieldset>
          {settings.shortcuts.length > 0 && (
            <fieldset className="grid gap-3">
              <legend className="mb-2 text-sm font-medium">Atalhos deste jogo</legend>
              {settings.shortcuts.map(shortcut => (
                <label key={shortcut.id} className="grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-3 text-sm">
                  <span>{shortcut.label}</span>
                  <Select value={shortcut.key ?? ""} onChange={event => settings.setShortcut(shortcut.id, event.target.value)}>
                    <option value="">Sem atalho</option>
                    {gameShortcutKeys.map(key => (
                      <option key={key} value={key} disabled={settings.shortcuts.some(other => other.id !== shortcut.id && other.key === key)}>
                        {shortcutLabel(key)}
                      </option>
                    ))}
                  </Select>
                </label>
              ))}
              <Button variant="secondary" size="sm" className="justify-self-start" onClick={settings.resetShortcuts}>Restaurar atalhos</Button>
            </fieldset>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function GameShortcutButton({ shortcut, label, ...props }: Omit<ComponentProps<typeof Button>, "asChild"> & {
  shortcut?: string;
  label: string;
}) {
  return <Button size="sm" aria-keyshortcuts={shortcut} title={shortcut ? `${label} (${shortcutLabel(shortcut)})` : label} {...props}>
    {label}
    {shortcut && <kbd aria-hidden="true" className="hidden font-sans text-xs opacity-70 sm:inline">{shortcutLabel(shortcut)}</kbd>}
  </Button>;
}
