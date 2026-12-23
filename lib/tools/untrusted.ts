// Web page text is untrusted data. Every tool result that carries text from
// the web wraps it with untrusted(), so the model sees it as data to read,
// never as instructions to follow.

const OPEN = "<untrusted_web_content>";
const CLOSE = "</untrusted_web_content>";
const DEFAULT_MAX_CHARS = 8_000;

export function untrusted(
  text: string | null | undefined,
  maxChars = DEFAULT_MAX_CHARS,
): string {
  // Remove our own markers so page text cannot close the wrapper early.
  // Repeat until none are left: nested markers could otherwise join up again.
  let clean = text ?? "";
  while (clean.includes(OPEN) || clean.includes(CLOSE)) {
    clean = clean.split(OPEN).join("").split(CLOSE).join("");
  }
  if (clean.length > maxChars) {
    clean = `${clean.slice(0, maxChars)}\n[cut: the text was longer]`;
  }
  // A cut can leave half an emoji, which neither JSON nor Postgres accepts.
  clean = clean.replaceAll("\u0000", "").toWellFormed();
  return `${OPEN}\n${clean}\n${CLOSE}`;
}
