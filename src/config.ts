export const SUPPORTED_TOKENS = ["AVAX", "USDC"];
export const TOKEN_MAP = { USDC: { "43113": process.env.USDC_ADDRESS } };

export function normalizeSymbol(token) {
  return token.trim().toUpperCase();
}

export function isEvmAddress(address) {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}
