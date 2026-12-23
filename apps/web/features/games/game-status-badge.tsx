import { getGameDefinition } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function GameStatusBadge({ moduleId, className }: { moduleId: string; className?: string }) {
  const definition = getGameDefinition(moduleId);
  if (definition?.beta) return <Badge className={cn("bg-tertiary", className)}>Beta</Badge>;
  if (definition?.developmentOnly) return <Badge variant="secondary" className={className}>Dev</Badge>;
  if (!definition) return <Badge variant="secondary" className={className}>Em breve</Badge>;
  return null;
}
