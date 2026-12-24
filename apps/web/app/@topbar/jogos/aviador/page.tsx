import { getAviadorState } from "@/features/games/aviador/server-aviador";

export default async function AviadorTopbar() {
  const unlocked = await getAviadorState();
  return <span className="truncate text-sm font-medium md:text-base">{unlocked ? "Aviador" : "Página não encontrada"}</span>;
}
