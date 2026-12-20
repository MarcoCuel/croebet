
"use client";

import { Settings2, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { readShortcut, shortcutLabel, type useGameActionBar } from "./use-game-action-bar";

type ActionBarPreferences = ReturnType<typeof useGameActionBar>;

const barMargin = 16;

export function GameActionPlayer({ profile }: { profile: ComponentProps<typeof ProfileAvatar>["profile"] }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2 align-baseline leading-6">
      <ProfileAvatar profile={profile} className="size-6 shrink-0" />
      <span className="self-baseline wrap-anywhere">{profile.name}</span>
    </span>
  );
}

export function GameActionBar({ children, status, inlineStatus = false, inlineActions = false, wide = false, contained = false, above, aboveClassName, panelClassName, settings, anchor, reserveSpace = false }: {
  children?: ReactNode;
  status?: ReactNode;
  inlineStatus?: boolean;
  inlineActions?: boolean;
  wide?: boolean;
  contained?: boolean;
  above?: ReactNode;
  aboveClassName?: string;
  panelClassName?: string;
  settings?: ActionBarPreferences;
  anchor?: RefObject<HTMLElement | null>;
  reserveSpace?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const anchored = !contained && !!anchor;

  useAnchoredOffset(anchored ? anchor : undefined, hostRef, panelRef, reserveSpace);

  const compactWidth = "w-[min(20rem,calc(100%-1.5rem))] @[25rem]/game-actions:w-[25rem]";

  return (
    <div
      ref={hostRef}
      className={cn(
        "pointer-events-none z-30 @container/game-actions group/game-actions flex flex-col items-center gap-2",
        contained
          ? "relative w-full shrink-0"
          : "fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] px-4",
        anchored && "[&>*]:[transform:translateX(var(--game-action-offset,0px))]",
      )}
      data-game-actions
    >
      {above && (
        settings || aboveClassName ? (
          <div className={cn("flex justify-center", aboveClassName ?? compactWidth)}>
            {above}
          </div>
        ) : above
      )}

      <div
        ref={panelRef}
        data-game-action-panel
        className={cn(
          "pointer-events-auto w-fit max-w-full",
          settings
            ? cn(
                "grid min-h-14 grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] items-center gap-x-2 gap-y-2",
                "@[40rem]/game-actions:min-h-14",
                "@[40rem]/game-actions:grid-cols-[minmax(0,max-content)_minmax(0,max-content)_auto]",
                "@[40rem]/game-actions:grid-rows-1",
                inlineActions && "grid-cols-[minmax(0,1fr)_auto_auto] grid-rows-1"
              )
            : cn(
                "flex flex-wrap items-center justify-center p-2 [&:not(:has(button,summary))_h2]:p-2",
                inlineStatus ? "gap-2" : "gap-4",
                wide && "min-w-[min(36rem,100%)]"
              ),
          panelClassName
        )}
      >
        {settings ? (
          <>
            <div className="col-start-1 row-start-1 min-w-0 text-center text-sm leading-6 font-medium">
              <div role="status" aria-live="polite" className="wrap-anywhere">
                {status}
              </div>
            </div>

            <div
              className={cn(
                "col-span-full col-start-1 row-start-2 min-w-0 empty:hidden",
                "@[40rem]/game-actions:col-span-1",
                "@[40rem]/game-actions:col-start-2",
                "@[40rem]/game-actions:row-start-1",
                inlineActions && "col-span-1 col-start-2 row-start-1"
              )}
            >
              {children && (
                <div className="flex min-h-8 min-w-0 flex-wrap items-center justify-center gap-2 text-center [&>*]:max-w-full [&>*]:shrink-0 [&>form]:flex-wrap">
                  {children}
                </div>
              )}
            </div>

            <ActionBarSettings settings={settings} inlineActions={inlineActions} />
          </>
        ) : (
          <>
            {status && (
              <div
                role="status"
                className={cn(
                  "px-2 py-1 text-center text-sm font-medium wrap-anywhere",
                  inlineStatus ? "min-w-0 max-w-full" : "basis-full"
                )}
              >
                {status}
              </div>
            )}

            {children}
          </>
        )}
      </div>
    </div>
  );
}

function useAnchoredOffset(
  anchor: RefObject<HTMLElement | null> | undefined,
  host: RefObject<HTMLDivElement | null>,
  panel: RefObject<HTMLDivElement | null>,
  reserveSpace: boolean
) {
  useLayoutEffect(() => {
    const element = host.current;

    const table = anchor?.current;
    const bar = panel.current;
    if (!table || !element || !bar) return;

    let frame = 0;

    const measure = () => {
      frame = 0;

      const viewport = document.documentElement.clientWidth;
      const tableBox = table.getBoundingClientRect();
      if (reserveSpace) table.style.setProperty("--game-action-height", `${element.getBoundingClientRect().height}px`);

      const limit = Math.max(
        0,
        (viewport - 2 * barMargin - bar.getBoundingClientRect().width) / 2
      );

      const delta = tableBox.left + tableBox.width / 2 - viewport / 2;

      element.style.setProperty("--game-action-anchor-width", `${tableBox.width}px`);
      element.style.setProperty(
        "--game-action-offset",
        `${Math.min(limit, Math.max(-limit, delta))}px`
      );
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();

    const observer = new ResizeObserver(schedule);

    observer.observe(table);
    observer.observe(bar);
    if (reserveSpace) observer.observe(element);

    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });

    return () => {
      if (frame) cancelAnimationFrame(frame);

      observer.disconnect();

      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);

      element.style.removeProperty("--game-action-offset");
      element.style.removeProperty("--game-action-anchor-width");
      if (reserveSpace) table.style.removeProperty("--game-action-height");
    };
  }, [anchor, host, panel, reserveSpace]);
}

