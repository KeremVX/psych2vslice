import { bracketsBalanced } from '../utils/brackets';
import { APP_NAME, APP_VERSION } from '../utils/constants';
import { haxeString } from '../utils/ids';
import { resolveShims, SHIMS, SHIM_IMPORTS, UNSUPPORTED_API, type ScriptKind } from './luaShims';

export type { ScriptKind } from './luaShims';

export interface TranspileOptions {
  kind: ScriptKind;
  /** Unique Haxe class name. */
  className: string;
  /** Mod id; converted Lua images/sounds are looked up under `<modId>/`. */
  modId: string;
  /** `super()` id for `kind: 'song'` (song id) and `kind: 'stage'` (stage id); module id for modules. */
  superId: string;
  /** Modules only: restrict every hook to this song id. */
  songGuard?: string;
  sourceName: string;
}

export interface TranspileResult {
  code: string;
  warnings: string[];
  todoCount: number;
  /** Psych callbacks found in the script. */
  callbacks: string[];
  unsupportedCalls: string[];
  shims: string[];
}

/* ------------------------------------------------------------------ */
/* Step 1: hide strings and comments so regexes cannot touch them        */
/* ------------------------------------------------------------------ */

interface Token {
  text: string;
}
const T_OPEN = '\u0001';
const T_CLOSE = '\u0002';
const OBJ_OPEN = '\u0003';
const OBJ_CLOSE = '\u0004';

function toDoubleQuoted(body: string, quote: string): string {
  if (quote === '"') return `"${body}"`;
  let out = '';
  for (let k = 0; k < body.length; k++) {
    const ch = body[k];
    if (ch === '\\' && body[k + 1] === "'") {
      out += "'";
      k++;
    } else if (ch === '\\' && k + 1 < body.length) {
      out += ch + body[k + 1];
      k++;
    } else if (ch === '"') out += '\\"';
    else out += ch;
  }
  return `"${out}"`;
}

