/** Compiles editable component source inside the sandboxed iframe. The original and every variant take this same path. */
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { transform } from 'sucrase';
import * as kit from './kit';

const files = import.meta.glob('../../../backend/joycam/sandbox/components/*.jsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const ORIGINALS: Record<string, string> = Object.fromEntries(Object.entries(files).map(([path, src]) => [path.split('/').pop()!, src.replace(/\r\n/g, '\n')]));

const { ShopProvider: _hidden, ...publicKit } = kit;
const MODULES: Record<string, unknown> = { react: React, 'react/jsx-runtime': jsxRuntime, '@shop/kit': publicKit };
// Defence in depth: the iframe already has an opaque origin and no network. These names are also shadowed.
const SHADOWED = ['window', 'document', 'globalThis', 'self', 'parent', 'top', 'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'postMessage', 'navigator', 'location'];

export function compile(source: string): React.ComponentType {
  const { code } = transform(source, { transforms: ['jsx', 'imports'], jsxRuntime: 'automatic', production: true });
  const module = { exports: {} as { default?: React.ComponentType } };
  const require = (name: string) => {
    if (!(name in MODULES)) throw new Error(`Import not allowed: ${name}`);
    return MODULES[name];
  };
  new Function('require', 'module', 'exports', ...SHADOWED, `"use strict";${code}`)(require, module, module.exports);
  if (typeof module.exports.default !== 'function') throw new Error('No component was exported');
  return module.exports.default;
}

export function compileAll(patch: Record<string, string>) {
  return Object.fromEntries(Object.entries({ ...ORIGINALS, ...patch }).map(([name, src]) => [name.replace('.jsx', ''), compile(src)])) as Record<string, React.ComponentType>;
}
