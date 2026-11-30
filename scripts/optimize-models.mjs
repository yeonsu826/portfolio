// Creates web-sized copies of the GLB models listed in src/app/data/models.json.
// Originals stay untouched; optimized files are written to public/models/<id>.glb.
import { mkdir, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  KHRMaterialsIOR,
  KHRMaterialsTransmission,
} from "@gltf-transform/extensions";
import {
  dedup,
  meshopt,
  prune,
  textureCompress,
} from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const root = new URL("../", import.meta.url);
const models = JSON.parse(
  await readFile(new URL("src/app/data/models.json", root), "utf8"),
);
const only = process.argv.slice(2);
const DEFAULT_TEXTURE_SIZE = 2048;

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
    "meshopt.decoder": MeshoptDecoder,
  });

/**
 * Turns the named materials into clear glass (glTF transmission + IOR).
 * Blender often exports lenses as plain opaque grey, which reads as white paint.
 */
function makeGlass(document, names, id) {
  const transmission = document.createExtension(KHRMaterialsTransmission);
  const ior = document.createExtension(KHRMaterialsIOR);
  const materials = document.getRoot().listMaterials();
  for (const name of names) {
    const material = materials.find((item) => item.getName() === name);
    if (!material) throw new Error(`${id}: no material named "${name}"`);
    material
      .setBaseColorFactor([1, 1, 1, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(0.04)
      .setAlphaMode("OPAQUE")
      .setExtension(
        "KHR_materials_transmission",
        transmission.createTransmission().setTransmissionFactor(1),
      )
      .setExtension("KHR_materials_ior", ior.createIOR().setIOR(1.5));
  }
}

/**
 * Blender marks a material as alpha-blended whenever its PNG has an alpha
 * channel, even a fully opaque one. Blended surfaces skip the depth buffer, so
 * the far side of a model shows through the near side. Draw those opaque.
 */
async function dropFalseTransparency(document, id) {
  for (const material of document.getRoot().listMaterials()) {
    if (material.getAlphaMode() === "OPAQUE" || material.getAlpha() < 1)
      continue;
    const image = material.getBaseColorTexture()?.getImage();
    if (image && !(await sharp(image).stats()).isOpaque) continue;
    material.setAlphaMode("OPAQUE");
    console.log(
      `${id}: "${material.getName()}" has no see-through pixels, drawn opaque`,
    );
  }
}

await mkdir(new URL("public/models/", root), { recursive: true });
const megabytes = (bytes) => `${(bytes / 1048576).toFixed(1)}MB`;

for (const model of models) {
  if (only.length && !only.includes(model.id)) continue;
  const input = fileURLToPath(new URL(`public/${model.source}`, root));
  const output = fileURLToPath(new URL(`public/models/${model.id}.glb`, root));
  const size = model.textureSize ?? DEFAULT_TEXTURE_SIZE;
  const document = await io.read(input);
  await dropFalseTransparency(document, model.id);
  if (model.glassMaterials?.length)
    makeGlass(document, model.glassMaterials, model.id);
  await document.transform(
    dedup(),
    prune(),
    // Normal maps keep more detail so lighting does not band.
    textureCompress({
      encoder: sharp,
      targetFormat: "webp",
      slots: /^normalTexture$/,
      resize: [size, size],
      quality: 95,
    }),
    textureCompress({
      encoder: sharp,
      targetFormat: "webp",
      slots: /^(?!normalTexture$).*/,
      resize: [size, size],
      quality: 85,
    }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  await io.write(output, document);
  const before = (await stat(input)).size;
  const after = (await stat(output)).size;
  console.log(
    `${model.id.padEnd(22)} ${megabytes(before).padStart(7)} -> ${megabytes(after).padStart(6)}`,
  );
}
