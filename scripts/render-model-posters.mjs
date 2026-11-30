// Renders a poster for every model in src/app/data/models.json with the same
// camera and lights as the live 3D viewer, so the board card and the viewer match.
// Run `npm run posters:models`, open the printed address in a browser, and wait
// for the page to say it is done. Posters land in public/models/posters/<id>.webp.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createServer } from "vite";

const root = new URL("../", import.meta.url);
const models = JSON.parse(
  await readFile(new URL("src/app/data/models.json", root), "utf8"),
);
const ids = new Set(models.map((model) => model.id));
const posters = new URL("public/models/posters/", root);
await mkdir(posters, { recursive: true });

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

let server;
const posterWriter = {
  name: "model-poster-writer",
  configureServer(dev) {
    dev.middlewares.use("/__model-posters", async (request, response) => {
      const id = decodeURIComponent((request.url ?? "").replace(/^\//, ""));
      if (request.method !== "POST") {
        response.statusCode = 405;
        response.end();
        return;
      }
      if (id === "done") {
        response.end("ok");
        console.log("All posters written.");
        setTimeout(() => server.close().then(() => process.exit(0)), 100);
        return;
      }
      if (!ids.has(id)) {
        response.statusCode = 400;
        response.end("unknown model");
        return;
      }
      const png = await readBody(request);
      const output = new URL(`${id}.webp`, posters);
      await writeFile(
        output,
        await sharp(png).webp({ quality: 88, alphaQuality: 100 }).toBuffer(),
      );
      console.log(`poster ${id}`);
      response.end("ok");
    });
  },
};

server = await createServer({
  configFile: fileURLToPath(new URL("vite.config.ts", root)),
  server: { host: "127.0.0.1", port: 5181 },
  plugins: [posterWriter],
});
await server.listen();
const address =
  server.resolvedUrls?.local[0] ?? "http://127.0.0.1:5181/portfolio/";
console.log(`Open ${address}scripts/model-posters.html to render posters.`);
