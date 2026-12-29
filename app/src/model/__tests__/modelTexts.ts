/**
 * Finds every text (string) field of a TypeScript type by reading the type declarations: `.layers[].look.paper.tint`.
 * For fileColours.test.ts. A union of fixed words is no text. A kind of type it does not know is an error, never a gap.
 *
 * Path signs: `.x` field, `[]` entry of a list, `{}` value under a free key.
 */
import { parseSync } from 'vite';

/** The sources, by their path under src (`model/types.ts`). */
const SOURCES = Object.fromEntries(
  Object.entries(import.meta.glob<string>(['../../**/*.{ts,tsx}', '!../../**/__tests__/**', '!../../harness/**'], { query: '?raw', import: 'default', eager: true }))
    .map(([path, text]) => [path.startsWith('../../') ? path.slice(6) : `model/${path.replace(/^\.\.?\//, '')}`, text]),
);

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = any;
interface Scope { file: string; types: Map<string, Node>; imports: Map<string, { from: string; name: string }>; values: Map<string, Node> }
interface Env { scope: Scope; args: Map<string, { node: Node; env: Env }> }

export interface Texts {
  /** Fields that hold any text. */
  texts: Set<string>;
  /** Fields that may be null (of any type). */
  nullable: Set<string>;
  /** Fields whose type says nothing (unknown, any): nobody can tell what is in them. */
  open: Set<string>;
  /** Where the types named in `stop` are used; they are not entered there. */
  places: Map<string, Set<string>>;
}

const scopes = new Map<string, Scope>();

