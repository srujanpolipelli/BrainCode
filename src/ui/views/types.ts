import type { VizState } from '../../core/types';

export interface View {
  el: HTMLElement;
  /** `animate` is false when only re-laying out (for example after a window resize). */
  render(state: VizState, animate: boolean): void;
  /** Re-run layout for the last state. */
  relayout(): void;
}
