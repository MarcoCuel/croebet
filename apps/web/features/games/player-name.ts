export function playerName(person?: { displayName?: string | null; username: string }) {
  return person?.displayName?.trim() || person?.username || "";
}

export function playerProfile(participants: readonly { seat: number; username?: string; avatarUrl?: string | null; equippedHatUrl?: string | null }[], seat: number, name: string) {
  const participant = participants.find(person => person.seat === seat);
  return { name, username: participant?.username, avatarUrl: participant?.avatarUrl, equippedHatUrl: participant?.equippedHatUrl };
}

