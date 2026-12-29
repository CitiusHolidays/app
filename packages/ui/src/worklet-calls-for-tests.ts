import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { type PluginObj, transformSync, traverse, type types } from '@babel/core';
import * as ts from 'typescript';

/**
 * Finds plain functions run on the UI thread, where they crash the app ("Tried to synchronously call
 * a Remote Function"). Two sources, neither kept by hand: the installed worklets plugin says which
 * functions are worklets, and TypeScript says which function a call reaches, across files. A
 * library's function counts as a worklet when the code it ships says `'worklet'`.
 *
 * Not seen: a function hidden by its type (kept in a table, say), an `easing`, `f.call()`.
 */

type Fn = ts.SignatureDeclaration | ts.ClassLikeDeclaration | ts.VariableDeclaration;
type Files = Record<string, string>;

const PLUGIN = require.resolve('react-native-worklets/plugin');
/** A quick look, so only files that could hold a worklet, or be handed one's place, are gone through. */
const MAY_HOLD_WORKLETS = /worklet|reanimated|gesture-handler|\buse(Animated|Derived|Frame)|\bwith(Timing|Spring|Decay|Repeat)\b/;
/** The ways back to the RN thread: what they are given is a plain function, made there. */
const TO_RN = new Set(['scheduleOnRN', 'runOnJS']);

/**
 * Where the body starts of every function the plugin makes a worklet of. It first marks them all with
 * the directive, then rewrites them. The marks are read and taken off in between, since rewriting is
 * slow; what it only marks later (a whole file of worklets) is read from what it wrote.
 */
function workletBodies(text: string, filename: string) {
  const bodies = new Set<number>();
  function add(body: types.BlockStatement | types.Expression) {
    // `() => value` is now `{ return value; }`: a block with no place of its own.
    const [first] = body.type === 'BlockStatement' ? body.body : [];
    const at = body.loc ?? (first?.type === 'ReturnStatement' ? first.argument?.loc : undefined);
    if (!at) throw new Error(`A worklet with no place in ${filename}`);
    bodies.add(at.start.index);
  }
  const readMarks: PluginObj = {
    pre(file) {
      file.path.traverse({
        BlockStatement({ node }) {
          const others = node.directives.filter(({ value }) => value.value !== 'worklet');
          if (others.length === node.directives.length) return;
          add(node);
          node.directives = others;
        },
      });
    },
    visitor: {},
  };
  const out = transformSync(text, {
    ast: true,
    babelrc: false,
    code: false,
    configFile: false,
    filename,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[PLUGIN, { disableSourceMaps: true }], () => readMarks],
  });
  traverse(out!.ast!, {
    AssignmentExpression({ node: { left }, scope }) {
      if (left.type !== 'MemberExpression' || left.object.type !== 'Identifier') return;
      if (left.property.type !== 'Identifier' || left.property.name !== '__workletHash') return;
      const made = scope.getBinding(left.object.name)?.path.node;
      const init = made?.type === 'VariableDeclarator' ? made.init : undefined;
      if (init?.type !== 'FunctionExpression' && init?.type !== 'ArrowFunctionExpression') throw new Error(`Unknown worklet shape in ${filename}`);
      add(init.body);
    },
  });
  return bodies;
}

function bare(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)
    ? bare(node.expression)
    : node;
}

const bodyOf = (fn: ts.Node) => (ts.isFunctionLike(fn) && 'body' in fn ? (fn.body as ts.ConciseBody | undefined) : undefined);
const isReference = (node: ts.Node) => ts.isIdentifier(node) || ts.isPropertyAccessExpression(node);

/** The sides of `a ? f : g`, `f ?? g`, `f || g` and `a && f` that may be what it comes to. */
function sides(node: ts.Expression): ts.Expression[] {
  if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse];
  if (!ts.isBinaryExpression(node)) return [];
  const { kind } = node.operatorToken;
  if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return [node.right];
  return kind === ts.SyntaxKind.QuestionQuestionToken || kind === ts.SyntaxKind.BarBarToken ? [node.left, node.right] : [];
}

/** Whether `node` names a function written elsewhere, or chooses one: the plugin leaves both as they are. */
const isNamed = (node: ts.Expression) => isReference(node) || sides(node).length > 0;

