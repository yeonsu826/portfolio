/**
 * Transform that places `target` exactly over the tilted board card `origin`,
 * used to fly an enlarged view out of (and back into) its card.
 */
export function transformFromOrigin(origin: HTMLElement, target: HTMLElement) {
  const targetBox = target.getBoundingClientRect();
  const source = origin.getBoundingClientRect();
  if (!targetBox.width || !targetBox.height || !source.width || !source.height)
    return null;
  const transform = getComputedStyle(origin.parentElement ?? origin).transform;
  const matrix = new DOMMatrixReadOnly(
    transform === "none" ? undefined : transform,
  );
  const angle = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
  return `translate(${source.x + source.width / 2 - targetBox.x - targetBox.width / 2}px, ${source.y + source.height / 2 - targetBox.y - targetBox.height / 2}px) rotate(${angle}deg) scale(${origin.offsetWidth / targetBox.width}, ${origin.offsetHeight / targetBox.height})`;
}
