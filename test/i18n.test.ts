import { describe, expect, it } from 'vitest';
import ar from '../src/i18n/ar.json';
import en from '../src/i18n/en.json';

const keys = (o: object, prefix = ''): string[] =>
  Object.entries(o)
    .flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${prefix}${k}.`) : [prefix + k]))
    .sort();

describe('translations', () => {
  it('has the same keys in Arabic and English', () => {
    expect(keys(ar)).toEqual(keys(en));
  });
});
