/**
 * True when (), [] and {} are balanced in Haxe-like source, ignoring everything inside
 * string literals and comments. Used as a cheap safety net for generated scripts.
 */
export function bracketsBalanced(code: string): boolean {
  const stack: string[] = [];
  const closers: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    const next = code[i + 1];
    if (c === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
    } else if (c === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      if (end < 0) return false;
      i = end + 2;
    } else if (c === '"' || c === "'") {
      i++;
      while (i < code.length && code[i] !== c && code[i] !== '\n') i += code[i] === '\\' ? 2 : 1;
      i++;
    } else {
      if (c === '(' || c === '[' || c === '{') stack.push(c);
      else if (closers[c] !== undefined && stack.pop() !== closers[c]) return false;
      i++;
    }
  }
  return stack.length === 0;
}
