import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Grid3x3, X } from "lucide-react";
import { useLang } from "../../../context/LangContext";
import { modelPoster, modelSrc, type ProjectModel } from "../../../data/models";
import { transformFromOrigin } from "../viewerTransform";
import type { ModelStageStatus } from "./ModelStage";
import "./ModelViewer.css";

const loadStage = () => import("./ModelStage");
const ModelStage = lazy(loadStage);

/**
 * Enlarged view for a 3D card. It flies out of the card like a photo, shows the
 * poster at once, then crossfades to the live model when it has loaded.
 */
export default function ModelViewer({
  models,
  startIndex,
  origin,
  title,
  onClose,
}: {
  models: ProjectModel[];
  startIndex: number;
  origin: HTMLImageElement;
  title: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const closing = useRef(false);
  const pressedBackdrop = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [index, setIndex] = useState(startIndex);
  // Kept while moving between models so topology can be compared.
  const [wireframe, setWireframe] = useState(false);
  const [status, setStatus] = useState<ModelStageStatus>({
    state: "loading",
    progress: 0,
  });
  const { lang } = useLang();
  const ko = lang === "ko";
  const model = models[index];
  const label = model.label[ko ? "ko" : "en"];

  function move(step: number) {
    if (closing.current || models.length < 2) return;
    setIndex((current) => (current + step + models.length) % models.length);
    setStatus({ state: "loading", progress: 0 });
    animation.current?.cancel();
    animation.current =
      stage.current?.animate(
        [
          { transform: "scale(.97)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 260, easing: "cubic-bezier(.4,0,.2,1)" },
      ) ?? null;
  }

  function close() {
    if (closing.current) return;
    closing.current = true;
    animation.current?.cancel();
    const element = stage.current;
    if (!element) {
      onClose();
      return;
    }
    setIsClosing(true);
    const transform =
      index === startIndex && origin.isConnected
        ? transformFromOrigin(origin, element)
        : null;
    animation.current = element.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: transform ?? "scale(.94)", opacity: transform ? 1 : 0 },
      ],
      { duration: 650, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" },
    );
    animation.current.onfinish = onClose;
  }

  useLayoutEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousVisibility = origin.style.visibility;
    element?.showModal();
    origin.style.visibility = "hidden";
    // Fetch the 3D code while the card flies out; start WebGL once it lands.
    void loadStage();
    const transform = stage.current
      ? transformFromOrigin(origin, stage.current)
      : null;
    const entrance = stage.current?.animate(
      transform
        ? [
            { transform, opacity: 1 },
            { transform: "none", opacity: 1 },
          ]
        : [
            { transform: "scale(.97)", opacity: 0 },
            { transform: "none", opacity: 1 },
          ],
      { duration: transform ? 1100 : 260, easing: "cubic-bezier(.4,0,.2,1)" },
    );
    animation.current = entrance ?? null;
    const land = () => setEntered(true);
    if (entrance) entrance.onfinish = land;
    else land();
    return () => {
      animation.current?.cancel();
      origin.style.visibility = previousVisibility;
      element?.close();
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  const statusText =
    status.state === "error"
      ? ko
        ? "3D를 불러오지 못해 이미지로 보여드려요"
        : "Could not load 3D — showing the image"
      : status.state === "loading"
        ? `${ko ? "3D 불러오는 중" : "Loading 3D"}${status.progress ? ` ${Math.round(status.progress * 100)}%` : ""}`
        : "";

  return (
    <dialog
      ref={dialog}
      className={`archive-image-viewer model-viewer ${isClosing ? "is-closing" : ""}`}
      aria-label={`${title} — ${ko ? "3D 모델 보기" : "3D model viewer"}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // Ignore clicks that began as a rotate drag on the model.
        if (event.target === event.currentTarget && pressedBackdrop.current)
          close();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          move(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      <button
        className="archive-viewer-close"
        onClick={close}
        aria-label={ko ? "3D 보기 닫기" : "Close 3D view"}
      >
        <X size={18} />
      </button>
      <figure>
        <div
          ref={stage}
          className={`model-stage ${status.state === "ready" ? "is-ready" : ""}`}
        >
          <img
            key={model.id}
            className="model-stage-poster"
            src={modelPoster(model)}
            alt={`${title} — ${label}`}
            draggable={false}
          />
          {entered && status.state !== "error" && (
            <Suspense fallback={null}>
              <ModelStage
                key={model.id}
                src={modelSrc(model)}
                label={`${title} — ${label}. ${ko ? "드래그해서 돌려볼 수 있습니다." : "Drag to rotate."}`}
                wireframe={wireframe}
                onStatus={setStatus}
              />
            </Suspense>
          )}
          <b className="model-badge" aria-hidden="true">
            3D
          </b>
          {status.state === "ready" && (
            <button
              className={`model-wire-toggle ${wireframe ? "is-on" : ""}`}
              onClick={() => setWireframe((value) => !value)}
              aria-pressed={wireframe}
            >
              <Grid3x3 size={14} aria-hidden="true" />
              {ko ? "폴리곤 보기" : "Wireframe"}
            </button>
          )}
          <p className="model-stage-status" aria-live="polite">
            {statusText}
          </p>
        </div>
        <figcaption>
          <span>{title}</span>
          <span className="model-viewer-name">{label}</span>
          <span>
            3D {String(index + 1).padStart(2, "0")} /{" "}
            {String(models.length).padStart(2, "0")}
          </span>
          {status.state === "ready" && (
            <span className="model-viewer-stat">
              {ko
                ? `삼각형 ${status.triangles.toLocaleString("ko-KR")}개`
                : `${status.triangles.toLocaleString("en-US")} triangles`}
            </span>
          )}
          <small>{ko ? "정연수 · 3D 모델" : "Jeong Yeon Su · 3D model"}</small>
        </figcaption>
      </figure>
      <div className="archive-viewer-navigation">
        {models.length > 1 && (
          <button onClick={() => move(-1)} aria-label="Previous model">
            <ArrowLeft size={20} />
          </button>
        )}
        {/* Keyboard hints only make sense with a mouse; touch gets its own. */}
        <span className="model-hint-pointer">
          {ko
            ? `드래그로 회전 · 스크롤로 확대${models.length > 1 ? " · ← → 모델 이동" : ""} · ESC 닫기`
            : `Drag to rotate · Scroll to zoom${models.length > 1 ? " · ← → Models" : ""} · ESC Close`}
        </span>
        <span className="model-hint-touch">
          {ko
            ? "한 손가락으로 회전 · 두 손가락으로 확대"
            : "Drag to rotate · Pinch to zoom"}
        </span>
        {models.length > 1 && (
          <button onClick={() => move(1)} aria-label="Next model">
            <ArrowRight size={20} />
          </button>
        )}
      </div>
    </dialog>
  );
}
