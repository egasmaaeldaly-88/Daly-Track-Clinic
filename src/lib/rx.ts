import type { PrescriptionItem } from '../../shared';

/** 1-based numbers of drug rows that have details but no name. Fully empty rows are ignored. */
export const unnamedRows = (rows: PrescriptionItem[]) => rows.flatMap((d, i) =>
  !d.name.trim() && [d.dose, d.frequency, d.duration].some((v) => v.trim()) ? [i + 1] : []);
