import app from "./app";
import { logger } from "./lib/logger";
import { seedAdministrator } from "./lib/auth";
import { seedPoles } from "./lib/poles";
import { cleanupComplaintPhotos } from "./lib/complaint-storage";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

await seedAdministrator();
await seedPoles();
const cleanPhotos = () => cleanupComplaintPhotos().catch(() => logger.warn("Complaint photo cleanup could not run; it will be retried."));
void cleanPhotos();
setInterval(() => void cleanPhotos(), 60 * 60 * 1000).unref();

const server = app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
server.requestTimeout = 60_000;
server.headersTimeout = 30_000;
