"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import Image from "next/image";
import { Download, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

type InstallPrompt = Event & {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
  }>;
};

type AppInstallState = {
  visible: boolean;
  installing: boolean;
  install: () => Promise<void>;
};

type Environment =
  | "pending"
  | "app"
  | "insecure"
  | "ios"
  | "mac-safari"
  | "chromium-android"
  | "chromium-desktop"
  | "firefox-windows"
  | "unsupported";

const AppInstallContext = createContext<AppInstallState | null>(null);

const APP_INSTALL_DISMISSED_KEY = "croebet:app-install-dismissed";
const APP_INSTALL_DISMISSED_EVENT = "app-install-dismissed";

const DISPLAY_MODE_QUERY = [
  "(display-mode: standalone)",
  "(display-mode: minimal-ui)",
  "(display-mode: window-controls-overlay)",
].join(", ");

const defaultInstructions =
  "Abra o menu do navegador e procure pela opção de instalar o aplicativo.";

const instructions: Partial<Record<Environment, string>> = {
  ios: 'Toque em Compartilhar e escolha “Adicionar à Tela de Início”. Ative “Abrir como App da Web”, se aparecer. Caso não encontre essa opção, abra a Croebet no Safari.',

  "mac-safari":
    'No Safari, abra o menu Arquivo ou Compartilhar e escolha “Adicionar ao Dock”. Disponível no macOS Sonoma ou posterior.',

  "chromium-android":
    'Abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”, se disponível.',

  "chromium-desktop":
    'Clique no ícone de instalação na barra de endereço ou procure pela opção de instalar a Croebet no menu do navegador.',

  "firefox-windows":
    'Procure pelo ícone de aplicativos web na barra de endereço. Caso não apareça, atualize o Firefox ou utilize o Chrome ou Edge.',
};

function isStandalone() {
  return Boolean(
    window.matchMedia(DISPLAY_MODE_QUERY).matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone,
  );
}

function getEnvironment(): Environment {
  if (isStandalone()) return "app";
  if (!window.isSecureContext) return "insecure";

  const ua = navigator.userAgent;

  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1);

  const isAndroid = /Android/.test(ua);
  const isMac = /Macintosh/.test(ua);
  const isWindows = /Windows/.test(ua);

  const isChromium = /Chrome\/|Chromium\/|Edg\/|EdgA\//.test(ua);

  const isSafari =
    /Version\/[\d.]+.*Safari/.test(ua) &&
    !isChromium &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);

  const safariVersion = Number(
    ua.match(/Version\/(\d+)/)?.[1] ?? 0,
  );

  const firefoxVersion = Number(
    ua.match(/Firefox\/(\d+)/)?.[1] ?? 0,
  );

  const isEmbedded = /; wv\)|FBAN|FBAV|Instagram/.test(ua);

  if (isIos) return "ios";

  if (isEmbedded) return "unsupported";

  if (isMac && isSafari && safariVersion >= 17) {
    return "mac-safari";
  }

  if (isChromium) {
    return isAndroid
      ? "chromium-android"
      : "chromium-desktop";
  }

  if (isWindows && firefoxVersion >= 143) {
    return "firefox-windows";
  }

  return "unsupported";
}

function getServerEnvironment(): Environment {
  return "pending";
}

function subscribeEnvironment(callback: () => void) {
  const media = window.matchMedia(DISPLAY_MODE_QUERY);

  media.addEventListener("change", callback);

  return () => {
    media.removeEventListener("change", callback);
  };
}

function subscribeDismissed(callback: () => void) {
  function onStorage(event: StorageEvent) {
    if (
      event.key === APP_INSTALL_DISMISSED_KEY ||
      event.key === null
    ) {
      callback();
    }
  }

  window.addEventListener("storage", onStorage);
  window.addEventListener(APP_INSTALL_DISMISSED_EVENT, callback);

  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(APP_INSTALL_DISMISSED_EVENT, callback);
  };
}

