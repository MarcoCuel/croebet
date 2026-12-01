import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function GameOptionButton({ className, ...props }: ComponentProps<"button">) {
  return <Button size="sm" variant="flat" className={cn("justify-start rounded-lg px-2 font-normal", className)} {...props} />;
}