function ActionBarSettings({ settings, inlineActions }: { settings: ActionBarPreferences; inlineActions: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="flat"
          size="icon-sm"
          className={cn("col-start-2 row-start-1 size-6 shrink-0 @[40rem]/game-actions:col-start-3 @[40rem]/game-actions:size-9", inlineActions && "col-start-3")}
          aria-label="Configurar barra de ações"
          title="Configurar barra de ações"
        >
          <Settings2 className="size-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>

      <DialogContent
        aria-describedby={undefined}
        onEscapeKeyDown={event => {
          if (document.activeElement?.matches('[data-recording="true"]')) {
            event.preventDefault();
          }
        }}
      >
        <DialogTitle className="sr-only">
          Barra de ações
        </DialogTitle>

        <div className="mt-5 grid gap-5">
          {settings.shortcuts.length > 0 && (
            <fieldset className="grid gap-3">
              <legend className="mb-4 text-sm font-medium text-muted">
                Atalhos deste jogo
              </legend>

              {settings.shortcuts.map(shortcut => (
                <ShortcutInput
                  key={shortcut.id}
                  label={shortcut.label}
                  shortcut={shortcut.key}
                  onChange={key => settings.setShortcut(shortcut.id, key)}
                />
              ))}

              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-self-start"
                onClick={settings.resetShortcuts}
              >
                Restaurar atalhos
              </Button>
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

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] items-center gap-2 text-sm">
      <label htmlFor={id}>{label}</label>

      <Input
        id={id}
        readOnly
        inputMode="none"
        className="text-sm"
        value={shortcut ? shortcutLabel(shortcut) : ""}
        placeholder={recording ? "Pressione e solte" : "Sem atalho"}
        data-recording={recording}
        aria-invalid={conflict || undefined}
        aria-describedby={conflict ? `${id}-conflict` : undefined}
        onClick={startRecording}
        onFocus={startRecording}
        onBlur={() => {
          pending.current = null;
          setRecording(false);
          setConflict(false);
        }}
        onKeyDown={event => {
          if (!recording || event.key === "Tab" || event.nativeEvent.isComposing) return;

          event.preventDefault();

          if (event.repeat) return;

          const shortcut = readShortcut(event.nativeEvent);

          if (shortcut) {
            pending.current = { code: event.code, shortcut };
          }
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

      <Button
        size="icon-sm"
        variant="flat"
        aria-label={`Remover atalho de ${label}`}
        disabled={!shortcut}
        onClick={() => onChange("")}
      >
        <X className="size-4" aria-hidden="true" />
      </Button>

      {conflict && (
        <p
          id={`${id}-conflict`}
          role="alert"
          className="col-span-full text-xs text-destructive"
        >
          Esse atalho já está em uso.
        </p>
      )}
    </div>
  );
}

export function GameShortcutButton({ shortcut, label, children, ...props }: Omit<ComponentProps<typeof Button>, "asChild"> & {
  shortcut?: string;
  label: string;
}) {
  return (
    <div className="relative">
      <Button
        size="lg"
        aria-keyshortcuts={shortcut}
        title={shortcut ? `${label} (${shortcutLabel(shortcut)})` : label}
        {...props}
      >
        {label}
        {children}

        {shortcut && (
          <kbd aria-hidden="true" className="hidden sm:inline whitespace-nowrap bg-contrast/12 py-1 px-2 rounded-xl font-sans text-xs z-1 backdrop-blur-xl">
            {shortcutLabel(shortcut)}
          </kbd>
        )}
      </Button>
    </div>
  );
}