function getDismissed() {
  try {
    return localStorage.getItem(APP_INSTALL_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

function getServerDismissed() {
  return true;
}

export function AppInstallProvider({
  children,
}: {
  children: ReactNode;
}) {
  const environment = useSyncExternalStore(
    subscribeEnvironment,
    getEnvironment,
    getServerEnvironment,
  );

  const promptRef = useRef<InstallPrompt | null>(null);
  const installingRef = useRef(false);

  const [nativeSupported, setNativeSupported] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const manualInstructions = instructions[environment];

  const visible =
    environment !== "pending" &&
    environment !== "app" &&
    environment !== "insecure" &&
    !installed &&
    (nativeSupported || Boolean(manualInstructions));

  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();

      if (isStandalone()) return;

      promptRef.current = event as InstallPrompt;
      setNativeSupported(true);
    }

    function onInstalled() {
      promptRef.current = null;

      setNativeSupported(false);
      setInstalled(true);
      setHelpOpen(false);
    }

    function onDisplayChange() {
      if (!isStandalone()) return;

      promptRef.current = null;

      setNativeSupported(false);
      setHelpOpen(false);
    }

    const media = window.matchMedia(DISPLAY_MODE_QUERY);

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    media.addEventListener("change", onDisplayChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener("change", onDisplayChange);
    };
  }, []);

  async function install() {
    if (!visible || installingRef.current) return;

    const prompt = promptRef.current;

    if (!prompt) {
      setHelpOpen(true);
      return;
    }

    promptRef.current = null;
    installingRef.current = true;

    setInstalling(true);
    setHelpOpen(false);

    try {
      await prompt.prompt();

      const { outcome } = await prompt.userChoice;

      if (outcome === "accepted") {
        setInstalled(true);
        setNativeSupported(false);
        setHelpOpen(false);
      }
    } catch {
      setHelpOpen(true);
    } finally {
      installingRef.current = false;
      setInstalling(false);
    }
  }

  return (
    <AppInstallContext.Provider
      value={{ visible, installing, install }}
    >
      {children}

      <Dialog
        open={helpOpen && visible}
        onOpenChange={setHelpOpen}
      >
        <DialogContent>
          <DialogTitle>Baixar app</DialogTitle>

          <DialogDescription>
            {manualInstructions ?? defaultInstructions}
          </DialogDescription>
        </DialogContent>
      </Dialog>
    </AppInstallContext.Provider>
  );
}

export function AppInstall() {
  const state = useContext(AppInstallContext);

  const dismissed = useSyncExternalStore(
    subscribeDismissed,
    getDismissed,
    getServerDismissed,
  );

  const [locallyDismissed, setLocallyDismissed] = useState(false);
  const [closing, setClosing] = useState(false);

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  function dismiss() {
    if (closing) return;

    setClosing(true);

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    timeoutRef.current = setTimeout(() => {
      setLocallyDismissed(true);

      try {
        localStorage.setItem(APP_INSTALL_DISMISSED_KEY, "true");
        window.dispatchEvent(new Event(APP_INSTALL_DISMISSED_EVENT));
      } catch {
        // Mantém o card fechado mesmo sem localStorage.
      }
    }, reducedMotion ? 0 : 200);
  }

  if (!state?.visible || dismissed || locallyDismissed) {
    return null;
  }

  return (
    <aside
      aria-label="App do Croebet"
      className={[
        "shrink-0 @max-[8rem]/sidebar:hidden",
        "transition-[opacity,translate] duration-200 ease-out",
        "motion-reduce:transition-none",
        closing
          ? "opacity-0 -translate-y-2 pointer-events-none"
          : "opacity-100 translate-y-0",
      ].join(" ")}
    >
      <Card className="bg-linear-[-160deg] from-surface from-30% to-quaternary to-150% p-4 text-foreground relative z-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 size-7 rounded-lg z-10"
          aria-label="Fechar sugestão de instalação"
          disabled={closing}
          onClick={dismiss}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>

        <p className="text-lg leading-tight font-extrabold tracking-tight max-w-26">
          Baixe o app se quiser
        </p>

        <Image
          src="/orb.png"
          alt=""
          width={100}
          height={100}
          unoptimized
          sizes="100px"
          className="pointer-events-none w-32 h-32 shrink-0 object-cover absolute right-0 -top-8 -z-1"
        />

        <Button
          className="mt-4 w-full bg-quaternary"
          size="sm"
          loading={state.installing}
          disabled={closing}
          onClick={state.install}
        >
          <Download
            className="size-4"
            aria-hidden="true"
          />
          Download
        </Button>
      </Card>
    </aside>
  );
}