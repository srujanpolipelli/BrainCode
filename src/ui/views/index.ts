import type { Step } from '../../core/types';
import { ArrayView } from './arrayView';
import { LiveView } from './liveView';
import { ListView } from './listView';
import { MapView } from './mapView';
import { QueueView } from './queueView';
import { SeqView } from './seqView';
import { StackView } from './stackView';
import { TreeView } from './treeView';
import type { View } from './types';

export type { View } from './types';

export function createView(steps: Step[]): View {
  const first = steps[0].state;
  switch (first.kind) {
    case 'array':
      return new ArrayView(first, steps.some((s) => s.state.kind === 'array' && s.state.aux !== undefined));
    case 'stack':
      return new StackView(first);
    case 'queue':
      return new QueueView(first);
    case 'list':
      return new ListView(first);
    case 'live':
      return new LiveView();
    case 'tree':
      return new TreeView(first);
    case 'seq':
      return new SeqView(first);
    case 'map':
      return new MapView(first);
  }
}
