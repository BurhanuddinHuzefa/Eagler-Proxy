import { WebSocketServer, WebSocket } from "ws";
import * as net from "net";
import type { Server } from "http";
import { logger } from "../lib/logger";

const MC_HOST = "Burhan52__.aternos.me";
const MC_PORT = 33431;

export const WS_PATH = "/MC/";

export function attachEaglerProxy(httpServer: Server): void {
  const wss = new WebSocketServer({ server: httpServer, path: WS_PATH });

  logger.info(
    { host: MC_HOST, port: MC_PORT, path: WS_PATH },
    "Eaglercraft WebSocket proxy listening",
  );

  wss.on("connection", (ws: WebSocket, req) => {
    const clientAddr = req.socket.remoteAddress ?? "unknown";
    logger.info({ clientAddr }, "Eaglercraft client connected");

    const tcp = net.createConnection({ host: MC_HOST, port: MC_PORT }, () => {
      logger.info(
        { clientAddr, host: MC_HOST, port: MC_PORT },
        "Connected to backend Minecraft server",
      );
    });

    let closing = false;

    function closeAll(reason: string) {
      if (closing) return;
      closing = true;
      logger.info({ clientAddr, reason }, "Closing proxy session");
      tcp.destroy();
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000);
      }
    }

    tcp.on("error", (err) => {
      logger.error({ err, clientAddr }, "Backend TCP error");
      closeAll("tcp-error");
    });

    tcp.on("close", () => {
      closeAll("tcp-closed");
    });

    tcp.on("data", (chunk: Buffer) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(chunk, { binary: true }, (err) => {
          if (err) {
            logger.warn({ err, clientAddr }, "WS send error");
            closeAll("ws-send-error");
          }
        });
      }
    });

    ws.on("message", (data, isBinary) => {
      if (!tcp.writable) return;
      const buf = Buffer.isBuffer(data)
        ? data
        : Array.isArray(data)
          ? Buffer.concat(data as Buffer[])
          : Buffer.from(data as ArrayBuffer);
      tcp.write(buf, (err) => {
        if (err) {
          logger.warn({ err, clientAddr }, "TCP write error");
          closeAll("tcp-write-error");
        }
      });
    });

    ws.on("close", () => {
      closeAll("ws-closed");
    });

    ws.on("error", (err) => {
      logger.error({ err, clientAddr }, "WebSocket error");
      closeAll("ws-error");
    });
  });

  wss.on("error", (err) => {
    logger.error({ err }, "WebSocket server error");
  });
}
