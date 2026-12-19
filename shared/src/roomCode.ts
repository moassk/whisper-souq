import { GAME_CONFIG } from "./gameConfig";

export function generateRoomCode(length: number = GAME_CONFIG.roomCodeLength): string {
  const alphabet = GAME_CONFIG.roomCodeAlphabet;
  let result = "";
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * alphabet.length);
    result += alphabet[randomIndex];
  }
  return result;
}

export function sanitizeRoomCode(raw: string): string {
  const allowed = new Set(GAME_CONFIG.roomCodeAlphabet.split(""));
  return raw
    .toUpperCase()
    .split("")
    .filter((ch) => allowed.has(ch))
    .slice(0, GAME_CONFIG.roomCodeLength)
    .join("");
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== GAME_CONFIG.roomCodeLength) {
    return false;
  }
  const allowed = new Set(GAME_CONFIG.roomCodeAlphabet.split(""));
  return code.split("").every((ch) => allowed.has(ch));
}