function mask(src: string): { code: string; tokens: Token[] } {
  const tokens: Token[] = [];
  let out = '';
  const push = (text: string) => {
    tokens.push({ text });
    out += `${T_OPEN}${tokens.length - 1}${T_CLOSE}`;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '-' && src[i + 1] === '-') {
      const long = /^--\[(=*)\[/.exec(src.slice(i, i + 24));
      if (long) {
        const closer = `]${long[1]}]`;
        const end = src.indexOf(closer, i + long[0].length);
        const body = src.slice(i + long[0].length, end < 0 ? src.length : end);
        push('/*' + body.replace(/\*\//g, '* /') + '*/');
        i = end < 0 ? src.length : end + closer.length;
      } else {
        let end = src.indexOf('\n', i);
        if (end < 0) end = src.length;
        push('//' + src.slice(i + 2, end).replace(/\r$/, ''));
        i = end;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let body = '';
      while (j < src.length && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\' && j + 1 < src.length) {
          body += src[j] + src[j + 1];
          j += 2;
        } else body += src[j++];
      }
      push(toDoubleQuoted(body, c));
      i = j + 1;
      continue;
    }
    if (c === '[') {
      const m = /^\[(=*)\[/.exec(src.slice(i, i + 24));
      if (m) {
        const closer = `]${m[1]}]`;
        const end = src.indexOf(closer, i + m[0].length);
        const body = src.slice(i + m[0].length, end < 0 ? src.length : end);
        push('"' + body.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n') + '"');
        i = end < 0 ? src.length : end + closer.length;
        continue;
      }
    }
    out += c;
    i++;
  }
  return { code: out, tokens };
}

const unmask = (text: string, tokens: Token[]): string =>
  text.replace(new RegExp(`${T_OPEN}(\\d+)${T_CLOSE}`, 'g'), (_, n) => tokens[Number(n)]?.text ?? '');

/* ------------------------------------------------------------------ */
/* Step 2: split into one statement / block keyword per line             */
/* ------------------------------------------------------------------ */

const depthOf = (s: string): number => {
  let d = 0;
  for (const ch of s) {
    if (ch === '(' || ch === '[' || ch === '{') d++;
    else if (ch === ')' || ch === ']' || ch === '}') d--;
  }
  return d;
};

function structure(code: string): string[] {
  const c = code
    .replace(/\r\n?/g, '\n')
    .replace(/;/g, '\n')
    .replace(/\bthen\b/g, 'then\n')
    .replace(/\bdo\b/g, 'do\n')
    .replace(/\belse\b/g, '\nelse\n')
    .replace(/\belseif\b/g, '\nelseif')
    .replace(/\bend\b/g, '\nend')
    .replace(/\brepeat\b/g, 'repeat\n')
    .replace(/\buntil\b/g, '\nuntil')
    .replace(/(\bfunction\s*\([^)]*\))/g, '$1\n');

  const raw = c.split('\n').map((l) => l.trim()).filter((l) => l !== '');
  const lines: string[] = [];
  let pending = '';
  for (const line of raw) {
    pending = pending ? `${pending} ${line}` : line;
    const opensAnon = /\bfunction\s*\([^)]*\)$/.test(pending);
    const continues = !opensAnon && (depthOf(pending) > 0 || /(\.\.|,|\+|-|\*|\/|=|\band|\bor)$/.test(pending));
    if (!continues) {
      lines.push(pending);
      pending = '';
    }
  }
  if (pending) lines.push(pending);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Step 3: expression translation                                        */
/* ------------------------------------------------------------------ */

function findClosing(s: string, open: number): number {
  let d = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')' && --d === 0) return i;
  }
  return -1;
}

function splitTop(s: string, sep = ','): string[] {
  const parts: string[] = [];
  let d = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[' || ch === '{') d++;
    else if (ch === ')' || ch === ']' || ch === '}') d--;
    if (ch === sep && d === 0) {
      parts.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim() !== '' || parts.length > 0) parts.push(cur.trim());
  return parts;
}

function rewriteCalls(code: string, name: string, fn: (args: string[]) => string): string {
  const re = new RegExp(`(?<![\\w.:])${name.replace(/\./g, '\\.')}\\s*\\(`, 'g');
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    const open = m.index + m[0].length - 1;
    const close = findClosing(code, open);
    if (close < 0) break;
    out += code.slice(last, m.index) + fn(splitTop(code.slice(open + 1, close)));
    last = close + 1;
    re.lastIndex = last;
  }
  return out + code.slice(last);
}

function convertTables(e: string): string {
  let out = e;
  for (let guard = 0; guard < 64; guard++) {
    const m = /\{([^{}]*)\}/.exec(out);
    if (!m) break;
    const inner = m[1].trim();
    let rep: string;
    if (inner === '') rep = '[]';
    else if (/(^|,)\s*[A-Za-z_]\w*\s*=(?!=)/.test(inner)) {
      rep = OBJ_OPEN + inner.replace(/([A-Za-z_]\w*)\s*=(?!=)/g, '$1: ') + OBJ_CLOSE;
    } else rep = `[${inner}]`;
    out = out.slice(0, m.index) + rep + out.slice(m.index + m[0].length);
  }
  return out.split(OBJ_OPEN).join('{').split(OBJ_CLOSE).join('}');
}

function translateExpr(expr: string): string {
  let e = expr;
  e = rewriteCalls(e, 'debugPrint', (a) => `trace(${a.join(', ')})`);
  e = rewriteCalls(e, 'getRandomInt', (a) => `FlxG.random.int(${a.join(', ')})`);
  e = rewriteCalls(e, 'getRandomFloat', (a) => `FlxG.random.float(${a.join(', ')})`);
  e = rewriteCalls(e, 'getRandomBool', (a) => `FlxG.random.bool(${a.join(', ')})`);
  e = rewriteCalls(e, 'getSongPosition', () => 'Conductor.instance.songPosition');
  e = rewriteCalls(e, 'stringStartsWith', (a) => `StringTools.startsWith(${a.join(', ')})`);
  e = rewriteCalls(e, 'stringEndsWith', (a) => `StringTools.endsWith(${a.join(', ')})`);
  e = rewriteCalls(e, 'stringTrim', (a) => `StringTools.trim(${a[0]})`);
  e = rewriteCalls(e, 'stringSplit', (a) => `${a[0]}.split(${a[1]})`);
  e = rewriteCalls(e, 'math.random', (a) =>
    a.length === 0 ? 'FlxG.random.float()' : a.length === 1 ? `FlxG.random.int(1, ${a[0]})` : `FlxG.random.int(${a[0]}, ${a[1]})`,
  );
  e = rewriteCalls(e, 'tostring', (a) => `Std.string(${a[0]})`);
  e = rewriteCalls(e, 'tonumber', (a) => `Std.parseFloat(${a[0]})`);
  e = e
    .replace(/\bmath\.pi\b/g, 'Math.PI')
    .replace(/\bmath\.(floor|ceil|abs|sin|cos|tan|sqrt|max|min|atan2|exp|log|round)\b/g, 'Math.$1')
    .replace(/([\w)\]])\s*:\s*([A-Za-z_]\w*)\s*\(/g, '$1.$2(')
    .replace(/\bnil\b/g, 'null')
    .replace(/~=/g, '!=')
    .replace(/\band\b/g, '&&')
    .replace(/\bor\b/g, '||')
    .replace(/\bnot\b\s*/g, '!')
    .replace(/\s*(?<!\.)\.\.(?!\.)\s*/g, ' + ')
    .replace(/#\s*([A-Za-z_][\w.]*)/g, '$1.length')
    .replace(/\b(lowQuality|shadersEnabled|downscroll|middlescroll|hideHud)\b(?!\s*=[^=])/g, 'false')
    .replace(/\bflashingLights\b(?!\s*=[^=])/g, 'true')
    .replace(/\bscreenWidth\b/g, 'FlxG.width')
    .replace(/\bscreenHeight\b/g, 'FlxG.height')
    .replace(/\bcurSection\b/g, 'Math.floor(curBeat / 4)')
    .replace(/\bFunction_(Stop|Continue|StopLua|StopHScript|StopAll)\b/g, 'null');
  return convertTables(e);
}

/* ------------------------------------------------------------------ */
/* Step 4: hooks - Psych callbacks -> V-Slice script events              */
/* ------------------------------------------------------------------ */

interface Hook {
  name: string;
  header: string;
  pre: string[];
  calls: Array<{ psych: string; args: string }>;
}

const NOTE_PRE = [
  'var _data = event.note.noteData;',
  "var _kind = (_data.kind == null) ? '' : _data.kind;",
];

const HOOKS: Hook[] = [
  { name: 'onCreate', header: 'override function onCreate(event:ScriptEvent):Void', pre: ['super.onCreate(event);', '@guard'], calls: [{ psych: 'onCreate', args: '' }, { psych: 'onCreatePost', args: '' }] },
  { name: 'onUpdate', header: 'override function onUpdate(event:UpdateScriptEvent):Void', pre: ['super.onUpdate(event);', '@guard'], calls: [{ psych: 'onUpdate', args: 'event.elapsed' }, { psych: 'onUpdatePost', args: 'event.elapsed' }] },
  { name: 'onStepHit', header: 'override function onStepHit(event:SongTimeScriptEvent):Void', pre: ['super.onStepHit(event);', '@guard', 'curStep = event.step;'], calls: [{ psych: 'onStepHit', args: '' }] },
  { name: 'onBeatHit', header: 'override function onBeatHit(event:SongTimeScriptEvent):Void', pre: ['super.onBeatHit(event);', '@guard', 'curBeat = event.beat;'], calls: [{ psych: 'onBeatHit', args: '' }] },
  { name: 'onSongStart', header: 'override function onSongStart(event:ScriptEvent):Void', pre: ['super.onSongStart(event);', '@guard'], calls: [{ psych: 'onSongStart', args: '' }] },
  { name: 'onCountdownStart', header: 'override function onCountdownStart(event:CountdownScriptEvent):Void', pre: ['super.onCountdownStart(event);', '@guard'], calls: [{ psych: 'onCountdownStarted', args: '' }] },
  { name: 'onSongEnd', header: 'override function onSongEnd(event:ScriptEvent):Void', pre: ['super.onSongEnd(event);', '@guard'], calls: [{ psych: 'onEndSong', args: '' }] },
  { name: 'onGameOver', header: 'override function onGameOver(event:ScriptEvent):Void', pre: ['super.onGameOver(event);', '@guard'], calls: [{ psych: 'onGameOver', args: '' }] },
  { name: 'onNoteHit', header: 'override function onNoteHit(event:NoteScriptEvent):Void', pre: ['super.onNoteHit(event);', '@guard', ...NOTE_PRE], calls: [{ psych: 'goodNoteHit', args: '0, _data.getDirection(), _kind, false' }, { psych: 'opponentNoteHit', args: '0, _data.getDirection(), _kind, false' }] },
  { name: 'onNoteMiss', header: 'override function onNoteMiss(event:NoteScriptEvent):Void', pre: ['super.onNoteMiss(event);', '@guard', ...NOTE_PRE], calls: [{ psych: 'noteMiss', args: '0, _data.getDirection(), _kind, false' }] },
];

/** Psych callbacks with no V-Slice counterpart. */
const UNMAPPED = ['onEvent', 'onSpawnNote', 'onMoveCamera', 'onRecalculateRating', 'onPause', 'onResume', 'onDestroy', 'onSectionHit', 'onNextDialogue', 'onSkipDialogue', 'onKeyPress', 'onKeyRelease'];
const CALLBACK_NAMES = new Set([...HOOKS.flatMap((h) => h.calls.map((c) => c.psych)), 'onTimerCompleted', 'onTweenCompleted', ...UNMAPPED]);
const KNOWN_GLOBALS = new Set(['curBeat', 'curStep']);

const unsupportedRe = new RegExp(`(?<![\\w.])(${UNSUPPORTED_API.join('|')})\\s*\\(`, 'g');
const shimNames = Object.keys(SHIMS).filter((n) => !n.startsWith('$'));
const shimRe = new RegExp(`(?<![\\w.])(${shimNames.join('|')})\\s*\\(`, 'g');

/* ------------------------------------------------------------------ */
/* Main entry                                                            */
/* ------------------------------------------------------------------ */

interface Block {
  kind: 'func' | 'if' | 'for' | 'while' | 'repeat' | 'do';
  post?: string;
  scope: Set<string>;
}
interface FuncOut {
  name: string;
  params: string;
  lines: string[];
  todo?: string;
}

export function transpileLua(source: string, opts: TranspileOptions): TranspileResult {
  const warnings: string[] = [];
  const unsupported = new Set<string>();
  const usedShims = new Set<string>();
  const callbacks: string[] = [];
  let todoCount = 0;

  const { code, tokens } = mask(source);
  const lines = structure(code);

  // Names of every user-defined function; they are all emitted as `psych_<name>`.
  const userFuncs = new Set<string>();
  for (const m of code.matchAll(/\bfunction\s+([A-Za-z_][\w]*)\s*\(/g)) userFuncs.add(m[1]);
  const renameCalls = (s: string) =>
    userFuncs.size === 0 ? s : s.replace(new RegExp(`(?<![\\w.])(${[...userFuncs].join('|')})\\s*\\(`, 'g'), 'psych_$1(');

  const funcs: FuncOut[] = [];
  const topLevel: string[] = [];
  const fields = new Set<string>();
  const stack: Block[] = [];
  let current: FuncOut | null = null;

  const isDeclared = (name: string) => stack.some((b) => b.scope.has(name)) || fields.has(name) || KNOWN_GLOBALS.has(name);
  /** `delta` -1 dedents `} else {` lines to the level of their `if`. */
  const emit = (s: string, delta = 0) => {
    const level = Math.max(0, stack.length - (current ? 1 : 0) + delta);
    (current ? current.lines : topLevel).push('  '.repeat(level) + s);
  };

  const noteTodo = (text: string) => {
    todoCount++;
    emit(`// TODO: ${text}`);
  };

  /** Translates one statement/expression and records shim use / unsupported calls. */
  const tx = (s: string): string => {
    const out = translateExpr(renameCalls(s));
    for (const m of out.matchAll(shimRe)) usedShims.add(m[1]);
    return out;
  };
  const flagUnsupported = (s: string) => {
    for (const m of s.matchAll(unsupportedRe)) {
      if (!unsupported.has(m[1])) warnings.push(`${opts.sourceName}: ${m[1]}() has no V-Slice equivalent and needs a manual port.`);
      unsupported.add(m[1]);
      noteTodo(`${m[1]}() has no V-Slice equivalent - port this manually.`);
    }
    if (/\bFunction_Stop/.test(s)) noteTodo('Function_Stop (cancel default behaviour) - call event.cancelEvent() in the V-Slice hook if needed.');
  };
  /** Splits a trailing comment placeholder off so ';' lands before it. */
  const withSemicolon = (s: string): string => {
    const m = /^(.*?)((?:\s*\u0001\d+\u0002)*)$/.exec(s);
    const body = (m?.[1] ?? s).trimEnd();
    return body === '' ? s : `${body};${m?.[2] ?? ''}`;
  };
  const declare = (name: string) => {
    if (stack.length > 0) stack[stack.length - 1].scope.add(name);
    else fields.add(name);
  };
  const open = (kind: Block['kind'], post?: string) => stack.push({ kind, post, scope: new Set() });

  const assignIndex = (s: string): number => {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '(' || ch === '[' || ch === '{') d++;
      else if (ch === ')' || ch === ']' || ch === '}') d--;
      else if (ch === '=' && d === 0 && s[i + 1] !== '=' && !'=~<>!'.includes(s[i - 1] ?? '')) return i;
    }
    return -1;
  };

  for (const line of lines) {
    let m: RegExpExecArray | null;

    // comment-only line
    if (/^(\u0001\d+\u0002\s*)+$/.test(line)) {
      emit(unmask(line, tokens));
      continue;
    }

    // named function
    if ((m = /^(?:local\s+)?function\s+([\w.:]+)\s*\((.*)\)\s*$/.exec(line))) {
      const name = m[1].replace(/[.:]/g, '_');
      const params = m[2].trim();
      if (stack.length === 0) {
        const callback = CALLBACK_NAMES.has(name);
        if (callback) callbacks.push(name);
        current = { name: `psych_${name}`, params, lines: [] };
        if (m[1] !== name) current.todo = `"${m[1]}" is a table method; converted to a plain function.`;
        funcs.push(current);
        open('func');
      } else {
        emit(`function psych_${name}(${params}) {`);
        open('func');
      }
      for (const p of params.split(',').map((x) => x.trim()).filter(Boolean)) stack[stack.length - 1].scope.add(p);
      continue;
    }

    // anonymous function opener inside a statement: foo(function(a)
    if ((m = /^(.*)\bfunction\s*\(([^)]*)\)\s*$/.exec(line)) && !/^function\b/.test(line)) {
      emit(`${tx(m[1])}function(${m[2]}) {`);
      open('func');
      for (const p of m[2].split(',').map((x) => x.trim()).filter(Boolean)) stack[stack.length - 1].scope.add(p);
      continue;
    }

    if ((m = /^if\s+(.+?)\s+then$/.exec(line))) {
      flagUnsupported(m[1]);
      emit(`if (${tx(m[1])}) {`);
      open('if');
      continue;
    }
    if ((m = /^elseif\s+(.+?)\s+then$/.exec(line))) {
      if (stack.length > 0) stack[stack.length - 1].scope = new Set();
      emit(`} else if (${tx(m[1])}) {`, -1);
      continue;
    }
    if (line === 'else') {
      if (stack.length > 0) stack[stack.length - 1].scope = new Set();
      emit('} else {', -1);
      continue;
    }

    if ((m = /^end\b(.*)$/.exec(line))) {
      const post = stack[stack.length - 1]?.post;
      if (post) emit(post);
      const block = stack.pop();
      if (stack.length === 0 && current) {
        // The `end` of a top-level function: the assembler writes that closing brace itself.
        current = null;
        continue;
      }
      const tail = unmask(m[1], tokens).trim();
      const closer = block?.kind === 'func' && tail.startsWith(')') ? '}' + tail + ';' : '}' + (tail ? ` ${tail}` : '');
      emit(closer);
      continue;
    }

    if ((m = /^for\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s+do$/.exec(line))) {
      const [start, stop, step] = splitTop(m[2]);
      const v = m[1];
      if (!step || step.trim() === '1') {
        emit(`for (${v} in (${tx(start)})...((${tx(stop)}) + 1)) {`);
        open('for');
      } else {
        const down = step.trim().startsWith('-');
        emit(`var ${v} = ${tx(start)};`);
        emit(`while (${v} ${down ? '>=' : '<='} ${tx(stop)}) {`);
        open('for', `${v} += ${tx(step)};`);
      }
      stack[stack.length - 1].scope.add(v);
      continue;
    }
    if ((m = /^for\s+(.+?)\s+in\s+(.+?)\s+do$/.exec(line))) {
      const vars = m[1].split(',').map((x) => x.trim());
      const iter = /^i?pairs\s*\((.*)\)$/.exec(m[2].trim());
      if (!iter) noteTodo(`Unsupported Lua iterator "${unmask(m[2], tokens)}" - rewrite this loop.`);
      const target = tx(iter ? iter[1] : m[2]);
      if (iter && /^i?pairs/.test(m[2].trim())) emit('// NOTE: Lua tables are 1-based, Haxe arrays are 0-based.');
      emit(vars.length === 1 || vars[0] === '_' ? `for (${vars[vars.length - 1]} in ${target}) {` : `for (${vars[0]} => ${vars[1]} in ${target}) {`);
      open('for');
      vars.forEach((x) => stack[stack.length - 1].scope.add(x));
      continue;
    }
    if ((m = /^while\s+(.+?)\s+do$/.exec(line))) {
      emit(`while (${tx(m[1])}) {`);
      open('while');
      continue;
    }
    if (line === 'repeat') {
      emit('do {');
      open('repeat');
      continue;
    }
    if ((m = /^until\s+(.+)$/.exec(line))) {
      stack.pop();
      emit(`} while (!(${tx(m[1])}));`);
      continue;
    }
    if (line === 'do') {
      emit('{');
      open('do');
      continue;
    }
    if (line === 'break') {
      emit('break;');
      continue;
    }
    if (/^(goto\b|::)/.test(line)) {
      noteTodo(`Lua goto/labels are not supported: ${unmask(line, tokens)}`);
      continue;
    }
    if ((m = /^return\b\s*(.*)$/.exec(line))) {
      flagUnsupported(m[1]);
      const val = tx(m[1]).trim();
      emit(val === '' || val === 'null' ? 'return;' : withSemicolon(`return ${val}`));
      continue;
    }

    // local declarations
    if ((m = /^local\s+(.+)$/.exec(line))) {
      const eq = assignIndex(m[1]);
      const names = (eq < 0 ? m[1] : m[1].slice(0, eq)).split(',').map((x) => x.trim()).filter(Boolean);
      const values = eq < 0 ? [] : splitTop(m[1].slice(eq + 1));
      flagUnsupported(m[1]);
      const topLevelDecl = stack.length === 0;
      names.forEach((name, i) => {
        declare(name);
        const rhs = values[i] !== undefined ? tx(values[i]) : undefined;
        if (topLevelDecl) {
          if (rhs !== undefined) emit(withSemicolon(`${name} = ${rhs}`));
        } else emit(withSemicolon(rhs !== undefined ? `var ${name} = ${rhs}` : `var ${name}`));
      });
      if (values.length > names.length) noteTodo('Extra values in a multiple assignment were dropped.');
      continue;
    }

    // assignments and plain statements
    flagUnsupported(line);
    const eq = assignIndex(line);
    if (eq > 0 && /^[A-Za-z_][\w.\[\]]*\s*$/.test(line.slice(0, eq))) {
      const lhs = line.slice(0, eq).trim();
      if (/^[A-Za-z_]\w*$/.test(lhs) && !isDeclared(lhs) && !lhs.startsWith('psych_')) fields.add(lhs);
      emit(withSemicolon(`${tx(lhs)} = ${tx(line.slice(eq + 1)).trim()}`));
    } else {
      emit(withSemicolon(tx(line)));
    }
  }
  if (stack.length > 0) {
    warnings.push(`${opts.sourceName}: ${stack.length} unclosed block(s) - the Lua file may be malformed. They were closed at the end of the file.`);
    // Close what is still open so that the generated class stays well-formed.
    while (stack.length > 0) {
      const post = stack[stack.length - 1].post;
      if (post) emit(post);
      stack.pop();
      if (stack.length === 0 && current) {
        current = null; // the assembler writes the closing brace of a top-level function itself
        continue;
      }
      emit('}');
    }
  }

  return assemble(opts, { funcs, topLevel, fields, usedShims, callbacks, unsupported, warnings, todoCount, tokens });
}

/* ------------------------------------------------------------------ */
/* Step 5: assemble the .hxc class                                       */
/* ------------------------------------------------------------------ */

interface Parts {
  funcs: FuncOut[];
  topLevel: string[];
  fields: Set<string>;
  usedShims: Set<string>;
  callbacks: string[];
  unsupported: Set<string>;
  warnings: string[];
  todoCount: number;
  tokens: Token[];
}

function assemble(opts: TranspileOptions, p: Parts): TranspileResult {
  const defined = new Set(p.funcs.map((f) => f.name.replace(/^psych_/, '')));
  const body = p.funcs.map((f) => f.lines.join('\n')).join('\n') + '\n' + p.topLevel.join('\n');
  const usesBeat = /\bcurBeat\b/.test(body);
  const usesStep = /\bcurStep\b/.test(body);

  // Which V-Slice hooks do we need?
  const hooks = HOOKS.filter((h) => {
    if (h.calls.some((c) => defined.has(c.psych))) return true;
    if (h.name === 'onCreate') return p.topLevel.length > 0;
    return (h.name === 'onBeatHit' && usesBeat) || (h.name === 'onStepHit' && usesStep);
  });

  const shimKeys = new Set(p.usedShims);
  if (defined.has('onTweenCompleted') || [...shimKeys].some((k) => k.startsWith('doTween'))) shimKeys.add('$tween');
  const shims = resolveShims(shimKeys);
  if (shims.some((s) => s === '$asset')) p.fields.add('MOD_ID');
  p.fields.delete('MOD_ID');

  const imports = new Set<string>(['funkin.play.PlayState', 'funkin.modding.events.ScriptEvent']);
  imports.add(opts.kind === 'module' ? 'funkin.modding.module.Module' : opts.kind === 'song' ? 'funkin.play.song.Song' : 'funkin.play.stage.Stage');
  for (const s of shims) for (const i of SHIMS[s].imports ?? []) imports.add(i);
  if (/\bFlxG\b/.test(body) || shims.length > 0) imports.add('flixel.FlxG');
  if (/\bConductor\b/.test(body)) imports.add(SHIM_IMPORTS.conductor);

  const ind = (text: string, n: number) =>
    text.split('\n').map((l) => (l.trim() === '' ? '' : ' '.repeat(n) + l)).join('\n');
  const out: string[] = [];
  out.push(`// Generated by ${APP_NAME} v${APP_VERSION} from ${opts.sourceName}`);
  out.push('// Review every TODO below: Psych Lua and V-Slice HScript differ, so complex logic needs a manual port.');
  out.push('');
  for (const i of [...imports].sort()) out.push(`import ${i};`);
  out.push('');

  const parent = opts.kind === 'module' ? 'Module' : opts.kind === 'song' ? 'Song' : 'Stage';
  out.push(`class ${opts.className} extends ${parent} {`);
  out.push(`  var MOD_ID:String = ${haxeString(opts.modId)};`);
  if (usesBeat || hooks.some((h) => h.name === 'onBeatHit')) out.push('  var curBeat:Int = 0;');
  if (usesStep || hooks.some((h) => h.name === 'onStepHit')) out.push('  var curStep:Int = 0;');
  for (const f of [...p.fields].sort()) if (f !== 'curBeat' && f !== 'curStep') out.push(`  var ${f}:Dynamic = null;`);
  out.push('');
  out.push('  function new() {');
  out.push(parent === 'Module' ? `    super(${haxeString(opts.superId)}, 1000);` : `    super(${haxeString(opts.superId)});`);
  out.push('  }');
  out.push('');

  if (shims.length > 0) {
    out.push('  // ---- Psych Lua compatibility layer (only the helpers this script needs) ----');
    for (const s of shims) {
      const code = SHIMS[s].code;
      out.push(ind(typeof code === 'string' ? code : code(opts.kind), 2));
      out.push('');
    }
  }
  if (shims.includes('$tween') && !defined.has('onTweenCompleted')) out.push('  function psych_onTweenCompleted(tag:String):Void {}\n');
  if (p.usedShims.has('runTimer') && !defined.has('onTimerCompleted')) out.push('  function psych_onTimerCompleted(tag:String, loops:Int, loopsLeft:Int):Void {}\n');

  if (p.topLevel.length > 0) {
    out.push('  // Code that ran when the Lua file was loaded (outside any function).');
    out.push('  function psych_topLevel():Void {');
    out.push(ind(p.topLevel.join('\n'), 4));
    out.push('  }');
    out.push('');
  }
  for (const f of p.funcs) {
    const base = f.name.replace(/^psych_/, '');
    if (UNMAPPED.includes(base)) out.push(`  // TODO: Psych callback "${base}" has no V-Slice hook; wire it up manually.`);
    if (f.todo) out.push(`  // TODO: ${f.todo}`);
    out.push(`  function ${f.name}(${f.params}) {`);
    out.push(ind(f.lines.join('\n'), 4));
    out.push('  }');
    out.push('');
  }

  const guard = [
    ...(opts.kind === 'module' ? ['if (PlayState.instance == null) return;'] : []),
    ...(opts.songGuard ? [`if (PlayState.instance.currentSong == null || PlayState.instance.currentSong.id != ${haxeString(opts.songGuard)}) return;`] : []),
  ];
  for (const h of hooks) {
    out.push(`  ${h.header} {`);
    for (const line of h.pre) {
      if (line === '@guard') guard.forEach((g) => out.push(`    ${g}`));
      else out.push(`    ${line}`);
    }
    if (h.name === 'onCreate' && p.topLevel.length > 0) out.push('    psych_topLevel();');
    if (h.name === 'onNoteHit' || h.name === 'onNoteMiss') {
      const active = h.calls.filter((c) => defined.has(c.psych));
      active.forEach((c, i) => {
        const cond = c.psych === 'goodNoteHit' ? '_data.getMustHitNote()' : c.psych === 'opponentNoteHit' ? '!_data.getMustHitNote()' : 'true';
        out.push(`    ${i > 0 ? 'else ' : ''}if (${cond}) psych_${c.psych}(${c.args});`);
      });
    } else {
      for (const c of h.calls) if (defined.has(c.psych)) out.push(`    psych_${c.psych}(${c.args});`);
    }
    out.push('  }');
    out.push('');
  }
  out.push('}');

  let code = unmask(out.join('\n'), p.tokens).replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  const warnings = [...p.warnings];
  if (!bracketsBalanced(code)) {
    // Only broken Lua gets here (unterminated strings, stray brackets, ...): say so loudly instead of shipping a silent failure.
    warnings.push(`${opts.sourceName}: the converted script has unbalanced brackets - the Lua file probably contains a syntax error. Fix the Lua source and convert again.`);
    code = code.replace('\n\n', '\n// ERROR: unbalanced brackets - the Lua source probably has a syntax error, so this file will not compile.\n\n');
  }
  return {
    code,
    warnings,
    todoCount: p.todoCount,
    callbacks: p.callbacks,
    unsupportedCalls: [...p.unsupported],
    shims: shims.filter((s) => !s.startsWith('$')),
  };
}
