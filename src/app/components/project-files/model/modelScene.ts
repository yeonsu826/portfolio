// Shared by the live 3D viewer and scripts/render-model-posters.mjs, so a
// poster shows exactly the first frame of the viewer and the two can crossfade.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const MODEL_ASPECT = 4 / 3;
const CAMERA_FOV = 30;
const VIEW_DIRECTION = new THREE.Vector3(0.85, 0.5, 1.2).normalize();
const LIGHT_DIRECTION = new THREE.Vector3(0.6, 1.4, 0.8).normalize();

let loader: GLTFLoader | undefined;

export function createModelRenderer(
  canvas: HTMLCanvasElement,
  { preserveDrawingBuffer = false } = {},
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function loadModel(
  url: string,
  onProgress?: (ratio: number | null) => void,
) {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return loader
    .loadAsync(url, (event) =>
      onProgress?.(event.total ? event.loaded / event.total : null),
    )
    .then((gltf) => gltf.scene);
}

export function countTriangles(object: THREE.Object3D) {
  let triangles = 0;
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    triangles +=
      (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3;
  });
  return Math.round(triangles);
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh | THREE.LineSegments;
    if (!mesh.geometry) return;
    mesh.geometry.dispose();
    for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
      for (const value of Object.values(material))
        if ((value as THREE.Texture | null)?.isTexture)
          (value as THREE.Texture).dispose();
      material.dispose();
    }
  });
}

const WIRE = "polygonWire";

/**
 * Shows every triangle edge over the shaded model. Lines are built the first
 * time they are needed; the surfaces are pushed back slightly so the edges
 * lying on them are not hidden by depth fighting.
 */
export function setWireframe(model: THREE.Object3D, visible: boolean) {
  const meshes: THREE.Mesh[] = [];
  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
  });
  for (const mesh of meshes) {
    let wire = mesh.userData[WIRE] as THREE.LineSegments | undefined;
    if (!wire && visible) {
      wire = new THREE.LineSegments(
        new THREE.WireframeGeometry(mesh.geometry),
        new THREE.LineBasicMaterial({
          color: 0x2349d5,
          transparent: true,
          opacity: 0.42,
        }),
      );
      wire.raycast = () => {};
      mesh.userData[WIRE] = wire;
      mesh.add(wire);
    }
    if (wire) wire.visible = visible;
    for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
      material.polygonOffset = visible;
      material.polygonOffsetFactor = 1;
      material.polygonOffsetUnits = 1;
    }
  }
}

/**
 * Studio backdrop drawn inside the scene (same as --model-backdrop in
 * ModelViewer.css). Glass lenses sample what is rendered behind them, so on a
 * transparent canvas they would turn milky white; with this they stay clear.
 */
function createBackdrop() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = Math.round(512 / MODEL_ASPECT);
  const context = canvas.getContext("2d")!;
  context.translate(canvas.width * 0.5, canvas.height * 0.3);
  context.scale(canvas.width * 1.2, canvas.height * 0.95);
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, "#fbf8f1");
  gradient.addColorStop(0.58, "#ece6db");
  gradient.addColorStop(1, "#d8cfc0");
  context.fillStyle = gradient;
  context.fillRect(-1, -1, 2, 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const UP = new THREE.Vector3(0, 1, 0);
const FRAME_FILL = 0.86;

/**
 * Camera distance that keeps every corner of the centered bounding box inside
 * the frame, checked at each step of a full turn so auto-rotate never crops.
 */
function fitDistance(box: THREE.Box3) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV) / 2) * FRAME_FILL;
  const tanH = tanV * MODEL_ASPECT;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) =>
      new THREE.Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      ),
  );
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let distance = 0;
  for (let step = 0; step < 16; step++) {
    const direction = VIEW_DIRECTION.clone().applyAxisAngle(
      UP,
      (step / 16) * Math.PI * 2,
    );
    right.crossVectors(UP, direction).normalize();
    up.crossVectors(direction, right);
    for (const corner of corners) {
      const toward = corner.dot(direction);
      distance = Math.max(
        distance,
        toward + Math.abs(corner.dot(right)) / tanH,
        toward + Math.abs(corner.dot(up)) / tanV,
      );
    }
  }
  return distance || 1;
}

/** Lights, camera and soft floor shadow for one model, framed to fit the view. */
export function createModelView(
  renderer: THREE.WebGLRenderer,
  model: THREE.Object3D,
) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = environment;
  scene.environmentIntensity = 0.85;
  const backdrop = createBackdrop();
  scene.background = backdrop;

  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(center);
  box.translate(center.negate());
  const radius = box.getBoundingSphere(new THREE.Sphere()).radius || 1;

  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      // Clear glass lets light through, so it should not drop a solid shadow.
      const glass = ([] as THREE.Material[])
        .concat(mesh.material)
        .some(
          (material) =>
            (material as THREE.MeshPhysicalMaterial).transmission > 0,
        );
      mesh.castShadow = !glass;
      mesh.receiveShadow = true;
    }
  });
  scene.add(model);

  const light = new THREE.DirectionalLight(0xffffff, 1.6);
  light.position.copy(LIGHT_DIRECTION).multiplyScalar(radius * 4);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.radius = 6;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = radius * 0.004;
  Object.assign(light.shadow.camera, {
    left: -radius * 1.6,
    right: radius * 1.6,
    top: radius * 1.6,
    bottom: -radius * 1.6,
    near: radius * 0.5,
    far: radius * 8,
  });
  scene.add(light, new THREE.HemisphereLight(0xfff7ec, 0x4a4239, 0.55));

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 8, radius * 8),
    new THREE.ShadowMaterial({ opacity: 0.16 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = box.min.y - radius * 0.002;
  floor.receiveShadow = true;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, MODEL_ASPECT);
  const distance = fitDistance(box);
  camera.position.copy(VIEW_DIRECTION).multiplyScalar(distance);
  camera.near = distance / 100;
  camera.far = distance * 20;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  return {
    scene,
    camera,
    distance,
    dispose() {
      disposeObject(scene);
      environment.dispose();
      backdrop.dispose();
      light.shadow.map?.dispose();
    },
  };
}