function within(node: ts.Node, test: (parent: ts.Node) => boolean) {
  for (let at: ts.Node | undefined = node; at; at = at.parent) if (test(at)) return true;
  return false;
}

/** Whether the code behind a library's declaration (`x.d.ts`) has the worklet directive in `name`. */
const shipped = new Map<string, boolean>();
function shipsWorklet(declaration: string, name: string) {
  const key = `${declaration}#${name}`;
  const known = shipped.get(key);
  if (known !== undefined) return known;
  const base = declaration.replace('/lib/typescript/', '/lib/module/').replace(/\.d\.ts$/, '');
  const file = [`${base}.native.js`, `${base}.js`].find((path) => existsSync(path));
  let found = false;
  const visit = (node: ts.Node) => {
    const fn = ts.isVariableDeclaration(node) && node.initializer ? bare(node.initializer) : node;
    const body = 'name' in node && (node.name as ts.Node | undefined)?.getText() === name ? bodyOf(fn) : undefined;
    const first = body && ts.isBlock(body) ? body.statements[0] : undefined;
    // `export let measure; … measure = measureNative;`: the directive is in what it is set to.
    const set = ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && node.left.getText() === name ? node.right : undefined;
    if (first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'worklet') found = true;
    else if (set && ts.isIdentifier(set) && set.text !== name && shipsWorklet(declaration, set.text)) found = true;
    else ts.forEachChild(node, visit);
  };
  if (file) visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true));
  shipped.set(key, found);
  return found;
}

/**
 * Whether a library works with worklets, so the methods of its objects may be called in one. One that
 * only can (an optional peer: expo-router) does not count: its `router.back()` is a plain function.
 */
function knowsWorklets(declaration: string) {
  const [folder] = /^.*\/node_modules\/(@[^/]+\/)?[^/]+/.exec(declaration) ?? [];
  if (!folder) return false;
  const text = readFileSync(join(folder, 'package.json'), 'utf8');
  const { config } = ts.parseConfigFileTextToJson('package.json', text) as { config?: { peerDependenciesMeta?: Record<string, { optional?: boolean }> } };
  return text.includes('react-native-worklets') && !config?.peerDependenciesMeta?.['react-native-worklets']?.optional;
}

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : tsFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * Every plain function run on the UI thread in the apps at `root` and what they import, as
 * "file:line name: why", and how many worklets each folder has. `planted` adds files that are not on
 * disk (path from `root` to text).
 */
export function workletMistakes(root: string, apps: string[], shared: string, planted: Files = {}) {
  const extra = new Map(Object.entries(planted).map(([path, text]) => [join(root, path), text]));
  const parsed = new Map<string, ts.SourceFile | undefined>();
  const mistakes = new Set<string>();
  const read = new Set<string>();
  const worklets: Record<string, number> = Object.fromEntries([...apps, shared].map((folder) => [folder, 0]));
  for (const app of apps) {
    const config = ts.getParsedCommandLineOfConfigFile(join(root, app, 'tsconfig.json'), { noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined })!;
    const host = ts.createCompilerHost(config.options, true);
    const { fileExists, getSourceFile, readFile } = host;
    host.fileExists = (path) => extra.has(path) || fileExists(path);
    host.readFile = (path) => extra.get(path) ?? readFile(path);
    // The apps share most files, libraries' types above all: each is parsed once.
    host.getSourceFile = (path, ...rest) => {
      if (!parsed.has(path)) parsed.set(path, getSourceFile(path, ...rest));
      return parsed.get(path);
    };
    const own = [...extra.keys()].filter((path) => path.startsWith(join(root, app)));
    const names = [...config.fileNames.filter((path) => !/\.test\.tsx?$/.test(path)), ...tsFiles(join(root, shared)), ...own];
    const program = ts.createProgram(names, config.options, host);
    const files = program.getSourceFiles().filter((file) => !file.isDeclarationFile && !file.fileName.includes('/node_modules/') && !read.has(file.fileName));
    scan(program, files, (at, name, why) => {
      const file = at.getSourceFile();
      mistakes.add(`${relative(root, file.fileName)}:${file.getLineAndCharacterOfPosition(at.getStart()).line + 1} ${name}: ${why}`);
    }, ({ fileName }) => {
      const folder = extra.has(fileName) ? undefined : Object.keys(worklets).find((one) => fileName.startsWith(join(root, one, '/')));
      if (folder) worklets[folder]! += 1;
    });
    for (const file of files) read.add(file.fileName);
  }
  return { mistakes: [...mistakes].sort(), worklets };
}

