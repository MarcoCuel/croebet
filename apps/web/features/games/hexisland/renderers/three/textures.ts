import * as THREE from "three";
import type { PortType } from "@croebet/shared/hexisland";
import type { Skin } from "../../skins/types";

const cache = new Map<string, THREE.Texture>();

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    return ctx ? [c, ctx] : null;
  } catch {
    return null; // ambientes sem canvas (testes)
  }
}
function finish(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Ficha numerada (estilo moeda de madeira): número grande e pontinhos de probabilidade. */
export function tokenTexture(n: number, skin: Skin): THREE.Texture | undefined {
  const key = `tok:${skin.id}:${n}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const made = canvas(256);
  if (!made) return undefined;
  const [c, g] = made;
  const hot = n === 6 || n === 8;
  const ink = hot ? skin.token.hotText : skin.token.text;
  g.fillStyle = skin.token.fill; g.fillRect(0, 0, 256, 256);
  g.lineWidth = 10; g.strokeStyle = skin.token.stroke; g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke();
  g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "800 112px ui-sans-serif, system-ui, sans-serif";
  g.fillText(String(n), 128, 112);
  const pips = 6 - Math.abs(7 - n);
  for (let i = 0; i < pips; i++) { g.beginPath(); g.arc(128 + (i - (pips - 1) / 2) * 20, 188, 7, 0, Math.PI * 2); g.fill(); }
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** Selo do porto: ícone do recurso (quando houver) e a taxa de troca. */
export function portTexture(type: PortType, skin: Skin): THREE.Texture | undefined {
  const key = `port:${skin.id}:${type}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const made = canvas(256);
  if (!made) return undefined;
  const [c, g] = made;
  const res = type === "any" ? null : skin.resources[type];
  const draw = (icon?: HTMLImageElement) => {
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = "#f7f1df"; g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.fill();
    g.lineWidth = 14; g.strokeStyle = res?.color ?? "#5b6b85"; g.stroke();
    g.fillStyle = "#3a342a"; g.textAlign = "center"; g.textBaseline = "middle";
    if (icon) {
      g.drawImage(icon, 82, 36, 92, 92);
      g.font = "800 64px ui-sans-serif, system-ui, sans-serif";
      g.fillText("2:1", 128, 176);
    } else {
      g.font = "800 92px ui-sans-serif, system-ui, sans-serif";
      g.fillText(res ? "2:1" : "3:1", 128, 132);
    }
  };
  draw();
  const t = finish(c);
  cache.set(key, t);
  if (res && typeof Image !== "undefined") {
    const img = new Image();
    img.onload = () => { draw(img); t.needsUpdate = true; };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">${res.icon}</svg>`)}`;
  }
  return t;
}
