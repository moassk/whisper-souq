import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { SouqRoom } from "./rooms/SouqRoom";
import { getRoomIdByCode } from "./rooms/roomCodeRegistry";
import { sanitizeRoomCode } from "../../shared/src";

const PORT = Number(process.env.PORT) || 2567;
const HOST = "0.0.0.0";

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "").toLowerCase();
}

const rawClientOrigins = (process.env.CLIENT_ORIGIN || "").trim();
const configuredOrigins = rawClientOrigins
  ? rawClientOrigins
      .split(",")
      .map(normalizeOrigin)
      .filter(Boolean)
  : [];

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

const app = express();

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (LOCALHOST_ORIGIN_RE.test(origin)) {
        callback(null, true);
        return;
      }
      if (configuredOrigins.length === 0 || configuredOrigins.includes("*")) {
        callback(null, true);
        return;
      }
      const clean = normalizeOrigin(origin);
      if (configuredOrigins.includes(clean)) {
        callback(null, true);
        return;
      }
      callback(new Error("CORS_NOT_ALLOWED"));
    },
  })
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", ok: true, game: "whisper-souq", timestamp: Date.now() });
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

httpServer.listen(PORT, HOST, () => {
  console.log(`Whisper Souq server listening on http://${HOST}:${PORT}`);
});
