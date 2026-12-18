import type { Metadata } from "next";
import { PageShell } from "@/components/layout/page-shell";
import { Heading } from "@/components/shared/heading";

export const metadata: Metadata = { title: "Loja · Croebet" };

export default function ShopPage() {
  return (
    <PageShell className="flex items-center justify-center py-16 text-center">
      <div className="max-w-sm">
        <Heading asChild variant="display">
          <h1>Loja</h1>
        </Heading>
        <p className="mt-3 text-muted">Em breve</p>
      </div>
    </PageShell>
  );
}
