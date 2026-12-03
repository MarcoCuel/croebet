import Image from "next/image";
import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { soloCardLabel, soloNames, type SoloCard as Card } from "@croebet/shared";
import { CardFaces } from "../table-2d/components";
import { soloPalette, soloSymbols } from "./artwork";
import { prepareSoloSvg, soloSvgFile } from "./solo-svg";

const assets = new Map<string, Promise<string>>();

function loadSvg(file: string) {
  const cached = assets.get(file);
  if (cached) return cached;
  const request = fetch(`/games/solo/${file}`).then(async response => {
    if (!response.ok || !response.headers.get("content-type")?.includes("image/svg+xml")) throw new Error("Arte indisponível");
    const svg = (await response.text()).trim();
    if (!svg.startsWith("<svg ") || !svg.endsWith("</svg>")) throw new Error("Arte inválida");
    return svg;
  }).catch(error => {
    assets.delete(file);
    throw error;
  });
  assets.set(file, request);
  return request;
}

function SoloFront({ card }: { card: Card }) {
  const id = useId().replace(/[^\w-]/g, "-");
  const file = soloSvgFile(card);
  const [loaded, setLoaded] = useState<{ file: string; svg: string }>();
  useEffect(() => {
    if (!file) return;
    let active = true;
    void loadSvg(file).then(svg => { if (active) setLoaded({ file, svg }); }).catch(() => {});
    return () => { active = false; };
  }, [file]);
  const source = loaded?.file === file ? loaded?.svg : undefined;
  const markup = useMemo(() => source ? { __html: prepareSoloSvg(source, `solo-${id}`) } : undefined, [id, source]);
  const palette = card.color ? soloPalette[card.color] : { background: "#303238", number: "#fff" };
  if (markup) return <span aria-hidden="true" data-solo-art={file} className="absolute inset-0"
    style={{ "--solo-card-color": palette.background } as CSSProperties} dangerouslySetInnerHTML={markup} />;
  return <span aria-hidden="true" className="absolute inset-0 grid content-center justify-items-center gap-1 text-center font-semibold"
    style={{ backgroundColor: palette.background, color: palette.number }}>
    <span className="text-[clamp(1rem,7cqi,2.4rem)] leading-none">{card.number ?? soloSymbols[card.kind]}</span>
    <span className="hidden text-[0.55rem] leading-tight @[26rem]/table-2d:block">{soloNames[card.kind]}</span>
  </span>;
}

export function SoloCardFaces({ card }: { card?: Card }) {
  return <CardFaces front={card && <SoloFront card={card} />}
    back={<Image src="/games/solo/card.png" alt="" fill unoptimized loading="eager" className="object-contain" />}
    className="border border-contrast/10" />;
}

export function soloTableCardLabel(card?: Card) {
  return card ? soloCardLabel(card) : "Carta oculta";
}
