import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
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

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(currentDir, "../../client/dist");
const clientIndexHtml = path.join(clientDistDir, "index.html");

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

if (configuredOrigins.length > 0 && process.env.RENDER_EXTERNAL_URL) {
  const renderOrigin = normalizeOrigin(process.env.RENDER_EXTERNAL_URL);
  if (renderOrigin && !configuredOrigins.includes(renderOrigin)) {
    configuredOrigins.push(renderOrigin);
  }
}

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

const RESERVED_ROUTE_RE = /^\/(health|api|matchmake|colyseus)(\/|$)/i;

if (fs.existsSync(clientDistDir) && fs.existsSync(clientIndexHtml)) {
  app.use((req, res, next) => {
    if (req.headers.upgrade || RESERVED_ROUTE_RE.test(req.path)) {
      next();
      return;
    }
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      res.status(400).end();
      return;
    }
    if (decodedPath.includes("\0")) {
      res.status(400).end();
      return;
    }
    const candidate = path.resolve(clientDistDir, "." + decodedPath);
    const relative = path.relative(clientDistDir, candidate);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      res.status(403).end();
      return;
    }
    next();
  });

  app.use(express.static(clientDistDir));

  app.get("*", (req, res, next) => {
    if (req.headers.upgrade || RESERVED_ROUTE_RE.test(req.path)) {
      next();
      return;
    }
    if (path.extname(req.path) !== "") {
      next();
      return;
    }
    res.sendFile(clientIndexHtml);
  });
}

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
