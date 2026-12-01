"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Ellipsis, Maximize, Minimize, PanelRightClose, PanelRightOpen, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMatchNavbar } from "@/components/layout/match-navbar";
import { GameAudioDevPanel } from "./game-audio-dev-panel";
import { GameOptionButton } from "./game-option-button";
import { useGameSidebar } from "./game-table-layout";
import type { useGameAudio } from "./use-game-audio";

const volumeClass = "h-1 min-h-1 shrink-0 cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 focus-visible:outline focus-visible:outline-offset-4 focus-visible:outline-foreground [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-foreground";

export function GameControls({ audio, exit, children, developmentControls, sidebarDisabled = false }: { audio?: ReturnType<typeof useGameAudio>; exit?: ReactNode; children?: ReactNode; developmentControls?: ReactNode; sidebarDisabled?: boolean }) {
  const sidebar = useGameSidebar();
  const inNavbar = !!useMatchNavbar()?.active;
  const [fullscreen, setFullscreen] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    function sync() { setFullscreen(!!document.fullscreenElement); setSupported(!!document.fullscreenEnabled); }
    document.addEventListener("fullscreenchange", sync);
    const timer = window.setTimeout(sync, 0);
    return () => { window.clearTimeout(timer); document.removeEventListener("fullscreenchange", sync); };
  }, []);
  async function toggleFullscreen() {
    try {
      // Keep Radix portals and fixed game controls inside the fullscreen root.
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { toast.error("Não foi possível alterar a tela cheia neste navegador."); }
  }
  const fullscreenButton = supported && <Button size="icon" variant="ghost" aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"} title={fullscreen ? "Sair da tela cheia" : "Tela cheia"} aria-pressed={fullscreen} onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize className="size-4" aria-hidden="true" /> : <Maximize className="size-4" aria-hidden="true" />}</Button>;
  const muteButton = audio && <Button size={inNavbar ? "icon-sm" : "icon"} variant="flat" className={inNavbar ? "size-8" : "rounded-full"} aria-label={audio.muted ? "Ativar som" : "Silenciar som"} title={audio.muted ? "Ativar som" : "Silenciar som"} aria-pressed={!audio.muted} onClick={audio.toggle}>{audio.muted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}</Button>;
  const volumeSlider = (className: string) => audio && <Input type="range" aria-label="Volume dos efeitos" aria-valuetext={`${audio.volume}%`} min={0} max={100} step={5} value={audio.volume} onChange={event => audio.setVolume(Number(event.target.value))} style={{ backgroundImage: `linear-gradient(to right, currentColor ${audio.volume}%, color-mix(in srgb, currentColor 20%, transparent) ${audio.volume}%)` }} className={`${volumeClass} ${className}`} />;
  const sidebarLabel = sidebar.visible ? "Ocultar barra lateral" : "Mostrar barra lateral";
  const sidebarIcon = sidebar.visible ? <PanelRightClose className="size-4" aria-hidden="true" /> : <PanelRightOpen className="size-4" aria-hidden="true" />;
  const sidebarButtonProps = {
    "aria-label": sidebarLabel,
    "aria-expanded": sidebar.visible,
    "aria-controls": sidebar.id,
    disabled: sidebarDisabled,
    onClick: sidebar.toggle,
  };
  const devAudio = audio && process.env.NODE_ENV === "development" && <GameAudioDevPanel audio={audio} />;
  const developmentTools = (developmentControls || devAudio) && (
    <div className={inNavbar ? "grid gap-1" : "flex items-center gap-1"} role="group" aria-label="Ferramentas de desenvolvimento">
      {devAudio}
      {developmentControls}
    </div>
  );

  if (!inNavbar) return <div className="ml-auto flex flex-wrap items-center justify-end gap-1" aria-label="Controles da partida">
    {fullscreenButton}
    <Button size="icon" variant="ghost" className="disabled:opacity-100" title={sidebarLabel} {...sidebarButtonProps}>{sidebarIcon}</Button>
    {audio && <div className="group/volume flex items-center rounded-full text-foreground transition-colors hover:bg-contrast/6 focus-within:bg-contrast/6 motion-reduce:transition-none" role="group" aria-label="Volume">
      {muteButton}
      <div className="invisible flex h-11 w-0 items-center overflow-hidden opacity-0 transition-[width,opacity,visibility] duration-150 group-hover/volume:visible group-hover/volume:w-24 group-hover/volume:opacity-100 group-focus-within/volume:visible group-focus-within/volume:w-24 group-focus-within/volume:opacity-100 motion-reduce:transition-none">
        {volumeSlider("mr-4 w-20")}
      </div>
    </div>}
    {developmentTools && <div className="ml-1 flex items-center gap-1 border-l border-contrast/6 pl-2">{developmentTools}</div>}
    {children}
    {exit}
  </div>;

  const keepOpenForDialog = (event: Event) => {
    if (event.target instanceof Element && event.target.closest('[role="dialog"]')) event.preventDefault();
  };
  return <div className="flex shrink-0 items-center gap-1" aria-label="Controles da partida">
    {fullscreenButton}
    {exit}
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Opções da partida"><Ellipsis className="size-4" aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-1rem)] p-2" onInteractOutside={keepOpenForDialog} onFocusOutside={keepOpenForDialog}>
        <div className="space-y-1">
          {audio && <div className="flex items-center gap-1" role="group" aria-label="Volume">
            {muteButton}
            <div className="flex min-w-0 flex-1 items-center" onKeyDown={event => event.stopPropagation()}>{volumeSlider("w-full")}</div>
            <span className="w-10 pr-2 text-right text-xs tabular-nums text-muted" aria-hidden="true">{audio.volume}%</span>
          </div>}
          <GameOptionButton className="w-full disabled:opacity-100" {...sidebarButtonProps}>
            {sidebarIcon}
            Barra lateral
            <span className="ml-auto text-muted">{sidebar.visible ? "Ocultar" : "Mostrar"}</span>
          </GameOptionButton>
          {children && <div className="grid gap-1">{children}</div>}
          {developmentTools && <div className="border-t border-contrast/6 pt-2">{developmentTools}</div>}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
