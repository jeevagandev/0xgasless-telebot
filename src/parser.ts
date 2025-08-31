export function parseTipMessage(text) {
  const m = text.match(/tip\s+([\d.]+)\s+(\w+)\s+to\s+(\S+)/i);
  if (!m) return null;
  return {
    amount: parseFloat(m[1]),
    token: m[2],
    recipient: m[3]
  };
}
