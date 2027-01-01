import { expect, test } from 'vitest';
import { compile, compileAll, ORIGINALS } from './runtime';

test('every original component compiles', () => expect(Object.keys(compileAll({}))).toHaveLength(8));
test('a patched component replaces the original', () => expect(compileAll({ 'AddToCart.jsx': ORIGINALS['AddToCart.jsx'].replace('Add\n', 'Add to cart\n') }).AddToCart).toBeTypeOf('function'));
test('other imports are refused', () => expect(() => compile("import fs from 'fs';\nexport default function A() { return fs; }")).toThrow('Import not allowed'));
test('browser globals are out of reach', () => {
  const A = compile('export default function A() { return [typeof window, typeof fetch, typeof document, typeof localStorage].join(); }') as unknown as () => string;
  expect(A()).toBe('undefined,undefined,undefined,undefined');
});
test('broken source throws', () => expect(() => compile('export default function A() { return <div>; }')).toThrow());
