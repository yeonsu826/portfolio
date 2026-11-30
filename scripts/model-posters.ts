// Browser half of scripts/render-model-posters.mjs.
import models from "../src/app/data/models.json";
import {
  MODEL_ASPECT,
  createModelRenderer,
  createModelView,
  loadModel,
} from "../src/app/components/project-files/model/modelScene";

const WIDTH = 1200;
const HEIGHT = Math.round(WIDTH / MODEL_ASPECT);
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const list = document.querySelector<HTMLDivElement>("#posters")!;

const canvas = document.createElement("canvas");
const renderer = createModelRenderer(canvas, { preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(WIDTH, HEIGHT, false);

for (const [index, model] of models.entries()) {
  status.textContent = `Rendering ${index + 1} / ${models.length}: ${model.id}`;
  const view = createModelView(
    renderer,
    await loadModel(`${import.meta.env.BASE_URL}models/${model.id}.glb`),
  );
  // Two frames so the shadow map is filled before the capture.
  renderer.render(view.scene, view.camera);
  renderer.render(view.scene, view.camera);
  const png = await new Promise<Blob>((resolve) =>
    canvas.toBlob((blob) => resolve(blob!), "image/png"),
  );
  view.dispose();
  const response = await fetch(`/__model-posters/${model.id}`, {
    method: "POST",
    body: png,
  });
  if (!response.ok) throw new Error(`${model.id}: ${await response.text()}`);
  const figure = document.createElement("figure");
  const image = document.createElement("img");
  image.src = URL.createObjectURL(png);
  const caption = document.createElement("figcaption");
  caption.textContent = model.id;
  figure.append(image, caption);
  list.append(figure);
}

renderer.dispose();
status.textContent = `Done: ${models.length} posters written.`;
document.title = "done";
await fetch("/__model-posters/done", { method: "POST" });
