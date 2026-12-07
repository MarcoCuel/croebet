"use client";

import Link from "next/link";
import { useEffect, useState, type ComponentProps } from "react";
import { useSession } from "@/features/auth/session-context";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/shared/heading";
import { cn } from "@/lib/utils";
import Image from "next/image";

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
      className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]"
      aria-label="Destaques da Croebet"
    >
      <Banner className="bg-brand">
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
      <Banner className="bg-radial-[circle_at_center_left] from-surface from-45% to-quaternary">
        <Image src="/croinszinha.png" alt="" width={1754} height={897} unoptimized sizes="800px" className="absolute bottom-0 -right-4 -z-10 flex w-[80%] items-center justify-center xl:w-[70%]" />
        <Heading variant="banner" className="text-foreground">
          Pegue seu <br />bônus diário
        </Heading>

        {daily && (
          coolingDown ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted">
                Próximo bônus em
              </span>

              <div className="flex items-center gap-2" role="timer">
                {countdown.split(":").map((value, index) => (
                  <div key={index} className="flex items-center gap-2">
                    {index > 0 && (
                      <span className="text-xl text-muted">:</span>
                    )}

                    <div className="flex min-w-16 flex-col items-center rounded-xl bg-contrast/6 p-2">
                      <span className="text-3xl font-semibold leading-none tracking-tight text-foreground tabular-nums">
                        {value}
                      </span>

                      <span className="mt-2 text-xs font-medium uppercase tracking-wider text-muted">
                        {["Horas", "Min", "Seg"][index]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center mb-auto text-sm font-medium text-secondary">
              Seu bônus diário está disponível!
            </div>
          )
        )}

        {!coolingDown && (
          <Button
            className="mt-4 bg-secondary"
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
