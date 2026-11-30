import type { GroupKey } from "../i18n/translations";
import models from "./models.json";

export interface ProjectModel {
  /** File name of the optimized model and its poster. */
  id: string;
  groupKey: GroupKey;
  /** Original model inside public/, used only by scripts/optimize-models.mjs. */
  source: string;
  textureSize?: number;
  label: { ko: string; en: string };
}

export const PROJECT_MODELS = models as ProjectModel[];

export const modelSrc = (model: ProjectModel) =>
  `${import.meta.env.BASE_URL}models/${model.id}.glb`;

export const modelPoster = (model: ProjectModel) =>
  `${import.meta.env.BASE_URL}models/posters/${model.id}.webp`;
