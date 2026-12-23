// Which cases this visitor has already seen, oldest first, so a return visit gets new ones. Case ids only,
// kept in the visitor's own browser and never sent anywhere.
const KEY = "safu-real-or-fake-seen";

export function readSeen(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return []; // Storage blocked or damaged: the visitor may see a repeat, nothing else changes.
  }
}

export function markSeen(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...readSeen().filter((s) => s !== id), id]));
  } catch {
    // Storage blocked: see readSeen.
  }
}