function scopeOf(file: string): Scope {
  const had = scopes.get(file);
  if (had) return had;
  const { program, errors } = parseSync(file, SOURCES[file] ?? '');
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const s: Scope = { file, types: new Map(), imports: new Map(), values: new Map() };
  scopes.set(file, s);
  for (const st of program.body as Node[]) {
    if (st.type === 'ImportDeclaration' || (st.type === 'ExportNamedDeclaration' && st.source)) {
      for (const x of st.specifiers) {
        if (x.type === 'ImportSpecifier') s.imports.set(x.local.name, { from: st.source.value, name: x.imported.name });
        if (x.type === 'ExportSpecifier') s.imports.set(x.exported.name, { from: st.source.value, name: x.local.name });
      }
      continue;
    }
    const d = st.type === 'ExportNamedDeclaration' ? st.declaration : st;
    if (d?.type === 'TSInterfaceDeclaration' || d?.type === 'TSTypeAliasDeclaration') s.types.set(d.id.name, d);
    if (d?.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') s.values.set(v.id.name, v.init);
  }
  return s;
}

function fileOf(from: string, spec: string): string {
  if (!spec.startsWith('.')) throw new Error(`${from}: a model type from the package "${spec}"`);
  const at = from.split('/').slice(0, -1);
  for (const part of spec.split('/')) {
    if (part === '..') at.pop();
    else if (part !== '.') at.push(part);
  }
  const p = at.join('/');
  const f = [`${p}.ts`, `${p}.tsx`, `${p}/index.ts`, p].find((x) => x in SOURCES);
  if (!f) throw new Error(`${from}: cannot find "${spec}"`);
  return f;
}

function find(scope: Scope, name: string): { decl: Node; scope: Scope } | null {
  const decl = scope.types.get(name);
  if (decl) return { decl, scope };
  const imp = scope.imports.get(name);
  return imp ? find(scopeOf(fileOf(scope.file, imp.from)), imp.name) : null;
}

/** `typeof X` of a constant: a number or a word that is always the same. */
function fixedValue(scope: Scope, name: string): boolean {
  const v = scope.values.get(name), imp = scope.imports.get(name);
  if (v) return v.type === 'Literal' || (v.type === 'TSAsExpression' && v.typeAnnotation.typeName?.name === 'const');
  return !!imp && fixedValue(scopeOf(fileOf(scope.file, imp.from)), imp.name);
}

const NO_TEXT = new Set(['TSNumberKeyword', 'TSBooleanKeyword', 'TSNullKeyword', 'TSUndefinedKeyword', 'TSNeverKeyword', 'TSVoidKeyword', 'TSLiteralType', 'TSFunctionType', 'TSMethodSignature']);
/** Things of the browser that JSON cannot hold. */
const NOT_IN_JSON = new Set(['Uint8Array', 'Float32Array', 'Blob', 'ImageData', 'Date']);

export function textsOf(file: string, root: string, stop: readonly string[] = []): Texts {
  const out: Texts = { texts: new Set(), nullable: new Set(), open: new Set(), places: new Map() };

  const keysOf = (n: Node, env: Env): string[] => {
    if (n.type === 'TSLiteralType') return [String(n.literal.value)];
    if (n.type === 'TSUnionType') return n.types.flatMap((x: Node) => keysOf(x, env));
    if (n.type === 'TSTypeReference') {
      const arg = env.args.get(n.typeName.name);
      if (arg) return keysOf(arg.node, arg.env);
      const f = find(env.scope, n.typeName.name);
      if (f?.decl.type === 'TSTypeAliasDeclaration') return keysOf(f.decl.typeAnnotation, { scope: f.scope, args: new Map() });
    }
    return []; // any key
  };

  /** `only` / `without`: fields picked or left out by Pick and Omit. */
  const members = (list: Node[], env: Env, path: string, stack: string[], pass: (k: string) => boolean): void => {
    for (const m of list) {
      if (m.type === 'TSIndexSignature') walk(m.typeAnnotation.typeAnnotation, env, `${path}{}`, stack);
      else if (m.type === 'TSPropertySignature') {
        const k = m.key.name ?? String(m.key.value);
        if (pass(k)) walk(m.typeAnnotation.typeAnnotation, env, `${path}.${k}`, stack);
      } else if (!NO_TEXT.has(m.type)) throw new Error(`${env.scope.file}: member ${m.type} at ${path}`);
    }
  };

  const named = (name: string, params: Node[], env: Env, path: string, stack: string[], pass: (k: string) => boolean): void => {
    const arg = env.args.get(name);
    if (arg) return walk(arg.node, arg.env, path, stack, pass);
    if (stop.includes(name) && name !== root) {
      const at = out.places.get(name) ?? new Set<string>();
      out.places.set(name, at.add(path));
      return;
    }
    const f = find(env.scope, name);
    if (!f) {
      if (NOT_IN_JSON.has(name)) return;
      const inner = (p: string, q = pass) => walk(params[0], env, p, stack, q);
      switch (name) {
        case 'Partial': case 'Required': case 'Readonly': case 'NonNullable': return inner(path);
        case 'Array': case 'ReadonlyArray': return inner(`${path}[]`);
        case 'Exclude': case 'Extract': return inner(path);
        case 'Pick': { const ks = keysOf(params[1], env); if (!ks.length) throw new Error(`${env.scope.file}: cannot tell which fields a Pick takes at ${path}`); return inner(path, (k) => ks.includes(k) && pass(k)); }
        case 'Omit': { const ks = keysOf(params[1], env); return inner(path, (k) => !ks.includes(k) && pass(k)); }
        case 'Record': {
          const ks = keysOf(params[0], env);
          if (!ks.length) return walk(params[1], env, `${path}{}`, stack);
          for (const k of ks) if (pass(k)) walk(params[1], env, `${path}.${k}`, stack);
          return;
        }
        default: throw new Error(`${env.scope.file}: unknown type ${name} at ${path}`);
      }
    }
    const id = `${f.scope.file}#${name}`;
    if (stack.includes(id)) return;
    const args: Env['args'] = new Map();
    (f.decl.typeParameters?.params ?? []).forEach((p: Node, i: number) => {
      const node = params[i] ?? p.default;
      if (node) args.set(p.name.name ?? p.name, { node, env });
    });
    const inside: Env = { scope: f.scope, args };
    const deeper = [...stack, id];
    if (f.decl.type === 'TSTypeAliasDeclaration') return walk(f.decl.typeAnnotation, inside, path, deeper, pass);
    for (const x of f.decl.extends ?? []) named(x.expression.name, x.typeArguments?.params ?? [], inside, path, deeper, pass);
    members(f.decl.body.body, inside, path, deeper, pass);
  };

  const walk = (n: Node, env: Env, path: string, stack: string[], pass: (k: string) => boolean = () => true): void => {
    switch (n.type) {
      case 'TSStringKeyword': case 'TSTemplateLiteralType': out.texts.add(path); return;
      case 'TSUnknownKeyword': case 'TSAnyKeyword': case 'TSObjectKeyword': out.open.add(path); return;
      case 'TSNullKeyword': out.nullable.add(path); return;
      case 'TSUnionType': case 'TSIntersectionType': for (const x of n.types) walk(x, env, path, stack, pass); return;
      case 'TSArrayType': return walk(n.elementType, env, `${path}[]`, stack);
      case 'TSTupleType': for (const x of n.elementTypes) walk(x, env, `${path}[]`, stack); return;
      case 'TSNamedTupleMember': return walk(n.elementType, env, path, stack);
      case 'TSOptionalType': case 'TSRestType': case 'TSParenthesizedType': return walk(n.typeAnnotation, env, path, stack, pass);
      case 'TSTypeOperator': if (n.operator === 'keyof') return; return walk(n.typeAnnotation, env, path, stack, pass);
      case 'TSTypeLiteral': return members(n.members, env, path, stack, pass);
      case 'TSTypeReference': return named(n.typeName.name, n.typeArguments?.params ?? [], env, path, stack, pass);
      case 'TSImportType': return named(n.qualifier.name, n.typeArguments?.params ?? [], { scope: scopeOf(fileOf(env.scope.file, (n.source ?? n.argument?.literal ?? n.argument).value)), args: new Map() }, path, stack, pass);
      case 'TSIndexedAccessType': {
        // (typeof LIST)[number]: the words of a constant list
        if (n.objectType.type === 'TSTypeQuery' || n.objectType.typeAnnotation?.type === 'TSTypeQuery') return;
        const ks = keysOf(n.indexType, env);
        if (!ks.length) throw new Error(`${env.scope.file}: cannot follow a [ ] type at ${path}`);
        const own: Texts = { texts: new Set(), nullable: new Set(), open: new Set(), places: new Map() };
        collect(own, () => walk(n.objectType, env, '', stack, (k) => ks.includes(k)));
        const strip = (p: string) => path + p.replace(/^\.[^.[{]+/, '');
        for (const p of own.texts) out.texts.add(strip(p));
        for (const p of own.nullable) out.nullable.add(strip(p));
        for (const p of own.open) out.open.add(strip(p));
        for (const [t, at] of own.places) for (const p of at) out.places.set(t, (out.places.get(t) ?? new Set<string>()).add(strip(p)));
        return;
      }
      case 'TSTypeQuery': if (!fixedValue(env.scope, n.exprName.name)) throw new Error(`${env.scope.file}: typeof at ${path}`); return;
      default:
        if (!NO_TEXT.has(n.type)) throw new Error(`${env.scope.file}: ${n.type} at ${path}`);
    }
  };

  /** Runs `f` with the results going into `into`. */
  function collect(into: Texts, f: () => void): void {
    const keep = { texts: out.texts, nullable: out.nullable, open: out.open, places: out.places };
    Object.assign(out, into);
    try { f(); } finally { Object.assign(out, keep); }
  }

  named(root, [], { scope: scopeOf(file), args: new Map() }, '', [], () => true);
  return out;
}
