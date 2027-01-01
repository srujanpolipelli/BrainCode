/** Global animation switch. Respects the OS "reduce motion" setting by default. */
export const motion = {
  on: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
};

type FlashType = 'push' | 'pop' | 'peek' | 'error';

const FRAMES: Record<FlashType, Keyframe[]> = {
  push: [
    { transform: 'translateY(-34px)', opacity: 0.15 },
    { transform: 'translateY(0)', opacity: 1 },
  ],
  pop: [
    { transform: 'scale(1.1)', opacity: 1 },
    { transform: 'scale(1)', opacity: 1 },
  ],
  peek: [
    { transform: 'scale(1)' },
    { transform: 'scale(1.12)' },
    { transform: 'scale(1)' },
  ],
  error: [
    { transform: 'translateX(0)' },
    { transform: 'translateX(-7px)' },
    { transform: 'translateX(7px)' },
    { transform: 'translateX(-5px)' },
    { transform: 'translateX(0)' },
  ],
};

/** One short animation on a single element (Web Animations API, compositor friendly). */
export function flash(el: HTMLElement | undefined, type: FlashType): void {
  if (!motion.on || !el || typeof el.animate !== 'function') return;
  el.animate(FRAMES[type], { duration: type === 'error' ? 380 : 340, easing: 'ease-out' });
}
