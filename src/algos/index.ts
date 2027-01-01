import type { Algorithm, Category } from '../core/types';
import { linearSearch } from './linearSearch';
import { binarySearch } from './binarySearch';
import { bubbleSort } from './bubbleSort';
import { selectionSort } from './selectionSort';
import { insertionSort } from './insertionSort';
import { mergeSort } from './mergeSort';
import { quickSort } from './quickSort';
import { stack } from './stack';
import { queue } from './queue';
import { linkedList } from './linkedList';

export const ALGORITHMS: Algorithm[] = [
  linearSearch,
  binarySearch,
  bubbleSort,
  selectionSort,
  insertionSort,
  mergeSort,
  quickSort,
  stack,
  queue,
  linkedList,
];

export const CATEGORIES: Category[] = ['Searching', 'Sorting', 'Data Structures'];

export function findAlgorithm(id: string): Algorithm | undefined {
  return ALGORITHMS.find((a) => a.id === id);
}
