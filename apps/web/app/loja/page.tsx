import type { Metadata } from "next";
import { Banner } from "@/components/shared/banner";
import { PageShell } from "@/components/layout/page-shell";
import { ShopCatalog } from "@/features/shop/shop-catalog";
import { CroinBanner } from "@/three/scenes/croin-banner";

export const metadata: Metadata = { title: "Loja · Croebet" };

export default function ShopPage() {
  return <PageShell className="grid content-start gap-4">
    <Banner
      className="bg-brand"
      title="Loja da Croebet"
      titleAs="h1"
      titleClassName="max-w-[18rem]"
      description="O lugar perfeito para torrar o que você demorou tanto pra ganhar."
      descriptionClassName="max-w-[18rem]"
      decoration={<CroinBanner className="w-[50%] h-full absolute -right-20 top-0 -z-1" />}
    />
    <ShopCatalog />
  </PageShell>;
}
