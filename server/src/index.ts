import http from "http";
import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { SouqRoom } from "./rooms/SouqRoom";
import { getRoomIdByCode } from "./rooms/roomCodeRegistry";
import { sanitizeRoomCode } from "../../shared/src";

const PORT = Number(process.env.PORT) || 2567;
const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, game: "whisper-souq", timestamp: Date.now() });
});

app.get("/api/room/:code", (req, res) => {
  const code = sanitizeRoomCode(String(req.params.code || ""));
  const roomId = getRoomIdByCode(code);
  if (!roomId) {
    res.status(404).json({ error: "ROOM_NOT_FOUND" });
    return;
  }
  res.json({ roomCode: code, roomId });
});

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

gameServer.define("souq_room", SouqRoom);

httpServer.listen(PORT, () => {
  console.log(`Whisper Souq server running on http://localhost:${PORT}`);
});
