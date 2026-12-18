import { Badge } from "@/components/ui/badge";

export default function ShopTopbar() {
  return (
    <div className="flex min-w-0 items-center gap-2 max-[380px]:flex-col max-[380px]:items-start max-[380px]:gap-0">
      <span className="truncate text-sm font-medium md:text-base">Loja</span>
      <Badge variant="secondary" size="sm" className="shrink-0 whitespace-nowrap">Em breve</Badge>
    </div>
  );
}
