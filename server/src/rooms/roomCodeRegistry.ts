const codeToRoomId = new Map<string, string>();

export function registerRoomCode(roomCode: string, roomId: string): void {
  codeToRoomId.set(roomCode.toUpperCase(), roomId);
}

export function unregisterRoomCode(roomCode: string): void {
  codeToRoomId.delete(roomCode.toUpperCase());
}

export function getRoomIdByCode(roomCode: string): string | undefined {
  return codeToRoomId.get(roomCode.toUpperCase());
}

export function hasRoomCode(roomCode: string): boolean {
  return codeToRoomId.has(roomCode.toUpperCase());
}
