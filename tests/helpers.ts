import assert from 'node:assert/strict';
import { convertProject, defaultSettings } from '../src/converters/convertProject';
import { analyzeFiles } from '../src/io/analyze';
import { memoryFile, type VFile } from '../src/io/vfs';
import type { Analysis, ConversionResult, ConvertSettings, Diagnostic, Severity } from '../src/types/project';
import { fakeOgg } from './fixtures';

export interface Converted {
  analysis: Analysis;
  settings: ConvertSettings;
  result: ConversionResult;
}

/** Analyse + convert in one go, optionally tweaking the default settings first (like the UI does). */
export async function convert(files: VFile[], tweak?: (settings: ConvertSettings) => void): Promise<Converted> {
  const analysis = await analyzeFiles(files, { fallbackName: 'dropped' });
  const settings = defaultSettings(analysis);
  tweak?.(settings);
  return { analysis, settings, result: convertProject(analysis, settings) };
}

export function textOf(result: ConversionResult, path: string): string {
  const file = result.files.find((f) => f.path === path);
  assert.ok(file, `expected output file "${path}"; got:\n${result.files.map((f) => f.path).join('\n')}`);
  assert.equal(file.type, 'text', `"${path}" is not a text file`);
  return file.content;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function jsonOf(result: ConversionResult, path: string): any {
  return JSON.parse(textOf(result, path));
}

export const outPaths = (result: ConversionResult): string[] => result.files.map((f) => f.path);

export function diagnostics(result: ConversionResult, severity?: Severity, scope?: string): Diagnostic[] {
  return result.diagnostics.filter((d) => (!severity || d.severity === severity) && (!scope || d.scope === scope));
}

/** Replaces (or adds) one file of a fixture mod. */
export function withFile(files: VFile[], path: string, content: string | Uint8Array): VFile[] {
  return [...files.filter((f) => f.path.toLowerCase() !== path.toLowerCase()), memoryFile(path, content)];
}

export const withoutFiles = (files: VFile[], pattern: RegExp): VFile[] => files.filter((f) => !pattern.test(f.path));

/** One song, one difficulty, with an Inst.ogg: the smallest mod that converts cleanly. */
export function singleSongMod(chart: unknown, folder = 'Mod', key = 'cool-song'): VFile[] {
  return [
    memoryFile(`${folder}/data/${key}/${key}.json`, JSON.stringify(chart)),
    memoryFile(`${folder}/songs/${key}/Inst.ogg`, fakeOgg()),
  ];
}

/** Brace / bracket / paren balance outside strings and comments; catches most structural transpiler bugs. */
export function isBalanced(code: string): boolean {
  const stack: string[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    const next = code[i + 1];
    if (c === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
    } else if (c === '/' && next === '*') {
      i = code.indexOf('*/', i + 2);
      if (i < 0) return false;
      i += 2;
    } else if (c === '"' || c === "'") {
      i++;
      while (i < code.length && code[i] !== c) i += code[i] === '\\' ? 2 : 1;
      i++;
    } else {
      if ('([{'.includes(c)) stack.push(c);
      else if (pairs[c]) {
        if (stack.pop() !== pairs[c]) return false;
      }
      i++;
    }
  }
  return stack.length === 0;
}
