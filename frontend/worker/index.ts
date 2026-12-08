import { createServer } from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";
import app from "../../backend/src/app.js";
import { runWithRequestDb } from "../../backend/src/config/database.js";

let latestDbUrl = "";

const server = createServer((req, res) => {
  const dbUrl = process.env.DATABASE_URL || latestDbUrl;
  const done = new Promise<void>((resolve) => {
    res.once("finish", resolve);
    res.once("close", resolve);
  });
  void runWithRequestDb(dbUrl, () => {
    app(req, res);
    return done;
  });
});

server.listen(8080);

export default {
  async fetch(request: Request, env: Record<string, string>): Promise<Response> {
    if (env.DATABASE_URL) {
      latestDbUrl = env.DATABASE_URL;
      process.env.DATABASE_URL = env.DATABASE_URL;
    }
    if (env.JWT_SECRET) process.env.JWT_SECRET = env.JWT_SECRET;
    if (env.FACE_KEY) process.env.FACE_KEY = env.FACE_KEY;
    if (env.CORS_ORIGIN) process.env.CORS_ORIGIN = env.CORS_ORIGIN;
    if (env.TRUST_PROXY) process.env.TRUST_PROXY = env.TRUST_PROXY;
    if (env.FACE_SERVICE_URL) process.env.FACE_SERVICE_URL = env.FACE_SERVICE_URL;
    return handleAsNodeRequest(8080, request);
  },
};
