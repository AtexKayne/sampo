import Fastify from "fastify";
import cookie from "@fastify/cookie";
import websocket from "@fastify/websocket";
import { config } from "./config.js";
import { openDatabase } from "./db/index.js";
import { registerAuthRoutes } from "./auth/routes.js";
import { registerSlotRoutes } from "./slots/routes.js";
import { registerUserRoutes } from "./user/routes.js";
import { dropPastOnceWindows, expireDue, remindDue } from "./domain/sampo.js";
import { expireSlotProposals } from "./domain/slot-proposals.js";
import { listenForNotifications, registerNotificationStream } from "./notifications/live.js";
import { deliverPendingPush, prepareVapid, registerPushRoutes } from "./notifications/push.js";
import { deliverPendingVk, registerVkRoutes } from "./notifications/vk.js";
import { createLoginLimiter } from "./auth/rate-limit.js";
import { HttpError, errorBody } from "./http/errors.js";

const vapid = prepareVapid(config);
const app = Fastify({ logger: true, trustProxy: "loopback" });
if (vapid.generated && vapid.saved) app.log.info("Ключи push записаны в .env");
if (vapid.generated && !vapid.saved) app.log.warn("Ключи push созданы только в памяти: не удалось записать .env");
const database = await openDatabase(config, app.log);
const db = database?.db ?? null;
const sql = database?.sql ?? null;

await app.register(cookie);
await app.register(websocket);
registerAuthRoutes(app, { db, sql, config, limiter: createLoginLimiter() });
registerSlotRoutes(app, { db, sql, config });
registerUserRoutes(app, { db, sql, config });
registerNotificationStream(app, { db, config });
registerPushRoutes(app, { db, sql, config });
registerVkRoutes(app, { sql, config });

if (sql) {
  await listenForNotifications(sql, app.log);
  const tick = () => {
    expireDue(sql).catch((error) => app.log.error(error));
    dropPastOnceWindows(sql).catch((error) => app.log.error(error));
    expireSlotProposals(sql).catch((error) => app.log.error(error));
    remindDue(sql).catch((error) => app.log.error(error));
    deliverPendingPush(sql, config).catch((error) => app.log.error(error));
    deliverPendingVk(sql, config).catch((error) => app.log.error(error));
  };
  tick();
  setInterval(tick, 15000);
}

app.get("/api/health", async () => ({ ok: true }));

app.setErrorHandler((error, request, reply) => {
  if (error instanceof HttpError) {
    return reply.code(error.statusCode).send(errorBody(error.code, error.message));
  }
  if (error.code === "FST_ERR_CTP_INVALID_JSON_BODY") {
    return reply.code(400).send(errorBody("VALIDATION", "Некорректный запрос"));
  }
  request.log.error(error);
  return reply.code(500).send(errorBody("INTERNAL", "Не удалось выполнить запрос"));
});

try {
  await app.listen({ port: config.port, host: "127.0.0.1" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
