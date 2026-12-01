"use client";

import { Settings2, X } from "lucide-react";
import { useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { actionBarPositions, readShortcut, shortcutLabel, type useGameActionBar } from "./use-game-action-bar";

type ActionBarPreferences = ReturnType<typeof useGameActionBar>;

export function GameActionPlayer({ profile }: { profile: ComponentProps<typeof ProfileAvatar>["profile"] }) {
  return <span className="inline-block min-w-0 max-w-full align-baseline text-left whitespace-normal">
    <ProfileAvatar profile={profile} className="inline-flex size-5 align-middle" />
    {" "}<span className="wrap-anywhere">{profile.name}</span>
  </span>;
}

export function GameActionBar({ children, status, inlineStatus = false, wide = false, contained = false, above, settings }: {
  children?: ReactNode;
  status?: ReactNode;
  inlineStatus?: boolean;
  wide?: boolean;
  contained?: boolean;
  above?: ReactNode;
  settings?: ActionBarPreferences;
}) {
  const alignment = settings?.position === "left" ? "self-start" : settings?.position === "right" ? "self-end" : undefined;
  const compactWidth = "w-[min(20rem,calc(100%-1.5rem))] @[25rem]/game-actions:w-[25rem]";
  const panelWidth = wide ? "w-[min(48rem,100%)]" : compactWidth;
  return (
    <div className={cn(
      "pointer-events-none z-30 @container/game-actions group/game-actions flex flex-col items-center gap-2",
      contained ? "relative w-full shrink-0" : "fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] px-4",
    )} data-game-actions data-position={settings?.position}>
      {above && (settings ? (
        <div className={cn("flex justify-center", compactWidth, alignment)}>{above}</div>
      ) : above)}
      <div data-game-action-panel className={cn(
        "pointer-events-auto max-w-full rounded-panel border border-contrast/6 bg-surface/95 p-2 shadow-lg backdrop-blur-md",
        alignment,
        settings
          ? cn(panelWidth, "grid h-[5.25rem] grid-cols-[minmax(0,1fr)_auto] grid-rows-[2rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 p-1.5 @[25rem]/game-actions:h-14 @[25rem]/game-actions:grid-cols-[minmax(0,1fr)_auto_auto] @[25rem]/game-actions:grid-rows-1",
            wide && "@[25rem]/game-actions:grid-cols-[minmax(7rem,1fr)_minmax(0,max-content)_auto]")
          : cn("flex flex-wrap items-center justify-center [&:not(:has(button,summary))_h2]:p-2", inlineStatus ? "gap-2" : "gap-4", wide ? "w-xl" : "w-fit"),
      )}>
        {settings ? <>
          <div className="col-start-1 row-start-1 max-h-full min-w-0 overflow-auto text-center text-sm leading-4 font-medium" data-lenis-prevent>
            <div role="status" aria-live="polite" className="wrap-anywhere">
              {status}
            </div>
          </div>
          <div className={cn("col-span-full col-start-1 row-start-2 max-h-full min-w-0 overflow-auto @[25rem]/game-actions:col-span-1 @[25rem]/game-actions:col-start-2 @[25rem]/game-actions:row-start-1 empty:hidden", !wide && "@[25rem]/game-actions:max-w-[18rem]")} data-lenis-prevent>
            {children && <div className="flex min-h-8 items-center justify-center-safe gap-2 text-center [&>form]:shrink-0">{children}</div>}
          </div>
          <ActionBarSettings settings={settings} />
        </> : <>
          {status && (
            <div role="status" className={cn("px-2 py-1 text-center text-sm font-medium wrap-anywhere", inlineStatus ? "min-w-0 max-w-full" : "basis-full")}>
              {status}
            </div>
          )}
          {children}
        </>}
      </div>
    </div>
  );
}

function ActionBarSettings({ settings }: { settings: ActionBarPreferences }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="flat" size="icon-sm" className="col-start-2 row-start-1 size-6 @[25rem]/game-actions:col-start-3 @[25rem]/game-actions:size-9" aria-label="Configurar barra de ações" title="Configurar barra de ações">
          <Settings2 className="size-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} onEscapeKeyDown={event => {
        if (document.activeElement?.matches('[data-recording="true"]')) event.preventDefault();
      }}>
        <DialogTitle className="sr-only">Barra de ações</DialogTitle>
        <div className="mt-5 grid gap-5">
          <fieldset className="grid grid-cols-3 gap-2">
            <legend className="mb-4 text-sm font-medium text-muted">Posição da barra</legend>
            {actionBarPositions.map(({ id: position, label }) => (
              <Button key={position} variant={settings.position === position ? "default" : "secondary"}
                aria-pressed={settings.position === position} onClick={() => settings.setPosition(position)}>
                {label}
              </Button>
            ))}
          </fieldset>
          {settings.shortcuts.length > 0 && (
            <fieldset className="grid gap-3">
              <legend className="mb-4 text-sm font-medium text-muted">Atalhos deste jogo</legend>
              {settings.shortcuts.map(shortcut => (
                <ShortcutInput key={shortcut.id} label={shortcut.label} shortcut={shortcut.key}
                  onChange={key => settings.setShortcut(shortcut.id, key)} />
              ))}
              <Button variant="secondary" size="sm" className="justify-self-start w-full" onClick={settings.resetShortcuts}>Restaurar atalhos</Button>
            </fieldset>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutInput({ label, shortcut, onChange }: {
  label: string;
  shortcut?: string;
  onChange: (key: string) => boolean;
}) {
  const id = useId();
  const pending = useRef<{ code: string; shortcut: string } | null>(null);
  const [recording, setRecording] = useState(false);
  const [conflict, setConflict] = useState(false);

  function startRecording() {
    pending.current = null;
    setConflict(false);
    setRecording(true);
  }

  return <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] items-center gap-2 text-sm">
    <label htmlFor={id}>{label}</label>
    <Input id={id} readOnly inputMode="none" className="text-sm" value={shortcut ? shortcutLabel(shortcut) : ""}
      placeholder={recording ? "Pressione e solte" : "Sem atalho"} data-recording={recording}
      aria-invalid={conflict || undefined} aria-describedby={conflict ? `${id}-conflict` : undefined}
      onClick={startRecording} onFocus={startRecording} onBlur={() => {
        pending.current = null;
        setRecording(false);
        setConflict(false);
      }}
      onKeyDown={event => {
        if (!recording || event.key === "Tab" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (event.repeat) return;
        const shortcut = readShortcut(event.nativeEvent);
        if (shortcut) pending.current = { code: event.code, shortcut };
      }}
      onKeyUp={event => {
        if (!recording || !pending.current || pending.current.code !== event.code) return;
        event.preventDefault();
        const saved = onChange(pending.current.shortcut);
        pending.current = null;
        setConflict(!saved);
        setRecording(!saved);
      }}
    />
    <Button size="icon-sm" variant="flat" aria-label={`Remover atalho de ${label}`} disabled={!shortcut}
      onClick={() => onChange("")}><X className="size-4" aria-hidden="true" /></Button>
    {conflict && <p id={`${id}-conflict`} role="alert" className="col-span-full text-xs text-destructive">Esse atalho já está em uso.</p>}
  </div>;
}

export function GameShortcutButton({ shortcut, label, children, ...props }: Omit<ComponentProps<typeof Button>, "asChild"> & {
  shortcut?: string;
  label: string;
}) {
  return <Button size="sm" aria-keyshortcuts={shortcut} title={shortcut ? `${label} (${shortcutLabel(shortcut)})` : label} {...props}>
    {label}
    {children}
    {shortcut && <kbd aria-hidden="true" className="hidden whitespace-nowrap font-sans text-xs opacity-70 sm:inline">{shortcutLabel(shortcut)}</kbd>}
  </Button>;
}
