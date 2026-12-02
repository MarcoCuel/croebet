import { useId, useState } from "react";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const axes = [
  { key: "x", label: "Mover na horizontal", min: -20, max: 20 },
  { key: "y", label: "Mover na vertical", min: -12, max: 12 },
  { key: "rotation", label: "Rotacionar", min: -25, max: 25 },
  { key: "scale", label: "Redimensionar", min: 85, max: 115 },
] as const;
const initial = { x: 0, y: 0, rotation: 0, scale: 100 };
const piles = [{ key: "deck", label: "Baralho" }, { key: "discard", label: "Descarte" }] as const;
type Layout = Record<typeof piles[number]["key"], typeof initial>;

export function usePileAdjustments() {
  const [layout, setLayout] = useState<Layout>({ deck: initial, discard: initial });
  const style = (pile: keyof Layout) => {
    const { x, y, rotation, scale } = layout[pile];
    return { transform: `translate(${x}px,${y}px) rotate(${rotation}deg) scale(${scale / 100})` };
  };
  return { layout, setLayout, style };
}

export function PileAdjustments({ settings, disabled }: { settings: ReturnType<typeof usePileAdjustments>; disabled?: boolean }) {
  const id = useId();
  return <Dialog>
    <DialogTrigger asChild><Button variant="flat" size="icon-sm" aria-label="Ajustar pilhas" title="Ajustar pilhas" disabled={disabled}>
      <Settings2 className="size-4" aria-hidden />
    </Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="gap-4">
      <DialogTitle>Ajustar pilhas</DialogTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        {piles.map(({ key, label }) => <fieldset key={key} className="grid gap-2" disabled={disabled}>
          <legend className="mb-1 text-sm font-semibold">{label}</legend>
          {axes.map(axis => {
            const input = `${id}-${key}-${axis.key}`;
            return <div key={axis.key} className="grid gap-0.5 text-xs">
              <label htmlFor={input}>{axis.label} · {label.toLowerCase()}</label>
              <Input id={input} type="range" min={axis.min} max={axis.max} value={settings.layout[key][axis.key]}
                className="h-6 min-h-0 accent-brand"
                onChange={event => {
                  const value = Number(event.target.value);
                  settings.setLayout(layout => ({ ...layout, [key]: { ...layout[key], [axis.key]: value } }));
                }} />
            </div>;
          })}
        </fieldset>)}
      </div>
      <Button variant="secondary" disabled={disabled} onClick={() => settings.setLayout({ deck: initial, discard: initial })}>Restaurar posições</Button>
    </DialogContent>
  </Dialog>;
}
