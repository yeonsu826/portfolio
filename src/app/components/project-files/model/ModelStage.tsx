import { useEffect, useRef } from "react";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  countTriangles,
  createModelRenderer,
  createModelView,
  loadModel,
  setWireframe,
} from "./modelScene";

export type ModelStageStatus =
  | { state: "loading"; progress: number | null }
  | { state: "ready"; triangles: number }
  | { state: "error" };

/** Live WebGL view of one model. Loaded on demand so three.js stays out of the project page. */
export default function ModelStage({
  src,
  label,
  wireframe,
  onStatus,
}: {
  src: string;
  label: string;
  /** Draw every triangle edge over the shaded model. */
  wireframe: boolean;
  onStatus: (status: ModelStageStatus) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const report = useRef(onStatus);
  report.current = onStatus;
  const showWire = useRef(wireframe);
  showWire.current = wireframe;
  const loaded = useRef<Parameters<typeof setWireframe>[0] | null>(null);

  useEffect(() => {
    if (loaded.current) setWireframe(loaded.current, wireframe);
  }, [wireframe]);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
    let cleanup = () => {};
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", label);
    container.append(canvas);

    let renderer: ReturnType<typeof createModelRenderer>;
    try {
      renderer = createModelRenderer(canvas);
    } catch {
      report.current({ state: "error" });
      canvas.remove();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    let camera: ReturnType<typeof createModelView>["camera"] | undefined;
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      if (camera) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    report.current({ state: "loading", progress: 0 });
    loadModel(src, (progress) => {
      if (!cancelled) report.current({ state: "loading", progress });
    })
      .then((model) => {
        const view = createModelView(renderer, model);
        if (cancelled) {
          view.dispose();
          return;
        }
        camera = view.camera;
        loaded.current = model;
        if (showWire.current) setWireframe(model, true);
        resize();
        const controls = new OrbitControls(view.camera, canvas);
        controls.enableDamping = true;
        controls.enablePan = false;
        controls.minDistance = view.distance * 0.3;
        controls.maxDistance = view.distance * 2.4;
        controls.autoRotate = !window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        controls.autoRotateSpeed = 0.7;
        controls.addEventListener("start", () => {
          controls.autoRotate = false;
        });
        renderer.setAnimationLoop(() => {
          controls.update();
          renderer.render(view.scene, view.camera);
        });
        cleanup = () => {
          loaded.current = null;
          controls.dispose();
          view.dispose();
        };
        report.current({ state: "ready", triangles: countTriangles(model) });
      })
      .catch(() => {
        if (!cancelled) report.current({ state: "error" });
      });

    return () => {
      cancelled = true;
      observer.disconnect();
      renderer.setAnimationLoop(null);
      cleanup();
      renderer.dispose();
      canvas.remove();
    };
  }, [src, label]);

  return <div ref={host} className="model-stage-canvas" />;
}