const bodies = new WeakMap<ts.SourceFile, Set<number>>();
function isWorklet(fn: ts.Node) {
  const body = bodyOf(fn);
  if (!body) return false;
  const file = fn.getSourceFile();
  let known = bodies.get(file);
  if (!known) {
    known = MAY_HOLD_WORKLETS.test(file.text) ? workletBodies(file.text, file.fileName) : new Set();
    bodies.set(file, known);
  }
  return known.has((ts.isBlock(body) ? body : bare(body)).getStart());
}

/** Whether the plugin makes a worklet of a function written at this place in a call (`key`: in an object there). */
const slots = new Map<string, boolean>();
function isWorkletSlot(call: ts.CallExpression, index: number, key?: string) {
  const callee = bare(call.expression);
  const text = ts.isIdentifier(callee) ? callee.text : callee.getText();
  const id = `${text}#${index}#${key ?? ''}`;
  let known = slots.get(id);
  if (known === undefined) {
    const before = `${text}(${'0, '.repeat(index)}${key ? `{ ${key}: ` : ''}() => `;
    known = workletBodies(`${before}{}${key ? ' }' : ''});`, 'slot.tsx').has(before.length);
    slots.set(id, known);
  }
  return known;
}

function scan(program: ts.Program, files: ts.SourceFile[], report: (at: ts.Node, name: string, why: string) => void, count: (file: ts.SourceFile) => void) {
  const checker = program.getTypeChecker();

  function fromSymbol(found: ts.Symbol | undefined, seen: Set<ts.Symbol>): Fn[] {
    const symbol = found && found.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(found) : found;
    if (!symbol || seen.has(symbol)) return [];
    seen.add(symbol);
    const declaration = symbol.declarations?.find((one) => bodyOf(one)) ?? symbol.valueDeclaration;
    if (!declaration) return [];
    if (ts.isFunctionDeclaration(declaration) || ts.isMethodDeclaration(declaration) || ts.isClassLike(declaration)) return [declaration];
    if (ts.isVariableDeclaration(declaration)) {
      if (declaration.initializer) return reached(declaration.initializer, seen);
      return declaration.getSourceFile().isDeclarationFile && checker.getTypeAtLocation(declaration).getCallSignatures().length ? [declaration] : [];
    }
    if (ts.isPropertyAssignment(declaration)) return reached(declaration.initializer, seen);
    if (ts.isShorthandPropertyAssignment(declaration)) return fromSymbol(checker.getShorthandAssignmentValueSymbol(declaration), seen);
    if (ts.isBindingElement(declaration)) {
      const name = declaration.propertyName ?? declaration.name;
      return ts.isIdentifier(name) ? fromSymbol(checker.getTypeAtLocation(declaration.parent).getProperty(name.text), seen) : [];
    }
    return [];
  }

  /** The functions `node` may stand for: followed to where they are written, else as its type says. */
  function reached(expression: ts.Expression, seen = new Set<ts.Symbol>()): Fn[] {
    const node = bare(expression);
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return [node];
    const either = sides(node);
    if (either.length) return either.flatMap((side) => reached(side, new Set(seen)));
    const found = isReference(node) ? fromSymbol(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node), seen) : [];
    if (found.length) return found;
    const type = checker.getTypeAtLocation(node);
    return (type.isUnion() ? type.types : [type])
      .filter((part) => !part.getProperty('__workletHash'))
      .flatMap((part) => part.getCallSignatures().map((signature) => signature.declaration))
      .filter((declaration) => declaration !== undefined && !ts.isJSDocSignature(declaration)) as Fn[];
  }

  /** A part of a shared value: an object typed with nothing but methods a `SharedValue` has. */
  function isSharedValuePart(node: ts.Expression) {
    const callee = bare(node);
    if (!ts.isPropertyAccessExpression(callee)) return false;
    const reanimated = program.getSourceFiles().find((file) => file.fileName.endsWith('/react-native-reanimated/lib/typescript/commonTypes.d.ts'));
    const shared = reanimated && checker.getSymbolAtLocation(reanimated)?.exports?.get(ts.escapeLeadingUnderscores('SharedValue'));
    const has = shared && checker.getDeclaredTypeOfSymbol(shared);
    return !!has && checker.getTypeAtLocation(callee.expression).getProperties().every(({ name }) => has.getProperty(name));
  }

  /** Why `fn` cannot run on the UI thread, or nothing when it can. `node` is where it is named. */
  function wrong(fn: Fn, node: ts.Expression): string | undefined {
    const file = fn.getSourceFile();
    if (file.isDeclarationFile) {
      // The language's own, and what the runtime sets up (console, setTimeout).
      if (program.isSourceFileDefaultLibrary(file) || !ts.isExternalModule(file) || within(fn, ts.isModuleBlock)) return undefined;
      const named = ts.isFunctionDeclaration(fn) || ts.isVariableDeclaration(fn) ? fn.name?.getText() : undefined;
      const fine = named ? shipsWorklet(file.fileName, named) : knowsWorklets(file.fileName);
      return fine ? undefined : 'a library function that is not a worklet';
    }
    // Made on the UI thread itself, or handed to a worklet as it runs (then its caller is checked).
    if (within(fn, isWorklet)) return undefined;
    if (bodyOf(fn) || ts.isClassLike(fn)) return 'a plain function, on the UI thread';
    return isSharedValuePart(node) ? undefined : 'known only by its type, which does not say it is a worklet';
  }

  function check(node: ts.Expression, name = node.getText()) {
    const why = reached(node).map((fn) => wrong(fn, node)).find(Boolean);
    if (why) report(node, name, why);
  }

  /** Whether `fn` itself calls its parameter at `index`. */
  function callsParameter(fn: Fn, index: number) {
    const body = bodyOf(fn);
    const name = ts.isFunctionLike(fn) ? fn.parameters[index]?.name : undefined;
    if (!body || !name) return false;
    const symbol = checker.getSymbolAtLocation(name);
    let called = false;
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && checker.getSymbolAtLocation(bare(node.expression)) === symbol) called = true;
      else ts.forEachChild(node, visit);
    };
    visit(body);
    return called;
  }

  function checkCall(call: ts.CallExpression, inWorklet: boolean) {
    const callee = bare(call.expression);
    if (inWorklet) check(callee);
    const handsOver = TO_RN.has(callee.getText());
    call.arguments.forEach((argument, index) => {
      const value = bare(argument);
      if (ts.isObjectLiteralExpression(value)) {
        for (const property of value.properties) {
          if (!ts.isIdentifier(property.name ?? value)) continue;
          const key = property.name!.getText();
          if (ts.isPropertyAssignment(property) && isNamed(bare(property.initializer))) {
            if (isWorkletSlot(call, index, key)) check(property.initializer);
          } else if (ts.isShorthandPropertyAssignment(property)) {
            if (!isWorkletSlot(call, index, key)) continue;
            const why = fromSymbol(checker.getShorthandAssignmentValueSymbol(property), new Set()).map((fn) => wrong(fn, property.name)).find(Boolean);
            if (why) report(property, key, why);
          }
        }
        return;
      }
      if (handsOver) {
        const made = inWorklet && index === 0 && reached(value).some((fn) => bodyOf(fn) && within(fn, isWorklet));
        if (made) report(value, value.getText().split('\n')[0]!, 'made on the UI thread, so the RN thread cannot be handed it');
        return;
      }
      if (!isNamed(value)) return;
      const runsHere = () => inWorklet && reached(callee).some((fn) => fn.getSourceFile().isDeclarationFile || callsParameter(fn, index));
      if (isWorkletSlot(call, index) || runsHere()) check(value);
    });
  }

  function visit(node: ts.Node, inWorklet: boolean) {
    const here = inWorklet || isWorklet(node);
    if (isWorklet(node)) count(node.getSourceFile());
    if (ts.isCallExpression(node)) checkCall(node, here);
    else if (here && ts.isNewExpression(node)) check(node.expression);
    ts.forEachChild(node, (child) => visit(child, here));
  }
  for (const file of files) if (MAY_HOLD_WORKLETS.test(file.text)) visit(file, false);
}
