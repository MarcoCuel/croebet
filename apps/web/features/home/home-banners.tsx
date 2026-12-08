"use client";

import Link from "next/link";
import { useEffect, useState, type ComponentProps } from "react";
import { useSession } from "@/features/auth/session-context";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/shared/heading";
import { cn } from "@/lib/utils";
import { CroinBanner } from "@/three/scenes/croin-banner";
import CrystalBallBannerScene from "@/three/scenes/crystal-ball-banner-scene";

function Banner({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative isolate flex min-h-52 flex-col items-start justify-between gap-4 overflow-hidden rounded-panel p-banner @container sm:min-h-56 lg:min-h-banner-height",
        className,
      )}
      {...props}
    />
  );
}

export function HomeBanners() {
  const { username, openRegister, economy, daily, claimDaily, claimingDaily, refreshWallet } = useSession();
  const [clock, setClock] = useState({ snapshot: daily?.serverNow, elapsed: 0 });
  const elapsed = clock.snapshot === daily?.serverNow ? clock.elapsed : 0;
  useEffect(() => {
    if (!daily?.nextClaimAt) return;
    const started = Date.now();
    const timer = window.setInterval(() => setClock({ snapshot: daily.serverNow, elapsed: Date.now() - started }), 1000);
    return () => window.clearInterval(timer);
  }, [daily]);
  const seconds = daily?.nextClaimAt ? Math.max(0, Math.ceil((Date.parse(daily.nextClaimAt) - Date.parse(daily.serverNow) - elapsed) / 1000)) : 0;
  const coolingDown = seconds > 0;
  const countdown = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
  return (
    <section
      className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]"
      aria-label="Destaques da Croebet"
    >
      <Banner className="bg-brand inset-shadow-[0_0_4rem_0] inset-shadow-white/30">
        <CroinBanner className="w-[80%] h-full absolute -right-20 top-0 -z-1" />
        <Heading asChild variant="banner">
          <h1 className="text-white">
            Jogue na
            <br />
            Croebet
          </h1>
        </Heading>
        {username ? (
          <div className="flex flex-wrap gap-3">
            <Button asChild className="bg-white/20 text-white">
              <Link href="/jogos">Ver jogos</Link>
            </Button>
          </div>
        ) : (
          <Button aria-haspopup="dialog" onClick={openRegister} className="bg-white/20 text-white">
            Criar conta
          </Button>
        )}
      </Banner>
      <Banner className="bg-radial-[circle_at_center_right] from-quaternary to-surface justify-between inset-shadow-[0_0_4rem_0] inset-shadow-quaternary/50">
        <div className="pointer-events-none absolute -bottom-16 left-[50%] w-[22rem] h-[25rem] -z-1">
          <CrystalBallBannerScene />
        </div>
        <Heading variant="banner" className="text-foreground">
          Resgate seu <br />bônus diário
        </Heading>

        {daily && (
          coolingDown ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium opacity-80">
                Próximo bônus em
              </span>

              <div className="flex items-center gap-2" role="timer">
                {countdown.split(":").map((value, index) => (
                  <div key={index} className="flex items-center gap-2">
                    {index > 0 && (
                      <span className="text-xl opacity-50">:</span>
                    )}

                    <div className="flex min-w-16 flex-col items-center rounded-xl bg-contrast/6 py-4 px-6 backdrop-blur-3xl">
                      <span className="text-3xl font-semibold leading-none tracking-tight tabular-nums">
                        {value}
                      </span>

                      <span className="mt-2 text-xs font-medium uppercase tracking-wider opacity-60">
                        {["Horas", "Min", "Seg"][index]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center -order-1 text-sm font-medium text-foreground/50">
              Seu bônus diário está disponível!
            </div>
          )
        )}

        {!coolingDown && (
          <Button
            className="bg-quaternary"
            onClick={username && (!daily || !economy) ? refreshWallet : claimDaily}
            loading={claimingDaily}
          >
            {username && (!daily || !economy) ? "Tentar novamente" : "Resgatar"}
          </Button>
        )}
      </Banner>
    </section>
  );
}
