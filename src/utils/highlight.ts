export type Language = 'json' | 'hxc' | 'text';

export interface Token {
  text: string;
  /** CSS class (see index.css, `.tok-*`); '' means plain text. */
  cls: string;
}

/** Lines above this length are not tokenised (a minified blob would only slow the preview down). */
const MAX_TOKENISED = 2000;

const HX_KEYWORDS = new Set([
  'abstract', 'break', 'case', 'cast', 'catch', 'class', 'continue', 'default', 'do', 'dynamic', 'else', 'enum',
  'extends', 'extern', 'false', 'final', 'for', 'function', 'if', 'implements', 'import', 'in', 'inline',
  'interface', 'macro', 'new', 'null', 'override', 'package', 'private', 'public', 'return', 'static', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'typedef', 'untyped', 'using', 'var', 'while',
]);

// 1 key, 2 string, 3 number, 4 literal, 5 punctuation
const JSON_RE = /("(?:[^"\\]|\\.)*")(?=\s*:)|("(?:[^"\\]|\\.)*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],:])/g;

// 1 line comment, 2 block comment start, 3 string, 4 number, 5 identifier
const HX_RE = /(\/\/.*)|(\/\*)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g;

function push(tokens: Token[], text: string, cls: string): void {
  if (!text) return;
  const last = tokens[tokens.length - 1];
  if (last && last.cls === cls) last.text += text;
  else tokens.push({ text, cls });
}

function tokenizeJson(line: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  JSON_RE.lastIndex = 0;
  for (let m = JSON_RE.exec(line); m; m = JSON_RE.exec(line)) {
    push(tokens, line.slice(last, m.index), '');
    const cls = m[1] ? 'tok-key' : m[2] ? 'tok-str' : m[3] ? 'tok-num' : m[4] ? 'tok-lit' : 'tok-punct';
    push(tokens, m[0], cls);
    last = m.index + m[0].length;
  }
  push(tokens, line.slice(last), '');
  return tokens;
}

function tokenizeHaxe(line: string, inBlock: boolean): { tokens: Token[]; inBlock: boolean } {
  const tokens: Token[] = [];
  let start = 0;
  if (inBlock) {
    const end = line.indexOf('*/');
    if (end < 0) return { tokens: [{ text: line, cls: 'tok-com' }], inBlock: true };
    push(tokens, line.slice(0, end + 2), 'tok-com');
    start = end + 2;
    inBlock = false;
  }
  let last = start;
  HX_RE.lastIndex = start;
  for (let m = HX_RE.exec(line); m; m = HX_RE.exec(line)) {
    push(tokens, line.slice(last, m.index), '');
    last = m.index + m[0].length;
    if (m[1]) push(tokens, m[0], 'tok-com');
    else if (m[2]) {
      const end = line.indexOf('*/', m.index + 2);
      if (end < 0) {
        push(tokens, line.slice(m.index), 'tok-com');
        return { tokens, inBlock: true };
      }
      push(tokens, line.slice(m.index, end + 2), 'tok-com');
      last = end + 2;
      HX_RE.lastIndex = last;
    } else if (m[3]) push(tokens, m[0], 'tok-str');
    else if (m[4]) push(tokens, m[0], 'tok-num');
    else {
      const word = m[0];
      if (HX_KEYWORDS.has(word)) push(tokens, word, 'tok-kw');
      else if (/^[A-Z]/.test(word)) push(tokens, word, 'tok-type');
      else if (/^\s*\(/.test(line.slice(last))) push(tokens, word, 'tok-fn');
      else push(tokens, word, '');
    }
  }
  push(tokens, line.slice(last), '');
  return { tokens, inBlock: false };
}

export function tokenizeLine(line: string, language: Language, inBlock = false): { tokens: Token[]; inBlock: boolean } {
  if (language === 'text' || line.length > MAX_TOKENISED) return { tokens: [{ text: line, cls: '' }], inBlock };
  if (language === 'json') return { tokens: tokenizeJson(line), inBlock: false };
  return tokenizeHaxe(line, inBlock);
}

/** For each line: does it start inside a block comment? Only Haxe needs it; JSON lines are independent. */
export function blockCommentStarts(lines: string[], language: Language): boolean[] {
  if (language !== 'hxc') return [];
  const starts: boolean[] = new Array(lines.length);
  let inBlock = false;
  for (let i = 0; i < lines.length; i++) {
    starts[i] = inBlock;
    inBlock = tokenizeHaxe(lines[i], inBlock).inBlock;
  }
  return starts;
}
