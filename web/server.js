import { protectLogs } from "./src/lib/logging.mjs";
protectLogs();
import next from "next";
import { createServer } from "node:http";

const app = next({ dev: false, hostname: "0.0.0.0", port: 3000 });
const handle = app.getRequestHandler();
app.prepare().then(() => {
  createServer((request, response) => handle(request, response)).listen(
    3000,
    "0.0.0.0",
  );
});
