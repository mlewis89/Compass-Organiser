/** "AssistGroupLeader" -> "Assist group leader", so stored role keys read as words. */
export function roleLabel(name?: string | null) {
  const raw = (name ?? "").trim();
  if (!raw || /\s/.test(raw)) {
    return raw;
  }
  const words = raw.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(" ");
  return words.map((word, index) => (index === 0 ? word : word.toLowerCase())).join(" ");
}
