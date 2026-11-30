import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const models = JSON.parse(await readFile(new URL('src/app/data/models.json', root), 'utf8'));
// Keep each 3D card light enough to open quickly on a phone.
const MAX_MODEL_BYTES = 8 * 1024 * 1024;

test('model ids are unique file-safe names', () => {
  const ids = models.map((model) => model.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test('every model belongs to a project group and has both labels', async () => {
  const translations = await readFile(new URL('src/app/i18n/translations.ts', root), 'utf8');
  for (const model of models) {
    assert.match(translations, new RegExp(`\\b${model.groupKey}:`), model.id);
    assert.ok(model.label.ko && model.label.en, model.id);
  }
});

test('every model has its original, an optimized copy within budget, and a meshopt build', async () => {
  for (const model of models) {
    assert.ok((await stat(new URL(`public/${model.source}`, root))).size > 0, model.source);
    const file = new URL(`public/models/${model.id}.glb`, root);
    const { size } = await stat(file);
    assert.ok(size > 0 && size <= MAX_MODEL_BYTES, `${model.id}: ${size} bytes`);
    const glb = await readFile(file);
    assert.equal(glb.toString('ascii', 0, 4), 'glTF', model.id);
    const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)).replace(/\0+$/, ''));
    assert.ok(json.extensionsUsed?.includes('EXT_meshopt_compression'), `${model.id} is not optimized`);
  }
});

test('every model has a 4:3 poster matching the viewer frame', async () => {
  for (const model of models) {
    const { format, width, height } = await sharp(
      await readFile(new URL(`public/models/posters/${model.id}.webp`, root)),
    ).metadata();
    assert.equal(format, 'webp', model.id);
    assert.equal(width * 3, height * 4, `${model.id}: ${width}x${height}`);
  }
});
