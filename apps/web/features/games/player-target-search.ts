export type TargetPlayer = { seat: number; name: string; username?: string; avatarUrl?: string | null; equippedHatUrl?: string | null };

function normalizeName(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function targetQuery(value: string, playerCount: number) {
  if (!/^\d+$/.test(value)) return value;
  return [...value].reduce((previous, digit) => {
    const number = previous + digit;
    if (/^[1-9]\d*$/.test(number) && Number(number) <= playerCount) return number;
    return digit;
  }, "");
}

export function matchingTargets(query: string, targets: readonly TargetPlayer[]) {
  const search = normalizeName(query.trim());
  if (!search) return [];
  if (/^\d+$/.test(search)) return targets.filter(target => target.seat + 1 === Number(search));
  if (search.startsWith("@")) return targets.filter(target => normalizeName(target.username ?? "").startsWith(search.slice(1)));
  return targets.filter(target => normalizeName(target.name).includes(search) || normalizeName(target.username ?? "").includes(search));
}
