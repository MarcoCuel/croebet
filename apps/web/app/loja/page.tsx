import type { Metadata } from "next";
import { PageShell } from "@/components/layout/page-shell";
import { ShopCatalog } from "@/features/shop/shop-catalog";

export const metadata: Metadata = { title: "Loja · Croebet" };

export default function ShopPage() {
  return <PageShell>
      <ShopCatalog />
    </PageShell>;
}
