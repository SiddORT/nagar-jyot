import express, { type Express, type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import trackingRouter from "./routes/complaint-tracking";

const app: Express = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.startsWith("/api/complaints/lookup") ? "/api/complaints/lookup" : req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use("/api/complaints/lookup", trackingRouter);
app.use("/api/admin/reports", (_req,res,next) => {
  res.set({ "Cache-Control":"private, no-store", Pragma:"no-cache", Vary:"Cookie" }); next();
});
app.use(express.json({ limit: "8kb" }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  next();
});

app.use("/api", router);
app.use("/api", (_req, res) => { res.status(404).json({ error: "Endpoint not found." }); });
const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  // Body-parser errors can include the raw request body. Never log those for
  // the anonymous citizen endpoint, including malformed non-multipart requests.
  if (req.path === "/api/complaints" || req.path.startsWith("/api/admin/reports")) req.log.error("Request rejected before processing.");
  else req.log.error({ err }, "API request failed");
  const status = typeof err.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).json({ error: status === 500 ? "Something went wrong. Please try again." : "Invalid request." });
};
app.use(errorHandler);

export default app;
