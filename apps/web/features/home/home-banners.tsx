"use client";

import Link from "next/link";
import { useEffect, useState, type ComponentProps } from "react";
import { useSession } from "@/features/auth/session-context";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/shared/heading";
import { CroinBanner } from "@/three/scenes/croin-banner";
import { cn } from "@/lib/utils";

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
      <Banner className="bg-radial-[circle_at_center_right] from-secondary to-surface">
        <CroinBanner className="absolute -top-10 -right-24 -z-10 flex w-[80%] items-center justify-center xl:w-[60%]" />
        <Heading variant="banner" className="text-white">
          Pegue seu <br />bônus diário
        </Heading>
        {countdown}
        <Button className="mt-5 bg-white/30" onClick={username && (!daily || !economy) ? refreshWallet : claimDaily} disabled={coolingDown} loading={claimingDaily}>
          {coolingDown ? "Só amanhã" : username && (!daily || !economy) ? "Tentar novamente" : "Resgatar"}
        </Button>
      </Banner>
    </section>
  );
}
