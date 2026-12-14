import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const SURFACE_SPEC = 'e2e/uat-all-routes-surface.spec.ts';
const WAIT_TIMEOUT_ALLOWLIST = new Set([
  'e2e/pos-rapid-guards.spec.ts',
  'e2e/pos-handheld-payment.spec.ts',
  'e2e/pos-sale-integrity.spec.ts',
]);
const FORBIDDEN_TEST_MODIFIERS = new Set(['only', 'skip', 'fixme', 'fail']);
const HOOK_METHODS = new Set(['beforeAll', 'beforeEach', 'afterEach', 'afterAll']);
const FULL_ARRAY_ITER_METHODS = new Set(['forEach', 'map', 'flatMap', 'filter']);
const MUTATING_ARRAY_METHODS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'fill', 'copyWithin', 'reverse', 'sort']);
const MUTATING_OBJ_GLOBALS = new Set(['assign', 'defineProperty', 'defineProperties', 'set', 'deleteProperty']);
const SURFACE_NARROWING_METHODS = new Set(['slice', 'splice', 'pop', 'shift', 'find', 'findLast', 'at', 'reduce', 'reduceRight']);
const ALLOWED_PROCESS_SCALARS = new Set(['platform', 'arch', 'version', 'versions', 'pid', 'ppid', 'cwd', 'execPath', 'argv']);

const NO_FLOW = Object.freeze({ flow: 'none', breakLabels: new Set(), contLabels: new Set() });

function unwrapExpr(node) {
  let cur = node;

  while (
    cur
    && (ts.isAsExpression(cur)
      || ts.isSatisfiesExpression(cur)
      || ts.isParenthesizedExpression(cur)
      || ts.isTypeAssertionExpression(cur)
      || ts.isNonNullExpression(cur))
  ) {
    cur = cur.expression;
  }

  return cur;
}

function propNameText(name, constMap) {
  if (!name) {
    return null;
  }

  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text;
  }

  if (constMap && ts.isComputedPropertyName(name)) {
    return resolveStaticString(name.expression, constMap);
  }

  return null;
}

function resolveStaticString(node, constMap, seen = new Set()) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return null;
  }

  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text;
  }

  if (ts.isIdentifier(expr) && constMap && constMap.has(expr.text) && !seen.has(expr.text)) {
    seen.add(expr.text);

    return resolveStaticString(constMap.get(expr.text), constMap, seen);
  }

  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = resolveStaticString(expr.left, constMap, new Set(seen));
    const right = resolveStaticString(expr.right, constMap, new Set(seen));

    return left !== null && right !== null ? left + right : null;
  }

  if (constMap && (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr))) {
    const obj = resolveObjectExpr(expr.expression, constMap, new Set(seen));

    if (obj) {
      const key = ts.isPropertyAccessExpression(expr)
        ? expr.name.text
        : (expr.argumentExpression ? resolveStaticString(expr.argumentExpression, constMap, new Set(seen)) : null);

      if (key !== null) {
        const tmpErrs = [];
        const props = resolveObjectProps(obj, constMap, tmpErrs, '', new Set(seen));

        if (tmpErrs.length === 0 && props.has(key)) {
          return resolveStaticString(props.get(key), constMap, new Set(seen));
        }
      }
    }

    const arr = resolveArrayExpr(expr.expression, constMap, new Set(seen));

    if (arr && ts.isElementAccessExpression(expr) && expr.argumentExpression) {
      const idxExpr = unwrapExpr(expr.argumentExpression);

      if (idxExpr && ts.isNumericLiteral(idxExpr)) {
        const tmpErrs = [];
        const elems = resolveArrayElements(arr, constMap, tmpErrs, '', new Set(seen));
        const idx = Number(idxExpr.text);

        if (tmpErrs.length === 0 && Number.isInteger(idx) && idx >= 0 && idx < elems.length) {
          return resolveStaticString(elems[idx], constMap, new Set(seen));
        }
      }
    }
  }

  return null;
}

function staticPropKey(node, constStrings = null) {
  const cur = unwrapExpr(node);

  if (!cur) {
    return null;
  }

  if (ts.isPropertyAccessExpression(cur)) {
    return cur.name.text;
  }

  if (ts.isElementAccessExpression(cur) && cur.argumentExpression) {
    const arg = unwrapExpr(cur.argumentExpression);

    if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg) || ts.isNumericLiteral(arg))) {
      return arg.text;
    }

    if (constStrings && arg) {
      const resolved = resolveStaticString(arg, constStrings);

      if (resolved !== null) {
        return resolved;
      }
    }
  }

  return null;
}

function staticMemberChain(expr, constStrings = null) {
  const parts = [];
  let cur = unwrapExpr(expr);

  while (cur && (ts.isPropertyAccessExpression(cur) || ts.isElementAccessExpression(cur))) {
    const prop = staticPropKey(cur, constStrings);

    if (prop === null) {
      return null;
    }

    parts.unshift(prop);
    cur = unwrapExpr(cur.expression);
  }

  if (cur && ts.isIdentifier(cur)) {
    parts.unshift(cur.text);

    return parts;
  }

  return null;
}

function addBindingNames(nameNode, targetSet) {
  if (!nameNode) {
    return;
  }

  if (ts.isIdentifier(nameNode)) {
    targetSet.add(nameNode.text);

    return;
  }

  if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) {
    for (const el of nameNode.elements) {
      if (ts.isBindingElement(el)) {
        addBindingNames(el.name, targetSet);
      }
    }
  }
}

function collectAssignTargetIds(node, out = []) {
  const cur = unwrapExpr(node);

  if (!cur) {
    return out;
  }

  if (ts.isIdentifier(cur)) {
    out.push(cur);

    return out;
  }

  if (ts.isArrayLiteralExpression(cur)) {
    for (const el of cur.elements) {
      collectAssignTargetIds(ts.isSpreadElement(el) ? el.expression : el, out);
    }

    return out;
  }

  if (ts.isObjectLiteralExpression(cur)) {
    for (const prop of cur.properties) {
      if (ts.isShorthandPropertyAssignment(prop)) {
        out.push(prop.name);
      } else if (ts.isPropertyAssignment(prop)) {
        collectAssignTargetIds(prop.initializer, out);
      } else if (ts.isSpreadAssignment(prop)) {
        collectAssignTargetIds(prop.expression, out);
      }
    }

    return out;
  }

  if (ts.isBinaryExpression(cur) && cur.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    collectAssignTargetIds(cur.left, out);
  }

  return out;
}

function collectPureConstMap(sourceFile) {
  const tainted = collectTaintedNames(sourceFile);
  const map = new Map();

  for (const stmt of sourceFile.statements) {
    if (ts.isVariableStatement(stmt) && Boolean(stmt.declarationList.flags & ts.NodeFlags.Const)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer && !tainted.has(decl.name.text)) {
          map.set(decl.name.text, decl.initializer);
        }
      }
    }
  }

  return map;
}

function resolveObjectExpr(node, constMap, seen = new Set()) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return null;
  }

  if (ts.isObjectLiteralExpression(expr)) {
    return expr;
  }

  if (ts.isIdentifier(expr) && constMap.has(expr.text) && !seen.has(expr.text)) {
    seen.add(expr.text);

    return resolveObjectExpr(constMap.get(expr.text), constMap, seen);
  }

  if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
    const parentObj = resolveObjectExpr(expr.expression, constMap, new Set(seen));

    if (parentObj) {
      const key = ts.isPropertyAccessExpression(expr)
        ? expr.name.text
        : (expr.argumentExpression ? resolveStaticString(expr.argumentExpression, constMap, new Set(seen)) : null);

      if (key !== null) {
        const tmpErrs = [];
        const props = resolveObjectProps(parentObj, constMap, tmpErrs, '', new Set(seen));

        if (tmpErrs.length === 0 && props.has(key)) {
          return resolveObjectExpr(props.get(key), constMap, new Set(seen));
        }
      }
    }
  }

  return null;
}

function resolveArrayExpr(node, constMap, seen = new Set()) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return null;
  }

  if (ts.isArrayLiteralExpression(expr)) {
    return expr;
  }

  if (ts.isIdentifier(expr) && constMap.has(expr.text) && !seen.has(expr.text)) {
    seen.add(expr.text);

    return resolveArrayExpr(constMap.get(expr.text), constMap, seen);
  }

  if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
    const parentObj = resolveObjectExpr(expr.expression, constMap, new Set(seen));

    if (parentObj) {
      const key = ts.isPropertyAccessExpression(expr)
        ? expr.name.text
        : (expr.argumentExpression ? resolveStaticString(expr.argumentExpression, constMap, new Set(seen)) : null);

      if (key !== null) {
        const tmpErrs = [];
        const props = resolveObjectProps(parentObj, constMap, tmpErrs, '', new Set(seen));

        if (tmpErrs.length === 0 && props.has(key)) {
          return resolveArrayExpr(props.get(key), constMap, new Set(seen));
        }
      }
    }

    const parentArr = resolveArrayExpr(expr.expression, constMap, new Set(seen));

    if (parentArr && ts.isElementAccessExpression(expr) && expr.argumentExpression) {
      const idxExpr = unwrapExpr(expr.argumentExpression);

      if (idxExpr && ts.isNumericLiteral(idxExpr)) {
        const tmpErrs = [];
        const elems = resolveArrayElements(parentArr, constMap, tmpErrs, '', new Set(seen));
        const idx = Number(idxExpr.text);

        if (tmpErrs.length === 0 && Number.isInteger(idx) && idx >= 0 && idx < elems.length) {
          return resolveArrayExpr(elems[idx], constMap, new Set(seen));
        }
      }
    }
  }

  return null;
}

function resolveObjectProps(objNode, constMap, errors, label, seen = new Set()) {
  const props = new Map();

  for (const prop of objNode.properties) {
    if (ts.isSpreadAssignment(prop)) {
      const spreadObj = resolveObjectExpr(prop.expression, constMap, new Set(seen));

      if (!spreadObj) {
        errors.push(`${label}: unresolvable object spread in static configuration`);
        continue;
      }

      for (const [k, v] of resolveObjectProps(spreadObj, constMap, errors, label, new Set(seen)).entries()) {
        props.set(k, v);
      }
    } else if (ts.isPropertyAssignment(prop)) {
      const key = propNameText(prop.name, constMap);

      if (key === null) {
        errors.push(`${label}: unresolvable computed property key`);
        continue;
      }

      props.set(key, prop.initializer);
    } else if (ts.isShorthandPropertyAssignment(prop)) {
      props.set(prop.name.text, prop.name);
    } else {
      errors.push(`${label}: unsupported object member in static configuration`);
    }
  }

  return props;
}

function resolveArrayElements(arrNode, constMap, errors, label, seen = new Set()) {
  const elements = [];

  for (const el of arrNode.elements) {
    if (ts.isSpreadElement(el)) {
      const spreadArr = resolveArrayExpr(el.expression, constMap, new Set(seen));

      if (!spreadArr) {
        errors.push(`${label}: unresolvable array spread`);
        continue;
      }

      elements.push(...resolveArrayElements(spreadArr, constMap, errors, label, new Set(seen)));
    } else {
      elements.push(el);
    }
  }

  return elements;
}

function extractSectionPaths(content, errors) {
  const sf = ts.createSourceFile('section-paths.ts', content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const constMap = collectPureConstMap(sf);
  const sectionInit = constMap.get('SECTION_PATHS');

  if (!sectionInit) {
    errors.push('apps/web/src/app/section-paths.ts: could not locate SECTION_PATHS');

    return [];
  }

  const obj = resolveObjectExpr(sectionInit, constMap);

  if (!obj) {
    errors.push('apps/web/src/app/section-paths.ts: SECTION_PATHS must resolve to an object literal');

    return [];
  }

  const props = resolveObjectProps(obj, constMap, errors, 'apps/web/src/app/section-paths.ts');
  const routes = [];

  for (const [key, valNode] of props.entries()) {
    const val = resolveStaticString(valNode, constMap);

    if (val === null) {
      errors.push(`apps/web/src/app/section-paths.ts: non-literal path for section '${key}'`);
    } else {
      routes.push([key, val]);
    }
  }

  return routes;
}

function extractSettingsTabs(content, errors) {
  const sf = ts.createSourceFile('settings-nav.ts', content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const constMap = collectPureConstMap(sf);
  const navInit = constMap.get('SETTINGS_NAV_GROUPS');

  if (!navInit) {
    errors.push('apps/web/src/app/settings-nav.ts: could not locate SETTINGS_NAV_GROUPS');

    return [];
  }

  const groupsArr = resolveArrayExpr(navInit, constMap);

  if (!groupsArr) {
    errors.push('apps/web/src/app/settings-nav.ts: SETTINGS_NAV_GROUPS must resolve to a static array');

    return [];
  }

  const label = 'apps/web/src/app/settings-nav.ts';
  const tabs = [];
  const groupNodes = resolveArrayElements(groupsArr, constMap, errors, label);

  for (const groupNode of groupNodes) {
    const groupObj = resolveObjectExpr(groupNode, constMap);

    if (!groupObj) {
      errors.push(`${label}: unresolvable group entry in SETTINGS_NAV_GROUPS`);
      continue;
    }

    const groupProps = resolveObjectProps(groupObj, constMap, errors, label);
    const linksInit = groupProps.get('links');

    if (!linksInit) {
      continue;
    }

    const linksArr = resolveArrayExpr(linksInit, constMap);

    if (!linksArr) {
      errors.push(`${label}: group.links must resolve to a static array`);
      continue;
    }

    for (const linkNode of resolveArrayElements(linksArr, constMap, errors, label)) {
      const expr = unwrapExpr(linkNode);

      if (expr && ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
        if (expr.expression.text === 'tab') {
          const id = resolveStaticString(expr.arguments[0], constMap);

          if (id === null) {
            errors.push(`${label}: non-literal Settings tab id in tab() call`);
          } else {
            tabs.push(id);
          }

          continue;
        }

        if (expr.expression.text === 'link') {
          const sec = resolveStaticString(expr.arguments[0], constMap);

          if (sec === null) {
            errors.push(`${label}: non-literal section in link() call`);
          } else if (sec === 'settings') {
            errors.push(`${label}: link('settings', ...) must use tab() with explicit settingsTab id`);
          }

          continue;
        }
      }

      const linkObj = resolveObjectExpr(linkNode, constMap);

      if (!linkObj) {
        errors.push(`${label}: unresolvable link entry in SETTINGS_NAV_GROUPS`);
        continue;
      }

      const linkProps = resolveObjectProps(linkObj, constMap, errors, label);

      if (!linkProps.has('section')) {
        errors.push(`${label}: link object missing static 'section' property`);
        continue;
      }

      const section = resolveStaticString(linkProps.get('section'), constMap);

      if (section === null) {
        errors.push(`${label}: non-literal 'section' in link object`);
        continue;
      }

      if (section === 'settings') {
        const id = resolveStaticString(linkProps.get('id'), constMap);

        if (id === null) {
          errors.push(`${label}: non-literal Settings tab id in link object`);
        } else {
          tabs.push(id);
        }
      }
    }
  }

  return tabs;
}

function isProcessEnvExpr(node) {
  const chain = staticMemberChain(node);

  return Boolean(chain && chain.length === 2 && chain[0] === 'process' && chain[1] === 'env');
}

function isProcessEnvCi(node) {
  const chain = staticMemberChain(node);

  return Boolean(chain && chain.length === 3 && chain[0] === 'process' && chain[1] === 'env' && chain[2] === 'CI');
}

function isEffectiveForbidOnly(node) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return false;
  }

  if (expr.kind === ts.SyntaxKind.TrueKeyword) {
    return true;
  }

  if (
    ts.isCallExpression(expr)
    && ts.isIdentifier(expr.expression)
    && expr.expression.text === 'Boolean'
    && expr.arguments.length === 1
    && isProcessEnvCi(expr.arguments[0])
  ) {
    return true;
  }

  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = unwrapExpr(expr.operand);

    if (inner && ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.ExclamationToken) {
      return isProcessEnvCi(inner.operand);
    }
  }

  return false;
}

function isFullSpecTestMatch(node, constMap) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return false;
  }

  if (ts.isIdentifier(expr) && constMap.has(expr.text)) {
    return isFullSpecTestMatch(constMap.get(expr.text), constMap);
  }

  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text === '**/*.spec.ts' || expr.text === '*.spec.ts';
  }

  if (ts.isArrayLiteralExpression(expr)) {
    return expr.elements.some(el => isFullSpecTestMatch(el, constMap));
  }

  return false;
}

function isAllowedConfigExpr(node, allowedConsts, allowedProcessScalars, resolvePgTargetImported, allowDefineConfig) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return false;
  }

  if (
    expr.kind === ts.SyntaxKind.TrueKeyword
    || expr.kind === ts.SyntaxKind.FalseKeyword
    || expr.kind === ts.SyntaxKind.NullKeyword
    || expr.kind === ts.SyntaxKind.UndefinedKeyword
    || ts.isStringLiteral(expr)
    || ts.isNoSubstitutionTemplateLiteral(expr)
    || ts.isNumericLiteral(expr)
    || ts.isRegularExpressionLiteral(expr)
  ) {
    return true;
  }

  if (ts.isTemplateExpression(expr)) {
    return expr.templateSpans.every(span => isAllowedConfigExpr(span.expression, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false));
  }

  if (ts.isIdentifier(expr)) {
    return expr.text === 'undefined' || allowedConsts.has(expr.text) || allowedProcessScalars.has(expr.text);
  }

  if (ts.isPrefixUnaryExpression(expr)) {
    if (expr.operator === ts.SyntaxKind.PlusPlusToken || expr.operator === ts.SyntaxKind.MinusMinusToken) {
      return false;
    }

    return isAllowedConfigExpr(expr.operand, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
  }

  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind;

    if (op >= ts.SyntaxKind.FirstAssignment && op <= ts.SyntaxKind.LastAssignment) {
      return false;
    }

    return isAllowedConfigExpr(expr.left, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false)
      && isAllowedConfigExpr(expr.right, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
  }

  if (ts.isConditionalExpression(expr)) {
    return isAllowedConfigExpr(expr.condition, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false)
      && isAllowedConfigExpr(expr.whenTrue, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false)
      && isAllowedConfigExpr(expr.whenFalse, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
  }

  if (ts.isObjectLiteralExpression(expr)) {
    return expr.properties.every(prop => {
      if (ts.isSpreadAssignment(prop)) {
        return isAllowedConfigExpr(prop.expression, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
      }

      if (ts.isPropertyAssignment(prop)) {
        if (ts.isComputedPropertyName(prop.name) && !isAllowedConfigExpr(prop.name.expression, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false)) {
          return false;
        }

        return isAllowedConfigExpr(prop.initializer, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
      }

      if (ts.isShorthandPropertyAssignment(prop)) {
        return allowedConsts.has(prop.name.text) || allowedProcessScalars.has(prop.name.text);
      }

      return false;
    });
  }

  if (ts.isArrayLiteralExpression(expr)) {
    return expr.elements.every(el => isAllowedConfigExpr(
      ts.isSpreadElement(el) ? el.expression : el,
      allowedConsts,
      allowedProcessScalars,
      resolvePgTargetImported,
      false,
    ));
  }

  if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
    const chain = staticMemberChain(expr);

    if (chain && chain[0] === 'process') {
      if (chain.length === 2 && chain[1] === 'env') {
        return false;
      }

      if (chain.length === 2) {
        return ALLOWED_PROCESS_SCALARS.has(chain[1]);
      }

      return chain.length === 3 && chain[1] === 'env';
    }

    const baseOk = isAllowedConfigExpr(expr.expression, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);

    if (!baseOk) {
      return false;
    }

    return ts.isPropertyAccessExpression(expr)
      || isAllowedConfigExpr(expr.argumentExpression, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
  }

  if (ts.isCallExpression(expr)) {
    const callee = unwrapExpr(expr.expression);
    const chain = staticMemberChain(callee);

    if (chain && chain.length === 2 && chain[0] === 'process' && chain[1] === 'cwd' && expr.arguments.length === 0) {
      return true;
    }

    if (callee && ts.isIdentifier(callee)) {
      if (callee.text === 'Boolean' || callee.text === 'Number' || callee.text === 'String') {
        return expr.arguments.length === 1
          && isAllowedConfigExpr(expr.arguments[0], allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
      }

      if (allowDefineConfig && callee.text === 'defineConfig') {
        return expr.arguments.every(arg => isAllowedConfigExpr(arg, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false));
      }

      if (resolvePgTargetImported && callee.text === 'resolvePgTarget' && expr.arguments.length >= 1 && expr.arguments.length <= 2) {
        if (!isProcessEnvExpr(expr.arguments[0])) {
          return false;
        }

        return expr.arguments.length === 1
          || isAllowedConfigExpr(expr.arguments[1], allowedConsts, allowedProcessScalars, resolvePgTargetImported, false);
      }
    }

    return false;
  }

  return false;
}

function checkPlaywrightConfig(root, errors) {
  const configPath = join(root, 'playwright.config.ts');

  if (!existsSync(configPath)) {
    errors.push('playwright.config.ts: missing Playwright configuration');

    return;
  }

  const sf = ts.createSourceFile('playwright.config.ts', readFileSync(configPath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const constMap = new Map();
  const allowedConsts = new Set();
  const pgTargetConsts = new Set();
  const allowedProcessScalars = new Set();
  let resolvePgTargetImported = false;
  let envE2ePortMutated = false;
  let exportStmt = null;

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt)) {
      if (!stmt.importClause || !ts.isStringLiteral(stmt.moduleSpecifier)) {
        errors.push('playwright.config.ts: only static named/default imports are allowed');

        return;
      }

      const mod = stmt.moduleSpecifier.text;
      const importedNames = new Set();

      if (stmt.importClause.name) {
        importedNames.add(stmt.importClause.name.text);
      }

      if (stmt.importClause.namedBindings) {
        if (ts.isNamespaceImport(stmt.importClause.namedBindings)) {
          errors.push('playwright.config.ts: forbids namespace imports in declarative config');

          return;
        }

        for (const el of stmt.importClause.namedBindings.elements) {
          importedNames.add(el.name.text);

          if (mod === 'process' || mod === 'node:process') {
            const orig = el.propertyName ? el.propertyName.text : el.name.text;

            if (!ALLOWED_PROCESS_SCALARS.has(orig)) {
              errors.push('playwright.config.ts: forbids mutating process.env.CI or aliasing process.env');

              return;
            }

            allowedProcessScalars.add(el.name.text);
          }
        }
      }

      if (mod === 'process' || mod === 'node:process') {
        if (stmt.importClause.name && stmt.importClause.name.text !== 'process') {
          errors.push('playwright.config.ts: forbids mutating process.env.CI or aliasing process.env');

          return;
        }
      } else if (importedNames.has('process')) {
        errors.push('playwright.config.ts: forbids mutating process.env.CI or aliasing process.env');

        return;
      }

      if (importedNames.has('defineConfig') && mod !== '@playwright/test') {
        errors.push('playwright.config.ts: defineConfig must be imported from @playwright/test');

        return;
      }

      if (importedNames.has('Boolean')) {
        errors.push('playwright.config.ts: forbids shadowing defineConfig or Boolean');

        return;
      }

      if (importedNames.has('resolvePgTarget')) {
        if (mod !== './e2e/run-e2e-pg.mjs') {
          errors.push('playwright.config.ts: forbids mutating process.env.CI or aliasing process.env');

          return;
        }

        resolvePgTargetImported = true;
      }

      continue;
    }

    if (ts.isVariableStatement(stmt)) {
      const isConst = Boolean(stmt.declarationList.flags & ts.NodeFlags.Const);

      for (const decl of stmt.declarationList.declarations) {
        const names = new Set();

        addBindingNames(decl.name, names);

        if (names.has('defineConfig') || names.has('Boolean')) {
          errors.push('playwright.config.ts: forbids shadowing defineConfig or Boolean');

          return;
        }

        if (names.has('process') || names.has('resolvePgTarget')) {
          errors.push('playwright.config.ts: forbids mutating process.env.CI or aliasing process.env');

          return;
        }

        if (!isConst || !ts.isIdentifier(decl.name) || !decl.initializer) {
          errors.push('playwright.config.ts: forbids mutable or destructured config bindings');

          return;
        }

        if (!isAllowedConfigExpr(decl.initializer, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false)) {
          errors.push('playwright.config.ts: forbids mutating or aliasing config bindings or process.env');

          return;
        }

        constMap.set(decl.name.text, decl.initializer);
        allowedConsts.add(decl.name.text);

        const uInit = unwrapExpr(decl.initializer);

        if (
          resolvePgTargetImported
          && uInit
          && ts.isCallExpression(uInit)
          && ts.isIdentifier(unwrapExpr(uInit.expression))
          && unwrapExpr(uInit.expression).text === 'resolvePgTarget'
        ) {
          pgTargetConsts.add(decl.name.text);
        } else if (uInit && ts.isIdentifier(uInit) && pgTargetConsts.has(uInit.text)) {
          pgTargetConsts.add(decl.name.text);
        }
      }

      continue;
    }

    if (ts.isExpressionStatement(stmt)) {
      const expr = unwrapExpr(stmt.expression);
      const isStaticE2eWrite = Boolean(
        expr
        && ts.isBinaryExpression(expr)
        && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken
        && ts.isPropertyAccessExpression(unwrapExpr(expr.left))
        && isProcessEnvExpr(unwrapExpr(expr.left).expression)
        && /^E2E_[A-Z0-9_]+$/.test(unwrapExpr(expr.left).name.text)
        && isAllowedConfigExpr(expr.right, allowedConsts, allowedProcessScalars, resolvePgTargetImported, false),
      );

      if (!isStaticE2eWrite) {
        errors.push('playwright.config.ts: forbids mutating process.env.CI or config bindings');

        return;
      }

      if (unwrapExpr(expr.left).name.text === 'E2E_PORT') {
        const rhsChain = staticMemberChain(expr.right);

        if (!rhsChain || rhsChain.length !== 2 || !pgTargetConsts.has(rhsChain[0]) || rhsChain[1] !== 'e2ePort') {
          envE2ePortMutated = true;
          errors.push('playwright.config.ts: process.env.E2E_PORT must derive from resolvePgTarget()');
        }
      }

      continue;
    }

    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      if (!isAllowedConfigExpr(stmt.expression, allowedConsts, allowedProcessScalars, resolvePgTargetImported, true)) {
        errors.push('playwright.config.ts: forbids mutating or aliasing config bindings');

        return;
      }

      exportStmt = stmt;
      continue;
    }

    if (ts.isFunctionDeclaration(stmt) && stmt.name && (stmt.name.text === 'defineConfig' || stmt.name.text === 'Boolean')) {
      errors.push('playwright.config.ts: forbids shadowing defineConfig or Boolean');

      return;
    }

    errors.push('playwright.config.ts: forbids non-declarative statements (functions, loops, or mutations)');

    return;
  }

  if (!exportStmt) {
    errors.push('playwright.config.ts: missing default export');

    return;
  }

  const exported = unwrapExpr(exportStmt.expression);
  const configArgs = exported
    && ts.isCallExpression(exported)
    && ts.isIdentifier(exported.expression)
    && exported.expression.text === 'defineConfig'
    ? exported.arguments
    : [exported];

  if (configArgs.length === 0) {
    errors.push('playwright.config.ts: defineConfig() requires a static config object');

    return;
  }

  const props = new Map();
  let mergedProjects = [];

  for (let argIdx = 0; argIdx < configArgs.length; argIdx += 1) {
    const obj = resolveObjectExpr(configArgs[argIdx], constMap);

    if (!obj) {
      errors.push('playwright.config.ts: every exported config argument must be a static config object');

      return;
    }

    const argProps = resolveObjectProps(obj, constMap, errors, 'playwright.config.ts');
    let argHasProjects = false;
    const argProjects = [];

    for (const [k, v] of argProps.entries()) {
      if (k === 'projects') {
        argHasProjects = true;

        const projectsArr = resolveArrayExpr(v, constMap);

        if (!projectsArr) {
          errors.push('playwright.config.ts: projects must be a static array literal');
          continue;
        }

        for (const el of resolveArrayElements(projectsArr, constMap, errors, 'playwright.config.ts')) {
          const projObj = resolveObjectExpr(el, constMap);

          if (!projObj) {
            errors.push('playwright.config.ts: every project entry must resolve to a static object');
            continue;
          }

          const projProps = resolveObjectProps(projObj, constMap, errors, 'playwright.config.ts');
          let projName;

          if (projProps.has('name')) {
            const resolvedName = resolveStaticString(projProps.get('name'), constMap);

            if (resolvedName === null) {
              errors.push('playwright.config.ts: project name must be a static string');
              projName = Symbol('unresolved-project-name');
            } else {
              projName = resolvedName;
            }
          }

          argProjects.push({ name: projName, props: projProps });
        }
      } else {
        props.set(k, v);
      }
    }

    if (argIdx === 0) {
      mergedProjects = argProjects;
    } else if (argHasProjects) {
      const projectOverrides = new Map();

      for (const project of argProjects) {
        projectOverrides.set(project.name, project);
      }

      const nextProjects = [];

      for (const project of mergedProjects) {
        const override = projectOverrides.get(project.name);

        if (override) {
          const mergedProps = new Map(project.props);

          for (const [pk, pv] of override.props.entries()) {
            mergedProps.set(pk, pv);
          }

          nextProjects.push({ name: project.name, props: mergedProps });
          projectOverrides.delete(project.name);
        } else {
          nextProjects.push(project);
        }
      }

      nextProjects.push(...projectOverrides.values());
      mergedProjects = nextProjects;
    }
  }

  if (!isEffectiveForbidOnly(props.get('forbidOnly'))) {
    errors.push('playwright.config.ts: forbidOnly must be enabled (true, Boolean(process.env.CI), or !!process.env.CI)');
  }

  if (!isEffectiveForbidOnly(props.get('failOnFlakyTests'))) {
    errors.push('playwright.config.ts: failOnFlakyTests must be enabled (true, Boolean(process.env.CI), or !!process.env.CI)');
  }

  if (!isNumericLiteralValue(props.get('workers'), 1)) {
    errors.push('playwright.config.ts: workers must be 1 to preserve shared-DB test isolation');
  }

  if (props.has('retries') && !isNumericLiteralValue(props.get('retries'), 0)) {
    errors.push('playwright.config.ts: retries must be 0 (zero-retry policy)');
  }

  checkPlaywrightUseBaseUrl(props.get('use'), constMap, pgTargetConsts, envE2ePortMutated, errors, 'playwright.config.ts', true);

  if (!isFullSpecTestMatch(props.get('testMatch'), constMap)) {
    errors.push("playwright.config.ts: testMatch must be '**/*.spec.ts' to match the hygiene scanner");
  }

  const dirVal = props.has('testDir') ? resolveStaticString(props.get('testDir'), constMap) : null;

  if (dirVal !== './e2e' && dirVal !== 'e2e') {
    errors.push("playwright.config.ts: testDir must be './e2e'");
  }

  for (const forbiddenKey of ['testIgnore', 'grep', 'grepInvert', 'shard']) {
    if (props.has(forbiddenKey)) {
      errors.push(`playwright.config.ts: forbids top-level ${forbiddenKey} that could silently skip specs`);
    }
  }

  if (props.has('respectGitIgnore')) {
    const rgi = unwrapExpr(props.get('respectGitIgnore'));

    if (!rgi || rgi.kind !== ts.SyntaxKind.FalseKeyword) {
      errors.push('playwright.config.ts: forbids respectGitIgnore: true that could silently skip specs');
    }
  }

  for (const { props: projProps } of mergedProjects) {
    if (projProps.has('testMatch') && !isFullSpecTestMatch(projProps.get('testMatch'), constMap)) {
      errors.push("playwright.config.ts: project-level testMatch must not narrow '**/*.spec.ts'");
    }

    for (const forbiddenKey of ['testIgnore', 'grep', 'grepInvert']) {
      if (projProps.has(forbiddenKey)) {
        errors.push(`playwright.config.ts: project-level ${forbiddenKey} is forbidden`);
      }
    }

    if (projProps.has('retries') && !isNumericLiteralValue(projProps.get('retries'), 0)) {
      errors.push('playwright.config.ts: project-level retries must be 0');
    }

    if (projProps.has('workers') && !isNumericLiteralValue(projProps.get('workers'), 1)) {
      errors.push('playwright.config.ts: project-level workers must be 1');
    }

    if (projProps.has('use')) {
      checkPlaywrightUseBaseUrl(projProps.get('use'), constMap, pgTargetConsts, envE2ePortMutated, errors, 'playwright.config.ts (project)');
    }

    if (projProps.has('respectGitIgnore')) {
      const prgi = unwrapExpr(projProps.get('respectGitIgnore'));

      if (!prgi || prgi.kind !== ts.SyntaxKind.FalseKeyword) {
        errors.push('playwright.config.ts: project-level respectGitIgnore is forbidden');
      }
    }

    if (projProps.has('testDir')) {
      const pDir = resolveStaticString(projProps.get('testDir'), constMap);

      if (pDir !== './e2e' && pDir !== 'e2e') {
        errors.push("playwright.config.ts: project-level testDir must be './e2e'");
      }
    }
  }
}

function isNumericLiteralValue(expr, target) {
  const u = unwrapExpr(expr);

  return Boolean(u && ts.isNumericLiteral(u) && Number(u.text) === target);
}

function isManagedPlaywrightPortExpr(expr, constMap, pgTargetConsts, envE2ePortMutated, seen = new Set()) {
  const u = unwrapExpr(expr);

  if (!u) {
    return false;
  }

  if (ts.isIdentifier(u)) {
    if (constMap.has(u.text) && !seen.has(u.text)) {
      seen.add(u.text);

      return isManagedPlaywrightPortExpr(constMap.get(u.text), constMap, pgTargetConsts, envE2ePortMutated, seen);
    }

    return false;
  }

  const chain = staticMemberChain(u);

  if (!chain) {
    return false;
  }

  if (chain.length === 2 && pgTargetConsts.has(chain[0]) && chain[1] === 'e2ePort') {
    return true;
  }

  return !envE2ePortMutated && chain.join('.') === 'process.env.E2E_PORT';
}

function isManagedPlaywrightBaseUrl(expr, constMap, pgTargetConsts, envE2ePortMutated, seen = new Set()) {
  const u = unwrapExpr(expr);

  if (!u) {
    return false;
  }

  if (ts.isIdentifier(u) && constMap.has(u.text) && !seen.has(u.text)) {
    seen.add(u.text);

    return isManagedPlaywrightBaseUrl(constMap.get(u.text), constMap, pgTargetConsts, envE2ePortMutated, seen);
  }

  if (ts.isTemplateExpression(u)) {
    return u.head.text === 'http://127.0.0.1:'
      && u.templateSpans.length === 1
      && u.templateSpans[0].literal.text === ''
      && isManagedPlaywrightPortExpr(u.templateSpans[0].expression, constMap, pgTargetConsts, envE2ePortMutated);
  }

  return false;
}

function checkPlaywrightUseBaseUrl(useExpr, constMap, pgTargetConsts, envE2ePortMutated, errors, label, requireBaseUrl = false) {
  if (!useExpr) {
    if (requireBaseUrl) {
      errors.push(`${label}: use.baseURL must derive from resolved E2E_PORT`);
    }

    return;
  }

  const useObj = resolveObjectExpr(useExpr, constMap);

  if (!useObj) {
    errors.push(`${label}: use must be a static object literal without spreads`);

    return;
  }

  const useErrs = [];
  const useProps = resolveObjectProps(useObj, constMap, useErrs, label);

  if (useErrs.length > 0) {
    errors.push(...useErrs);

    return;
  }

  if (useProps.has('baseURL')) {
    if (!isManagedPlaywrightBaseUrl(useProps.get('baseURL'), constMap, pgTargetConsts, envE2ePortMutated)) {
      errors.push(`${label}: use.baseURL must derive from resolved E2E_PORT (no hardcoded host/port override)`);
    }
  } else if (requireBaseUrl) {
    errors.push(`${label}: use.baseURL must derive from resolved E2E_PORT`);
  }
}

function bodyHasErrorExpectCall(fnNode) {
  const paramNames = new Set();

  for (const p of fnNode.parameters) {
    addBindingNames(p.name, paramNames);
  }

  if (paramNames.size === 0) {
    return false;
  }

  let found = false;

  const scan = cur => {
    if (found || !cur) {
      return;
    }

    if (cur !== fnNode.body && (ts.isFunctionExpression(cur) || ts.isArrowFunction(cur) || ts.isFunctionDeclaration(cur))) {
      return;
    }

    if (ts.isCallExpression(cur) && !isNegatedExpectCall(cur)) {
      const callee = unwrapExpr(cur.expression);

      if (callee && ts.isPropertyAccessExpression(callee)) {
        const matcher = callee.name.text;
        const expCall = unwrapExpr(callee.expression);

        if (
          (matcher === 'toBeUndefined' || matcher === 'toBeNull' || matcher === 'toBeFalsy')
          && expCall
          && ts.isCallExpression(expCall)
          && ts.isIdentifier(unwrapExpr(expCall.expression))
          && unwrapExpr(expCall.expression).text === 'expect'
          && expCall.arguments[0]
          && [...collectReferencedIdents(expCall.arguments[0])].some(id => paramNames.has(id))
        ) {
          found = true;

          return;
        }
      }
    }

    ts.forEachChild(cur, scan);
  };

  scan(fnNode.body);

  return found;
}

function extractCollectedErrorArrayVar(body) {
  if (!body) {
    return null;
  }

  let expr = null;

  if (!ts.isBlock(body)) {
    expr = unwrapExpr(body);
  } else {
    const nonEmpty = body.statements.filter(s => !ts.isEmptyStatement(s));

    if (nonEmpty.length === 1 && ts.isExpressionStatement(nonEmpty[0])) {
      expr = unwrapExpr(nonEmpty[0].expression);
    }
  }

  if (!expr || !ts.isCallExpression(expr) || expr.arguments.length < 1) {
    return null;
  }

  const callee = unwrapExpr(expr.expression);

  if (!callee || (!ts.isPropertyAccessExpression(callee) && !ts.isElementAccessExpression(callee))) {
    return null;
  }

  if (staticPropKey(callee) !== 'push') {
    return null;
  }

  const recv = unwrapExpr(callee.expression);

  return recv && ts.isIdentifier(recv) ? recv.text : null;
}

function classifyPageErrorHandler(node, fnMap, env, tainted, seen = new Set()) {
  const expr = unwrapExpr(node);

  if (!expr) {
    return null;
  }

  if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr) || ts.isFunctionDeclaration(expr)) {
    if (blockAlwaysThrows(expr.body, env, tainted) || bodyHasErrorExpectCall(expr)) {
      return { kind: 'throws' };
    }

    const arrVar = extractCollectedErrorArrayVar(expr.body);

    return arrVar ? { kind: 'collects', varName: arrVar } : null;
  }

  if (ts.isIdentifier(expr)) {
    if (seen.has(expr.text)) {
      return null;
    }

    seen.add(expr.text);

    const fnEntry = fnMap.get(expr.text);

    return fnEntry ? classifyPageErrorHandler(fnEntry.fn, fnMap, env, tainted, seen) : null;
  }

  return null;
}

function isEmptyArrayAssertion(callExpr) {
  if (isNegatedExpectCall(callExpr) || callExpr.arguments.length < 1) {
    return false;
  }

  const prop = staticPropKey(callExpr.expression);
  const arg0 = unwrapExpr(callExpr.arguments[0]);

  if (!arg0) {
    return false;
  }

  if (prop === 'toEqual' || prop === 'toStrictEqual') {
    return ts.isArrayLiteralExpression(arg0) && arg0.elements.length === 0;
  }

  if (prop === 'toHaveLength') {
    return ts.isNumericLiteral(arg0) && Number(arg0.text) === 0;
  }

  return false;
}

function isNegatedExpectCall(callExpr) {
  let cur = unwrapExpr(callExpr.expression);

  while (cur && ts.isPropertyAccessExpression(cur)) {
    if (cur.name.text === 'not') {
      return true;
    }

    cur = unwrapExpr(cur.expression);
  }

  return false;
}

function collectReferencedIdents(node, out = new Set(), includeCalleeIdent = false) {
  if (!node) {
    return out;
  }

  const cur = unwrapExpr(node);

  if (!cur || ts.isArrowFunction(cur) || ts.isFunctionExpression(cur) || ts.isFunctionDeclaration(cur)) {
    return out;
  }

  if (ts.isIdentifier(cur)) {
    out.add(cur.text);

    return out;
  }

  if (ts.isPropertyAccessExpression(cur)) {
    collectReferencedIdents(cur.expression, out, includeCalleeIdent);

    return out;
  }

  if (ts.isElementAccessExpression(cur)) {
    collectReferencedIdents(cur.expression, out, includeCalleeIdent);
    collectReferencedIdents(cur.argumentExpression, out, includeCalleeIdent);

    return out;
  }

  if (ts.isObjectLiteralExpression(cur)) {
    for (const prop of cur.properties) {
      if (ts.isPropertyAssignment(prop)) {
        if (ts.isComputedPropertyName(prop.name)) {
          collectReferencedIdents(prop.name.expression, out, includeCalleeIdent);
        }

        collectReferencedIdents(prop.initializer, out, includeCalleeIdent);
      } else if (ts.isShorthandPropertyAssignment(prop)) {
        out.add(prop.name.text);
      } else if (ts.isSpreadAssignment(prop)) {
        collectReferencedIdents(prop.expression, out, includeCalleeIdent);
      }
    }

    return out;
  }

  if (ts.isCallExpression(cur)) {
    const callee = unwrapExpr(cur.expression);

    if (callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))) {
      collectReferencedIdents(callee.expression, out, includeCalleeIdent);

      if (ts.isElementAccessExpression(callee)) {
        collectReferencedIdents(callee.argumentExpression, out, includeCalleeIdent);
      }
    } else if (callee && ts.isIdentifier(callee)) {
      if (includeCalleeIdent) {
        out.add(callee.text);
      }
    } else {
      collectReferencedIdents(callee, out, includeCalleeIdent);
    }

    for (const arg of cur.arguments) {
      collectReferencedIdents(ts.isSpreadElement(arg) ? arg.expression : arg, out, includeCalleeIdent);
    }

    return out;
  }

  ts.forEachChild(cur, child => {
    if (!ts.isTypeNode(child)) {
      collectReferencedIdents(child, out, includeCalleeIdent);
    }
  });

  return out;
}

function collectAllCallableBindings(sf) {
  const fnMap = new Map();
  const aliases = new Map();
  const addFn = (name, fn) => {
    if (!fnMap.has(name)) {
      fnMap.set(name, new Set());
    }

    fnMap.get(name).add(fn);
  };
  const addAlias = (target, source) => {
    if (!aliases.has(target)) {
      aliases.set(target, new Set());
    }

    aliases.get(target).add(source);
  };

  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      addFn(node.name.text, node);
    }

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const init = unwrapExpr(node.initializer);

      if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
        addFn(node.name.text, init);
      } else if (init && ts.isIdentifier(init)) {
        addAlias(node.name.text, init.text);
      }
    }

    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const lhs = unwrapExpr(node.left);
      const rhs = unwrapExpr(node.right);

      if (lhs && ts.isIdentifier(lhs) && rhs) {
        if (ts.isArrowFunction(rhs) || ts.isFunctionExpression(rhs)) {
          addFn(lhs.text, rhs);
        } else if (ts.isIdentifier(rhs)) {
          addAlias(lhs.text, rhs.text);
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);

  let changed = true;

  while (changed) {
    changed = false;

    for (const [target, sources] of aliases.entries()) {
      for (const src of sources) {
        const srcFns = fnMap.get(src);

        if (!srcFns) {
          continue;
        }

        if (!fnMap.has(target)) {
          fnMap.set(target, new Set());
        }

        const bucket = fnMap.get(target);

        for (const fn of srcFns) {
          if (!bucket.has(fn)) {
            bucket.add(fn);
            changed = true;
          }
        }
      }
    }
  }

  return fnMap;
}

function isSimpleCounterIncrement(expr, counter) {
  if (!expr || !counter) {
    return false;
  }

  const inc = unwrapExpr(expr);

  if (!inc) {
    return false;
  }

  if (
    (ts.isPostfixUnaryExpression(inc) || ts.isPrefixUnaryExpression(inc))
    && (inc.operator === ts.SyntaxKind.PlusPlusToken || inc.operator === ts.SyntaxKind.MinusMinusToken)
  ) {
    const op = unwrapExpr(inc.operand);

    return Boolean(op && ts.isIdentifier(op) && op.text === counter);
  }

  if (
    ts.isBinaryExpression(inc)
    && (inc.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken || inc.operatorToken.kind === ts.SyntaxKind.MinusEqualsToken)
  ) {
    const lhs = unwrapExpr(inc.left);

    return Boolean(lhs && ts.isIdentifier(lhs) && lhs.text === counter && !containsCallOrMutation(inc.right));
  }

  return false;
}

function collectTaintedNames(sf) {
  const rebound = new Set();
  const mutated = new Set();
  const refFrom = new Map();
  const depOf = new Map();
  const callables = collectAllCallableBindings(sf);
  const fnReturnRefs = new Map();
  const addEdge = (map, from, to) => {
    if (!from || !to || from === to) {
      return;
    }

    if (!map.has(from)) {
      map.set(from, new Set());
    }

    map.get(from).add(to);
  };

  for (const [fnName, fnSet] of callables.entries()) {
    const refs = new Set();
    const visitRet = n => {
      if (!n) {
        return;
      }

      if (ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isFunctionDeclaration(n)) {
        return;
      }

      if (ts.isReturnStatement(n) && n.expression) {
        collectReferencedIdents(n.expression, refs, true);

        return;
      }

      ts.forEachChild(n, visitRet);
    };

    for (const fn of fnSet) {
      if (fn.body) {
        if (ts.isBlock(fn.body)) {
          ts.forEachChild(fn.body, visitRet);
        } else {
          collectReferencedIdents(fn.body, refs, true);
        }
      }
    }

    fnReturnRefs.set(fnName, refs);
  }

  let retChanged = true;

  while (retChanged) {
    retChanged = false;

    for (const refs of fnReturnRefs.values()) {
      for (const r of [...refs]) {
        const nested = fnReturnRefs.get(r);

        if (!nested) {
          continue;
        }

        for (const n of nested) {
          if (!refs.has(n)) {
            refs.add(n);
            retChanged = true;
          }
        }
      }
    }
  }

  function collectMutationTargets(expr, out = new Set()) {
    let cur = unwrapExpr(expr);

    while (cur && (ts.isPropertyAccessExpression(cur) || ts.isElementAccessExpression(cur))) {
      cur = unwrapExpr(cur.expression);
    }

    if (!cur) {
      return out;
    }

    if (ts.isIdentifier(cur)) {
      out.add(cur.text);

      return out;
    }

    if (ts.isConditionalExpression(cur)) {
      collectMutationTargets(cur.whenTrue, out);
      collectMutationTargets(cur.whenFalse, out);

      return out;
    }

    if (ts.isCallExpression(cur)) {
      const callee = unwrapExpr(cur.expression);

      if (callee && ts.isIdentifier(callee) && fnReturnRefs.has(callee.text)) {
        for (const r of fnReturnRefs.get(callee.text)) {
          if (!callables.has(r)) {
            out.add(r);
          }
        }

        for (const arg of cur.arguments) {
          collectReferencedIdents(ts.isSpreadElement(arg) ? arg.expression : arg, out, false);
        }
      } else if (callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))) {
        collectMutationTargets(callee.expression, out);
      }
    }

    return out;
  }

  function rootIdent(expr) {
    let cur = unwrapExpr(expr);

    while (cur && (ts.isPropertyAccessExpression(cur) || ts.isElementAccessExpression(cur))) {
      cur = unwrapExpr(cur.expression);
    }

    return cur && ts.isIdentifier(cur) ? cur.text : null;
  }

  function scan(node) {
    if (ts.isForStatement(node)) {
      const counter = getSimpleForCounterName(node);

      if (node.initializer) {
        scan(node.initializer);
      }

      if (node.condition) {
        scan(node.condition);
      }

      if (node.incrementor && !isSimpleCounterIncrement(node.incrementor, counter)) {
        scan(node.incrementor);
      }

      if (node.statement) {
        scan(node.statement);
      }

      return;
    }

    if (ts.isForOfStatement(node) || ts.isForInStatement(node)) {
      const rhsIds = collectReferencedIdents(node.expression);

      if (ts.isVariableDeclarationList(node.initializer)) {
        const bound = new Set();

        for (const decl of node.initializer.declarations) {
          addBindingNames(decl.name, bound);
        }

        for (const b of bound) {
          for (const s of rhsIds) {
            addEdge(refFrom, b, s);
          }
        }
      } else {
        for (const id of collectAssignTargetIds(node.initializer)) {
          rebound.add(id.text);

          for (const s of rhsIds) {
            addEdge(refFrom, id.text, s);
          }
        }
      }
    }

    if (ts.isVariableDeclaration(node) && node.initializer) {
      const bound = new Set();

      addBindingNames(node.name, bound);

      const refIds = collectReferencedIdents(node.initializer, new Set(), false);
      const depIds = collectReferencedIdents(node.initializer, new Set(), true);

      for (const b of bound) {
        for (const s of refIds) {
          addEdge(refFrom, b, s);
        }

        for (const s of depIds) {
          addEdge(depOf, s, b);
        }
      }
    }

    if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      const lhs = unwrapExpr(node.left);

      if (lhs && (ts.isPropertyAccessExpression(lhs) || ts.isElementAccessExpression(lhs))) {
        const targets = collectMutationTargets(lhs);
        const rhsIds = collectReferencedIdents(node.right, new Set(), false);

        for (const t of targets) {
          mutated.add(t);

          for (const s of rhsIds) {
            addEdge(refFrom, t, s);
          }
        }
      } else {
        const rhsIds = node.operatorToken.kind === ts.SyntaxKind.EqualsToken ? collectReferencedIdents(node.right) : new Set();

        for (const id of collectAssignTargetIds(lhs)) {
          rebound.add(id.text);

          for (const s of rhsIds) {
            addEdge(refFrom, id.text, s);
          }
        }
      }
    }

    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)) {
      const op = unwrapExpr(node.operand);

      if (op && (ts.isPropertyAccessExpression(op) || ts.isElementAccessExpression(op))) {
        for (const t of collectMutationTargets(op)) {
          mutated.add(t);
        }
      } else {
        const r = rootIdent(op);

        if (r) {
          rebound.add(r);
        }
      }
    }

    if (ts.isDeleteExpression(node)) {
      for (const t of collectMutationTargets(node.expression)) {
        mutated.add(t);
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = unwrapExpr(node.expression);
      const prop = staticPropKey(callee);

      if (callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))) {
        const isPlaywrightAsyncFill = prop === 'fill' && ts.isAwaitExpression(node.parent);

        if (prop && MUTATING_ARRAY_METHODS.has(prop) && !isPlaywrightAsyncFill) {
          for (const t of collectMutationTargets(callee.expression)) {
            mutated.add(t);
          }
        }

        const recvIds = collectReferencedIdents(callee.expression);

        for (const arg of node.arguments) {
          const uArg = unwrapExpr(arg);
          const cbs = [];

          if (uArg && (ts.isArrowFunction(uArg) || ts.isFunctionExpression(uArg))) {
            cbs.push(uArg);
          } else if (uArg && ts.isIdentifier(uArg) && callables.has(uArg.text)) {
            cbs.push(...callables.get(uArg.text));
          }

          for (const cb of cbs) {
            for (const p of cb.parameters) {
              const pNames = new Set();

              addBindingNames(p.name, pNames);

              for (const pName of pNames) {
                for (const r of recvIds) {
                  addEdge(refFrom, pName, r);
                }
              }
            }
          }
        }
      }

      const chain = staticMemberChain(callee);

      if (chain && chain.length === 2 && (chain[0] === 'Object' || chain[0] === 'Reflect') && MUTATING_OBJ_GLOBALS.has(chain[1])) {
        const targets = node.arguments[0] ? collectMutationTargets(node.arguments[0]) : new Set();

        for (const target of targets) {
          mutated.add(target);

          for (let i = 1; i < node.arguments.length; i += 1) {
            for (const srcId of collectReferencedIdents(node.arguments[i])) {
              addEdge(refFrom, target, srcId);
            }
          }
        }
      }

      const invokedFns = [];

      if (callee && (ts.isArrowFunction(callee) || ts.isFunctionExpression(callee))) {
        invokedFns.push(callee);
      } else if (callee && ts.isIdentifier(callee) && callables.has(callee.text)) {
        invokedFns.push(...callables.get(callee.text));
      }

      for (const fn of invokedFns) {
        fn.parameters.forEach((p, idx) => {
          const pNames = new Set();

          addBindingNames(p.name, pNames);

          const argIds = new Set();

          if (p.dotDotDotToken) {
            for (let j = idx; j < node.arguments.length; j += 1) {
              collectReferencedIdents(node.arguments[j], argIds);
            }
          } else if (node.arguments[idx]) {
            collectReferencedIdents(node.arguments[idx], argIds);
          }

          for (const pName of pNames) {
            for (const aId of argIds) {
              addEdge(refFrom, pName, aId);
            }
          }
        });
      }
    }

    ts.forEachChild(node, scan);
  }

  scan(sf);

  const mutQueue = [...mutated];

  while (mutQueue.length > 0) {
    const cur = mutQueue.shift();
    const sources = refFrom.get(cur);

    if (!sources) {
      continue;
    }

    for (const src of sources) {
      if (!mutated.has(src)) {
        mutated.add(src);
        mutQueue.push(src);
      }
    }
  }

  const tainted = new Set([...mutated, ...rebound]);
  const taintQueue = [...tainted];

  while (taintQueue.length > 0) {
    const cur = taintQueue.shift();
    const dependents = depOf.get(cur);

    if (!dependents) {
      continue;
    }

    for (const dep of dependents) {
      if (!tainted.has(dep)) {
        tainted.add(dep);
        taintQueue.push(dep);
      }
    }
  }

  return tainted;
}

function getSimpleForCounterName(forStmt) {
  if (!forStmt.initializer || !ts.isVariableDeclarationList(forStmt.initializer) || forStmt.initializer.declarations.length !== 1) {
    return null;
  }

  const decl = forStmt.initializer.declarations[0];

  if (!ts.isIdentifier(decl.name) || !decl.initializer) {
    return null;
  }

  return decl.name.text;
}

function containsCallOrMutation(node) {
  let found = false;

  function visit(n) {
    if (found) {
      return;
    }

    if (
      ts.isCallExpression(n)
      || ts.isNewExpression(n)
      || ts.isDeleteExpression(n)
      || ts.isAwaitExpression(n)
      || (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
      || ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken))
    ) {
      found = true;

      return;
    }

    ts.forEachChild(n, visit);
  }

  visit(node);

  return found;
}

function evalPureVal(node, env, tainted, depth = 0) {
  if (!node || depth > 12) {
    return null;
  }

  const expr = unwrapExpr(node);

  if (!expr) {
    return null;
  }

  if (expr.kind === ts.SyntaxKind.TrueKeyword) {
    return { kind: 'prim', value: true };
  }

  if (expr.kind === ts.SyntaxKind.FalseKeyword) {
    return { kind: 'prim', value: false };
  }

  if (expr.kind === ts.SyntaxKind.NullKeyword) {
    return { kind: 'prim', value: null };
  }

  if (expr.kind === ts.SyntaxKind.UndefinedKeyword || (ts.isIdentifier(expr) && expr.text === 'undefined' && !env.has('undefined'))) {
    return { kind: 'prim', value: undefined };
  }

  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return { kind: 'prim', value: expr.text };
  }

  if (ts.isNumericLiteral(expr)) {
    return { kind: 'prim', value: Number(expr.text) };
  }

  if (ts.isTemplateExpression(expr)) {
    let primAcc = expr.head.text;
    let allPrim = true;
    const parts = [expr.head.text];

    for (const span of expr.templateSpans) {
      const sv = evalPureVal(span.expression, env, tainted, depth + 1);

      if (allPrim && sv?.kind === 'prim') {
        primAcc += String(sv.value) + span.literal.text;
      } else {
        allPrim = false;
      }

      const strs = extractStrings(sv);

      parts.push(strs.length === 1 ? strs[0] : (sv?.kind === 'prim' ? String(sv.value) : '${*}'), span.literal.text);
    }

    return allPrim ? { kind: 'prim', value: primAcc } : { kind: 'str-template', strings: [parts.join('')] };
  }

  if (ts.isIdentifier(expr)) {
    if (tainted.has(expr.text)) {
      return null;
    }

    return env.has(expr.text) ? env.get(expr.text) : null;
  }

  if (ts.isPrefixUnaryExpression(expr)) {
    const v = evalPureVal(expr.operand, env, tainted, depth + 1);

    if (expr.operator === ts.SyntaxKind.ExclamationToken && v?.kind === 'prim') {
      return { kind: 'prim', value: !v.value };
    }

    if ((expr.operator === ts.SyntaxKind.MinusToken || expr.operator === ts.SyntaxKind.PlusToken) && v?.kind === 'prim' && typeof v.value === 'number') {
      return { kind: 'prim', value: expr.operator === ts.SyntaxKind.MinusToken ? -v.value : +v.value };
    }

    return null;
  }

  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind;

    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      const lv = evalPureVal(expr.left, env, tainted, depth + 1);

      if (lv?.kind === 'prim') {
        return lv.value ? evalPureVal(expr.right, env, tainted, depth + 1) : lv;
      }

      return null;
    }

    if (op === ts.SyntaxKind.BarBarToken) {
      const lv = evalPureVal(expr.left, env, tainted, depth + 1);

      if (lv?.kind === 'prim') {
        return lv.value ? lv : evalPureVal(expr.right, env, tainted, depth + 1);
      }

      return null;
    }

    if (op === ts.SyntaxKind.QuestionQuestionToken) {
      const lv = evalPureVal(expr.left, env, tainted, depth + 1);

      if (isDefNonNullish(lv)) {
        return lv;
      }

      if (isDefNullish(lv)) {
        return evalPureVal(expr.right, env, tainted, depth + 1);
      }

      return null;
    }

    const lv = evalPureVal(expr.left, env, tainted, depth + 1);
    const rv = evalPureVal(expr.right, env, tainted, depth + 1);

    if (op === ts.SyntaxKind.PlusToken) {
      if (lv?.kind === 'prim' && rv?.kind === 'prim') {
        return { kind: 'prim', value: lv.value + rv.value };
      }

      const ls = extractStrings(lv);
      const rs = extractStrings(rv);

      if (ls.length > 0 || rs.length > 0) {
        const l = ls.length > 0 ? ls : ['${*}'];
        const r = rs.length > 0 ? rs : ['${*}'];
        const out = [];

        for (const a of l) {
          for (const b of r) {
            out.push(a + b);
          }
        }

        return { kind: 'str-template', strings: [...new Set(out)] };
      }

      return null;
    }

    if (lv?.kind === 'prim' && rv?.kind === 'prim') {
      if (op === ts.SyntaxKind.EqualsEqualsEqualsToken) {
        return { kind: 'prim', value: lv.value === rv.value };
      }

      if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken) {
        return { kind: 'prim', value: lv.value !== rv.value };
      }

      if (op === ts.SyntaxKind.EqualsEqualsToken) {
        return { kind: 'prim', value: lv.value == rv.value };
      }

      if (op === ts.SyntaxKind.ExclamationEqualsToken) {
        return { kind: 'prim', value: lv.value != rv.value };
      }

      if (typeof lv.value === 'number' && typeof rv.value === 'number') {
        if (op === ts.SyntaxKind.LessThanToken) {
          return { kind: 'prim', value: lv.value < rv.value };
        }

        if (op === ts.SyntaxKind.LessThanEqualsToken) {
          return { kind: 'prim', value: lv.value <= rv.value };
        }

        if (op === ts.SyntaxKind.GreaterThanToken) {
          return { kind: 'prim', value: lv.value > rv.value };
        }

        if (op === ts.SyntaxKind.GreaterThanEqualsToken) {
          return { kind: 'prim', value: lv.value >= rv.value };
        }

        if (op === ts.SyntaxKind.MinusToken) {
          return { kind: 'prim', value: lv.value - rv.value };
        }
      }
    }

    return null;
  }

  if (ts.isConditionalExpression(expr)) {
    const cv = evalPureVal(expr.condition, env, tainted, depth + 1);

    if (cv?.kind === 'prim') {
      return cv.value ? evalPureVal(expr.whenTrue, env, tainted, depth + 1) : evalPureVal(expr.whenFalse, env, tainted, depth + 1);
    }

    return null;
  }

  if (ts.isObjectLiteralExpression(expr)) {
    if (containsCallOrMutation(expr)) {
      return null;
    }

    const props = new Map();

    for (const prop of expr.properties) {
      if (ts.isSpreadAssignment(prop)) {
        const sv = evalPureVal(prop.expression, env, tainted, depth + 1);

        if (sv?.kind !== 'obj') {
          return null;
        }

        for (const [k, v] of sv.props.entries()) {
          props.set(k, v);
        }
      } else if (ts.isPropertyAssignment(prop)) {
        const key = ts.isComputedPropertyName(prop.name)
          ? (() => {
            const kv = evalPureVal(prop.name.expression, env, tainted, depth + 1);

            return kv?.kind === 'prim' ? String(kv.value) : null;
          })()
          : propNameText(prop.name);

        if (key !== null) {
          props.set(key, evalPureVal(prop.initializer, env, tainted, depth + 1));
        }
      } else if (ts.isShorthandPropertyAssignment(prop)) {
        props.set(prop.name.text, evalPureVal(prop.name, env, tainted, depth + 1));
      }
    }

    return { kind: 'obj', props };
  }

  if (ts.isArrayLiteralExpression(expr)) {
    if (containsCallOrMutation(expr)) {
      return null;
    }

    const elems = [];

    for (const el of expr.elements) {
      if (ts.isSpreadElement(el)) {
        const sv = evalPureVal(el.expression, env, tainted, depth + 1);

        if (sv?.kind !== 'arr') {
          return null;
        }

        elems.push(...sv.elems);
      } else {
        elems.push(evalPureVal(el, env, tainted, depth + 1));
      }
    }

    return { kind: 'arr', elems };
  }

  if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
    const target = evalPureVal(expr.expression, env, tainted, depth + 1);
    let key = null;

    if (ts.isPropertyAccessExpression(expr)) {
      key = expr.name.text;
    } else if (expr.argumentExpression) {
      const kv = evalPureVal(expr.argumentExpression, env, tainted, depth + 1);

      if (kv?.kind === 'prim' && (typeof kv.value === 'string' || typeof kv.value === 'number')) {
        key = String(kv.value);
      }
    }

    if (key === null || !target) {
      return null;
    }

    if (target.kind === 'obj') {
      return target.props.has(key) ? target.props.get(key) : null;
    }

    if (target.kind === 'arr') {
      if (key === 'length') {
        return { kind: 'prim', value: target.elems.length };
      }

      if (/^\d+$/.test(key)) {
        return target.elems[Number(key)] ?? { kind: 'prim', value: undefined };
      }
    }
  }

  return null;
}

function isDefNonNullish(v) {
  if (!v) {
    return false;
  }

  if (v.kind === 'prim') {
    return v.value !== null && v.value !== undefined;
  }

  return v.kind === 'obj' || v.kind === 'arr' || v.kind === 'str-template';
}

function isDefNullish(v) {
  return Boolean(v && v.kind === 'prim' && (v.value === null || v.value === undefined));
}

function extractStrings(v) {
  if (!v) {
    return [];
  }

  if (v.kind === 'prim' && typeof v.value === 'string') {
    return [v.value];
  }

  if (v.kind === 'str-template') {
    return v.strings;
  }

  return [];
}

function bindPurePattern(nameNode, val, env, fnMap) {
  if (!nameNode) {
    return;
  }

  if (ts.isIdentifier(nameNode)) {
    fnMap?.delete(nameNode.text);
    env.set(nameNode.text, val ?? null);

    return;
  }

  if (ts.isArrayBindingPattern(nameNode)) {
    nameNode.elements.forEach((el, idx) => {
      if (ts.isBindingElement(el)) {
        const elemVal = val?.kind === 'arr' ? (val.elems[idx] ?? null) : null;

        bindPurePattern(el.name, elemVal, env, fnMap);
      }
    });

    return;
  }

  if (ts.isObjectBindingPattern(nameNode)) {
    for (const el of nameNode.elements) {
      if (ts.isBindingElement(el)) {
        const propKey = el.propertyName ? propNameText(el.propertyName) : (ts.isIdentifier(el.name) ? el.name.text : null);
        const propVal = propKey && val?.kind === 'obj' && val.props.has(propKey) ? val.props.get(propKey) : null;

        bindPurePattern(el.name, propVal, env, fnMap);
      }
    }
  }
}

function deleteBindings(nameNode, env, fnMap) {
  if (!nameNode) {
    return;
  }

  if (ts.isIdentifier(nameNode)) {
    env.delete(nameNode.text);
    fnMap?.delete(nameNode.text);

    return;
  }

  if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) {
    for (const el of nameNode.elements) {
      if (ts.isBindingElement(el)) {
        deleteBindings(el.name, env, fnMap);
      }
    }
  }
}

function hasAnyReachableReturn(body, env, tainted) {
  let found = false;

  function scan(node) {
    if (found || !node) {
      return;
    }

    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isFunctionDeclaration(node)) {
      return;
    }

    if (ts.isReturnStatement(node)) {
      found = true;

      return;
    }

    if (ts.isIfStatement(node)) {
      const cond = evalPureVal(node.expression, env, tainted);

      if (cond?.kind === 'prim') {
        if (cond.value) {
          scan(node.thenStatement);
        } else if (node.elseStatement) {
          scan(node.elseStatement);
        }

        return;
      }
    }

    ts.forEachChild(node, scan);
  }

  scan(body);

  return found;
}

function hasReachableBreak(stmt, env, tainted, targetLabels) {
  let found = false;

  function scan(node, depth) {
    if (found || !node) {
      return;
    }

    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isFunctionDeclaration(node)) {
      return;
    }

    if (ts.isBreakStatement(node)) {
      if (!node.label && depth === 0) {
        found = true;
      } else if (node.label && targetLabels.has(node.label.text)) {
        found = true;
      }

      return;
    }

    if (ts.isIfStatement(node)) {
      const cond = evalPureVal(node.expression, env, tainted);

      if (cond?.kind === 'prim') {
        if (cond.value) {
          scan(node.thenStatement, depth);
        } else if (node.elseStatement) {
          scan(node.elseStatement, depth);
        }

        return;
      }
    }

    const nextDepth = (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isSwitchStatement(node))
      ? depth + 1
      : depth;

    ts.forEachChild(node, child => scan(child, nextDepth));
  }

  scan(stmt, 0);

  return found;
}

function hasSubtree(node, predicate) {
  let found = false;

  function visit(cur) {
    if (found || !cur) {
      return;
    }

    if (predicate(cur)) {
      found = true;

      return;
    }

    ts.forEachChild(cur, visit);
  }

  visit(node);

  return found;
}

function isSettingsSectionFilter(callExpr) {
  if (callExpr.arguments.length !== 1) {
    return false;
  }

  const cb = unwrapExpr(callExpr.arguments[0]);

  if (!cb || (!ts.isArrowFunction(cb) && !ts.isFunctionExpression(cb)) || cb.parameters.length < 1) {
    return false;
  }

  const param = cb.parameters[0].name;

  if (!ts.isIdentifier(param)) {
    return false;
  }

  let retExpr = cb.body;

  if (ts.isBlock(retExpr)) {
    if (retExpr.statements.length !== 1 || !ts.isReturnStatement(retExpr.statements[0])) {
      return false;
    }

    retExpr = retExpr.statements[0].expression;
  }

  const bin = unwrapExpr(retExpr);

  if (!bin || !ts.isBinaryExpression(bin) || bin.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) {
    return false;
  }

  const checkPair = (memberSide, litSide) => {
    const chain = staticMemberChain(memberSide);
    const lit = unwrapExpr(litSide);

    return Boolean(
      chain
      && chain.length === 2
      && chain[0] === param.text
      && chain[1] === 'section'
      && lit
      && (ts.isStringLiteral(lit) || ts.isNoSubstitutionTemplateLiteral(lit))
      && lit.text === 'settings',
    );
  };

  return checkPair(bin.left, bin.right) || checkPair(bin.right, bin.left);
}

function hasSettingsTabUrlLiteral(node) {
  return hasSubtree(node, n => (
    (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n))
    && n.text.includes('/settings?settingsTab=')
  ));
}

function hasSmartModulesShapeAccess(node) {
  return hasSubtree(node, n => {
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      const chain = staticMemberChain(n);

      return Boolean(chain && chain.length === 2 && chain[0] === 'smartModulesSchema' && chain[1] === 'shape');
    }

    return false;
  });
}

function isIndexedByParam(expr, paramNames) {
  const u = unwrapExpr(expr);

  if (!u || !ts.isElementAccessExpression(u) || !u.argumentExpression) {
    return false;
  }

  const arg = unwrapExpr(u.argumentExpression);

  return Boolean(arg && ts.isIdentifier(arg) && paramNames.has(arg.text));
}

function hasBoundSectionTargetExpr(expr, sectionOrigins) {
  return hasSubtree(expr, n => {
    if (!ts.isCallExpression(n)) {
      return false;
    }

    const callee = unwrapExpr(n.expression);

    if (!callee || (!ts.isPropertyAccessExpression(callee) && !ts.isElementAccessExpression(callee))) {
      return false;
    }

    if (staticPropKey(callee) !== 'map') {
      return false;
    }

    const recvIds = collectReferencedIdents(callee.expression);

    if (![...recvIds].some(id => sectionOrigins.has(id))) {
      return false;
    }

    const cb = unwrapExpr(n.arguments[0]);

    if (!cb || (!ts.isArrowFunction(cb) && !ts.isFunctionExpression(cb)) || !cb.parameters[0]) {
      return false;
    }

    const param0 = cb.parameters[0].name;
    let keyName = null;
    let urlName = null;

    if (ts.isArrayBindingPattern(param0) && param0.elements.length >= 2) {
      const el0 = param0.elements[0];
      const el1 = param0.elements[1];

      if (ts.isBindingElement(el0) && ts.isIdentifier(el0.name)) {
        keyName = el0.name.text;
      }

      if (ts.isBindingElement(el1) && ts.isIdentifier(el1.name)) {
        urlName = el1.name.text;
      }
    } else if (ts.isIdentifier(param0)) {
      keyName = param0.text;
    }

    if (!keyName) {
      return false;
    }

    const keySet = new Set([keyName]);
    const body = unwrapExpr(cb.body);

    if (!body || !ts.isObjectLiteralExpression(body)) {
      return false;
    }

    let urlBound = false;
    let checkBound = false;

    for (const prop of body.properties) {
      const pName = ts.isShorthandPropertyAssignment(prop)
        ? prop.name.text
        : (ts.isPropertyAssignment(prop) ? propNameText(prop.name) : null);
      const val = ts.isShorthandPropertyAssignment(prop)
        ? prop.name
        : (ts.isPropertyAssignment(prop) ? unwrapExpr(prop.initializer) : null);

      if (pName === 'url' && val) {
        if (urlName && ts.isIdentifier(val) && val.text === urlName) {
          urlBound = true;
        } else if (
          ts.isElementAccessExpression(val)
          && ts.isIdentifier(unwrapExpr(val.expression))
          && unwrapExpr(val.expression).text === 'SECTION_PATHS'
          && isIndexedByParam(val, keySet)
        ) {
          urlBound = true;
        }
      }

      if (pName === 'check' && val && isIndexedByParam(val, keySet)) {
        checkBound = true;
      }
    }

    return urlBound && checkBound;
  });
}

function hasBoundSettingsTabUrlExpr(expr, settingsOrigins) {
  return hasSubtree(expr, n => {
    if (!ts.isCallExpression(n)) {
      return false;
    }

    const callee = unwrapExpr(n.expression);

    if (!callee || (!ts.isPropertyAccessExpression(callee) && !ts.isElementAccessExpression(callee))) {
      return false;
    }

    if (staticPropKey(callee) !== 'map') {
      return false;
    }

    const recvIds = collectReferencedIdents(callee.expression);

    if (![...recvIds].some(id => settingsOrigins.has(id))) {
      return false;
    }

    const cb = unwrapExpr(n.arguments[0]);

    if (!cb || (!ts.isArrowFunction(cb) && !ts.isFunctionExpression(cb)) || !cb.parameters[0]) {
      return false;
    }

    const paramNames = new Set();

    addBindingNames(cb.parameters[0].name, paramNames);

    const checkUrlExpr = urlExpr => {
      const u = unwrapExpr(urlExpr);

      if (!u || !hasSettingsTabUrlLiteral(u)) {
        return false;
      }

      const ids = collectReferencedIdents(u);

      return [...ids].some(id => paramNames.has(id));
    };

    const body = unwrapExpr(cb.body);

    if (body && ts.isObjectLiteralExpression(body)) {
      let urlOk = false;
      let hasCheckProp = false;
      let checkOk = false;

      for (const prop of body.properties) {
        const pName = ts.isShorthandPropertyAssignment(prop)
          ? prop.name.text
          : (ts.isPropertyAssignment(prop) ? propNameText(prop.name) : null);
        const val = ts.isShorthandPropertyAssignment(prop)
          ? prop.name
          : (ts.isPropertyAssignment(prop) ? unwrapExpr(prop.initializer) : null);

        if (pName === 'url' && val && checkUrlExpr(val)) {
          urlOk = true;
        }

        if (pName === 'check') {
          hasCheckProp = true;

          if (val && isIndexedByParam(val, paramNames)) {
            checkOk = true;
          }
        }
      }

      return urlOk && (!hasCheckProp || checkOk);
    }

    if (body && checkUrlExpr(body)) {
      return true;
    }

    return false;
  });
}

function exprHasIllegalNarrowing(expr, sectionOrigins, settingsOrigins, narrowedVars, moduleOrigins = null) {
  if (!expr) {
    return false;
  }

  let found = false;

  function visit(node, secSet, setSet, modSet) {
    if (found || !node) {
      return;
    }

    if (ts.isIdentifier(node)) {
      if (narrowedVars.has(node.text) && (secSet.has(node.text) || setSet.has(node.text) || (modSet && modSet.has(node.text)))) {
        found = true;
      }

      return;
    }

    if (ts.isElementAccessExpression(node)) {
      const recvIds = collectReferencedIdents(node.expression);
      const touchesSet = [...recvIds].some(id => setSet.has(id));
      const touchesMod = Boolean(modSet && [...recvIds].some(id => modSet.has(id)));
      const touchesNonRootSec = [...recvIds].some(id => secSet.has(id) && id !== 'SECTION_PATHS');

      if (touchesSet || touchesMod || touchesNonRootSec) {
        found = true;

        return;
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = unwrapExpr(node.expression);

      if (callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))) {
        const prop = staticPropKey(callee);
        const recvIds = collectReferencedIdents(callee.expression);
        const touchesSec = [...recvIds].some(id => secSet.has(id));
        const touchesSet = [...recvIds].some(id => setSet.has(id));
        const touchesMod = Boolean(modSet && [...recvIds].some(id => modSet.has(id)));

        if (prop && (touchesSec || touchesSet || touchesMod)) {
          if (SURFACE_NARROWING_METHODS.has(prop)) {
            found = true;

            return;
          }

          if (prop === 'filter') {
            if (touchesSec || touchesMod || !isSettingsSectionFilter(node)) {
              found = true;

              return;
            }
          }
        }

        visit(callee.expression, secSet, setSet, modSet);

        if (ts.isElementAccessExpression(callee) && callee.argumentExpression) {
          visit(callee.argumentExpression, secSet, setSet, modSet);
        }

        for (const arg of node.arguments) {
          const uArg = unwrapExpr(arg);

          if ((touchesSec || touchesSet || touchesMod) && uArg && (ts.isArrowFunction(uArg) || ts.isFunctionExpression(uArg))) {
            const nextSec = new Set(secSet);
            const nextSet = new Set(setSet);
            const nextMod = modSet ? new Set(modSet) : null;

            for (const p of uArg.parameters) {
              const pNames = new Set();

              addBindingNames(p.name, pNames);

              for (const pName of pNames) {
                if (touchesSec) {
                  nextSec.add(pName);
                }

                if (touchesSet) {
                  nextSet.add(pName);
                }

                if (touchesMod && nextMod) {
                  nextMod.add(pName);
                }
              }
            }

            visit(uArg.body, nextSec, nextSet, nextMod);
          } else {
            visit(arg, secSet, setSet, modSet);
          }
        }

        return;
      }
    }

    ts.forEachChild(node, child => visit(child, secSet, setSet, modSet));
  }

  visit(expr, sectionOrigins, settingsOrigins, moduleOrigins);

  return found;
}

function createSurfaceState(sf) {
  const sectionOrigins = new Set(['SECTION_PATHS']);
  const sectionTargetUrlOrigins = new Set();
  const settingsOrigins = new Set(['SETTINGS_NAV_GROUPS']);
  const moduleOrigins = new Set();
  const settingsTabUrlOrigins = new Set();
  const directSettingsOrigins = new Set(['SETTINGS_NAV_GROUPS']);
  const narrowedVars = new Set();
  const varDeps = new Map();

  function recordDecl(name, init) {
    const ids = collectReferencedIdents(init);

    varDeps.set(name, new Set(ids));

    const fromSection = [...ids].some(id => sectionOrigins.has(id));
    const fromSettings = [...ids].some(id => settingsOrigins.has(id));
    const fromModule = hasSmartModulesShapeAccess(init) || [...ids].some(id => moduleOrigins.has(id));

    if (fromSection) {
      sectionOrigins.add(name);
    }

    if (fromSection && hasBoundSectionTargetExpr(init, sectionOrigins)) {
      sectionTargetUrlOrigins.add(name);
    }

    if (fromSettings) {
      settingsOrigins.add(name);
    }

    if (fromModule) {
      moduleOrigins.add(name);
    }

    if (fromSettings && hasBoundSettingsTabUrlExpr(init, settingsOrigins)) {
      settingsTabUrlOrigins.add(name);
    }

    const narrowed = (fromSection || fromSettings || fromModule)
      && exprHasIllegalNarrowing(init, sectionOrigins, settingsOrigins, narrowedVars, moduleOrigins);

    if (narrowed) {
      narrowedVars.add(name);
    } else if (fromSettings && !fromSection && ids.has('SETTINGS_NAV_GROUPS')) {
      directSettingsOrigins.add(name);
    }

    return narrowed;
  }

  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt) || !(stmt.declarationList.flags & ts.NodeFlags.Const)) {
      continue;
    }

    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer) {
        recordDecl(decl.name.text, decl.initializer);
      }
    }
  }

  return {
    sectionOrigins,
    sectionTargetUrlOrigins,
    settingsOrigins,
    moduleOrigins,
    settingsTabUrlOrigins,
    directSettingsOrigins,
    narrowedVars,
    varDeps,
    hasNarrowing: false,
    traversedVars: new Set(),
    traversedModuleVars: new Set(),
    loopRecordedVars: new Set(),
    moduleLoopRecordedVars: new Set(),
    loopEvents: [],
    moduleLoopEvents: [],
    assertedSections: false,
    assertedSettings: false,
    assertedModules: false,
  };
}

function cloneSurfaceState(base) {
  return {
    sectionOrigins: new Set(base.sectionOrigins),
    sectionTargetUrlOrigins: new Set(base.sectionTargetUrlOrigins),
    settingsOrigins: new Set(base.settingsOrigins),
    moduleOrigins: new Set(base.moduleOrigins),
    settingsTabUrlOrigins: new Set(base.settingsTabUrlOrigins),
    directSettingsOrigins: new Set(base.directSettingsOrigins),
    narrowedVars: new Set(base.narrowedVars),
    varDeps: new Map([...base.varDeps.entries()].map(([k, v]) => [k, new Set(v)])),
    hasNarrowing: false,
    traversedVars: new Set(),
    traversedModuleVars: new Set(),
    loopRecordedVars: new Set(),
    moduleLoopRecordedVars: new Set(),
    loopEvents: [],
    moduleLoopEvents: [],
    assertedSections: false,
    assertedSettings: false,
    assertedModules: false,
  };
}

function surfaceTransitiveDeps(surface, seedIds) {
  const visited = new Set();
  const queue = [...seedIds];

  while (queue.length > 0) {
    const cur = queue.shift();

    if (visited.has(cur)) {
      continue;
    }

    visited.add(cur);

    const deps = surface.varDeps.get(cur);

    if (deps) {
      for (const dep of deps) {
        if (!visited.has(dep)) {
          queue.push(dep);
        }
      }
    }
  }

  return visited;
}

function recordSurfaceVarDecl(surface, name, init) {
  const ids = collectReferencedIdents(init);

  surface.varDeps.set(name, new Set(ids));

  const fromSection = [...ids].some(id => surface.sectionOrigins.has(id));
  const fromSettings = [...ids].some(id => surface.settingsOrigins.has(id));
  const fromModule = hasSmartModulesShapeAccess(init) || [...ids].some(id => surface.moduleOrigins.has(id));

  if (fromSection) {
    surface.sectionOrigins.add(name);
  }

  if (fromSection && hasBoundSectionTargetExpr(init, surface.sectionOrigins)) {
    surface.sectionTargetUrlOrigins.add(name);
  }

  if (fromSettings) {
    surface.settingsOrigins.add(name);
  }

  if (fromModule) {
    surface.moduleOrigins.add(name);
  }

  if (fromSettings && hasBoundSettingsTabUrlExpr(init, surface.settingsOrigins)) {
    surface.settingsTabUrlOrigins.add(name);
  }

  const narrowed = (fromSection || fromSettings || fromModule)
    && exprHasIllegalNarrowing(init, surface.sectionOrigins, surface.settingsOrigins, surface.narrowedVars, surface.moduleOrigins);

  if (narrowed) {
    surface.narrowedVars.add(name);
    surface.hasNarrowing = true;
  } else if (fromSettings && !fromSection && ids.has('SETTINGS_NAV_GROUPS')) {
    surface.directSettingsOrigins.add(name);
  }
}

function hasLoopSkipControl(stmt, insideTryCatch = false) {
  let found = false;

  function visit(n) {
    if (found || !n) {
      return;
    }

    if (ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isFunctionDeclaration(n)) {
      return;
    }

    if (ts.isBreakStatement(n) || ts.isContinueStatement(n) || ts.isReturnStatement(n)) {
      found = true;

      return;
    }

    if (insideTryCatch && ts.isThrowStatement(n)) {
      found = true;

      return;
    }

    ts.forEachChild(n, visit);
  }

  visit(stmt);

  return found;
}

function isDirectTargetUrlArg(urlArg, loopVarNames, derivedFromLoop) {
  const u = unwrapExpr(urlArg);

  if (!u) {
    return false;
  }

  if (ts.isIdentifier(u)) {
    return derivedFromLoop.has(u.text);
  }

  if (ts.isPropertyAccessExpression(u)) {
    const recv = unwrapExpr(u.expression);

    return Boolean(recv && ts.isIdentifier(recv) && loopVarNames.has(recv.text) && u.name.text === 'url');
  }

  if (ts.isTemplateExpression(u) && hasSettingsTabUrlLiteral(u)) {
    const ids = collectReferencedIdents(u);

    return [...ids].some(id => derivedFromLoop.has(id));
  }

  return false;
}

function analyzeSurfaceLoopBody(node, loopVarNames, pageScope, env, tainted) {
  let gotoInfo = null;
  let hasReadiness = false;
  let hasSectionUrlAssert = false;
  let hasTabUrlAssert = false;

  function collectToHaveUrlIdents(argExpr) {
    const u = unwrapExpr(argExpr);

    if (u && (ts.isArrowFunction(u) || ts.isFunctionExpression(u))) {
      const paramNames = new Set();

      for (const p of u.parameters) {
        addBindingNames(p.name, paramNames);
      }

      const bodyIds = collectReferencedIdents(u.body);

      for (const pName of paramNames) {
        bodyIds.delete(pName);
      }

      return bodyIds;
    }

    return collectReferencedIdents(argExpr);
  }

  function checkToHaveUrlAssert(callNode, derived) {
    if (!hasReadiness || isNegatedExpectCall(callNode)) {
      return;
    }

    const txt = callNode.arguments.map(a => a.getText()).join(' ');
    const ids = new Set();

    for (const a of callNode.arguments) {
      for (const id of collectToHaveUrlIdents(a)) {
        ids.add(id);
      }
    }

    const firstArg = unwrapExpr(callNode.arguments[0]);
    const isPredicateArg = Boolean(firstArg && (ts.isArrowFunction(firstArg) || ts.isFunctionExpression(firstArg)));
    const hasUnsafeOr = Boolean(
      isPredicateArg && hasSubtree(firstArg.body, n => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.BarBarToken),
    );

    if (txt.includes('settingsTab') && [...ids].some(id => loopVarNames.has(id) || derived.has(id))) {
      if (!isPredicateArg) {
        hasTabUrlAssert = true;
      } else if (!hasUnsafeOr && hasSubtree(firstArg.body, n => (
        ts.isBinaryExpression(n)
        && n.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
        && n.getText().includes('settingsTab')
      ))) {
        hasTabUrlAssert = true;
      }
    }

    const comparesSectionInToHaveUrl = !hasUnsafeOr && hasSubtree(callNode, n => {
      if (!ts.isBinaryExpression(n) || n.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) {
        return false;
      }

      const checkSide = (pathSide, secSide) => {
        const s = unwrapExpr(secSide);

        return Boolean(
          pathSide.getText().includes('pathname')
          && s
          && ts.isElementAccessExpression(s)
          && ts.isIdentifier(unwrapExpr(s.expression))
          && unwrapExpr(s.expression).text === 'SECTION_PATHS'
          && [...collectReferencedIdents(s.argumentExpression)].some(id => loopVarNames.has(id)),
        );
      };

      return checkSide(n.left, n.right) || checkSide(n.right, n.left);
    });

    if (comparesSectionInToHaveUrl) {
      hasSectionUrlAssert = true;
    }
  }

  function checkStraightLineBranchAsserts(stmt, derived, urlVars) {
    if (!stmt) {
      return;
    }

    if (ts.isBlock(stmt)) {
      const localUrlVars = new Set(urlVars);

      for (const s of stmt.statements) {
        if (ts.isVariableStatement(s)) {
          for (const decl of s.declarationList.declarations) {
            if (ts.isIdentifier(decl.name) && decl.initializer) {
              const init = unwrapExpr(decl.initializer);

              if (hasReadiness && init && init.getText().includes('page.url()')) {
                localUrlVars.add(decl.name.text);
              }
            }
          }

          continue;
        }

        checkStraightLineBranchAsserts(s, derived, localUrlVars);
      }

      return;
    }

    if (ts.isIfStatement(stmt)) {
      const cv = evalPureVal(stmt.expression, env, tainted);

      if (cv?.kind === 'prim') {
        if (cv.value) {
          checkStraightLineBranchAsserts(stmt.thenStatement, derived, urlVars);
        } else if (stmt.elseStatement) {
          checkStraightLineBranchAsserts(stmt.elseStatement, derived, urlVars);
        }
      }

      return;
    }

    if (!ts.isExpressionStatement(stmt)) {
      return;
    }

    const expr = unwrapExpr(stmt.expression);
    const inner = expr && ts.isAwaitExpression(expr) ? unwrapExpr(expr.expression) : expr;

    if (!inner || !ts.isCallExpression(inner)) {
      return;
    }

    const prop = staticPropKey(inner.expression);

    if (expr && ts.isAwaitExpression(expr) && prop === 'toHaveURL') {
      checkToHaveUrlAssert(inner, derived);

      return;
    }

    if (hasReadiness && (prop === 'toBe' || prop === 'toEqual') && !isNegatedExpectCall(inner) && inner.arguments[0]) {
      const callee = unwrapExpr(inner.expression);
      const expectCall = callee && ts.isPropertyAccessExpression(callee) ? unwrapExpr(callee.expression) : null;

      if (
        expectCall
        && ts.isCallExpression(expectCall)
        && ts.isIdentifier(unwrapExpr(expectCall.expression))
        && unwrapExpr(expectCall.expression).text === 'expect'
        && expectCall.arguments[0]
      ) {
        const actualExpr = expectCall.arguments[0];
        const actualIds = collectReferencedIdents(actualExpr);
        const readsPathname = actualExpr.getText().includes('pathname')
          && ([...actualIds].some(id => urlVars.has(id)) || actualExpr.getText().includes('page.url()'));
        const expectedExpr = unwrapExpr(inner.arguments[0]);
        const comparesSectionPath = Boolean(
          expectedExpr
          && ts.isElementAccessExpression(expectedExpr)
          && ts.isIdentifier(unwrapExpr(expectedExpr.expression))
          && unwrapExpr(expectedExpr.expression).text === 'SECTION_PATHS'
          && [...collectReferencedIdents(expectedExpr.argumentExpression)].some(id => loopVarNames.has(id)),
        );

        if (readsPathname && comparesSectionPath) {
          hasSectionUrlAssert = true;
        }
      }
    }
  }

  function scanStraightLine(stmt, derived, urlVars) {
    if (!stmt) {
      return;
    }

    if (ts.isBlock(stmt)) {
      const localDerived = new Set(derived);
      const localUrlVars = new Set(urlVars);

      for (const s of stmt.statements) {
        if (ts.isVariableStatement(s)) {
          for (const decl of s.declarationList.declarations) {
            if (ts.isIdentifier(decl.name) && decl.initializer) {
              const init = unwrapExpr(decl.initializer);

              if (init && !ts.isConditionalExpression(init) && isDirectTargetUrlArg(init, loopVarNames, localDerived)) {
                localDerived.add(decl.name.text);
              }

              if (hasReadiness && init && init.getText().includes('page.url()')) {
                localUrlVars.add(decl.name.text);
              }
            }
          }

          continue;
        }

        scanStraightLine(s, localDerived, localUrlVars);
      }

      return;
    }

    if (ts.isTryStatement(stmt) && !stmt.catchClause) {
      scanStraightLine(stmt.tryBlock, derived, urlVars);

      return;
    }

    if (ts.isIfStatement(stmt)) {
      const cv = evalPureVal(stmt.expression, env, tainted);

      if (cv?.kind === 'prim') {
        if (cv.value) {
          scanStraightLine(stmt.thenStatement, derived, urlVars);
        } else if (stmt.elseStatement) {
          scanStraightLine(stmt.elseStatement, derived, urlVars);
        }

        return;
      }

      const condIds = collectReferencedIdents(stmt.expression);

      if ([...condIds].some(id => loopVarNames.has(id))) {
        checkStraightLineBranchAsserts(stmt.thenStatement, derived, urlVars);

        if (stmt.elseStatement) {
          checkStraightLineBranchAsserts(stmt.elseStatement, derived, urlVars);
        }
      }

      return;
    }

    if (ts.isExpressionStatement(stmt)) {
      const expr = unwrapExpr(stmt.expression);

      if (!expr || !ts.isAwaitExpression(expr)) {
        return;
      }

      const target = unwrapExpr(expr.expression);

      if (!target || !ts.isCallExpression(target)) {
        return;
      }

      const callee = unwrapExpr(target.expression);
      const prop = staticPropKey(callee);

      if (prop === 'goto' && !gotoInfo) {
        const recv = callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))
          ? unwrapExpr(callee.expression)
          : null;
        const pageId = recv && ts.isIdentifier(recv) ? lookupScopeVar(pageScope, recv.text) : null;
        const urlArg = target.arguments[0];

        if (urlArg && pageId && isDirectTargetUrlArg(urlArg, loopVarNames, derived)) {
          gotoInfo = {
            pageId,
            hasSettingsUrl: hasSettingsTabUrlLiteral(urlArg),
          };
        }

        return;
      }

      if (prop === 'check' && callee && ts.isPropertyAccessExpression(callee)) {
        const recv = unwrapExpr(callee.expression);

        if (recv && ts.isIdentifier(recv) && loopVarNames.has(recv.text)) {
          hasReadiness = true;
        }
      }

      if (prop === 'toHaveURL') {
        checkToHaveUrlAssert(target, derived);
      }
    }
  }

  scanStraightLine(node, new Set(loopVarNames), new Set());

  if (!gotoInfo) {
    return null;
  }

  return {
    ...gotoInfo,
    hasReadiness,
    hasSectionUrlAssert,
    hasTabUrlAssert,
  };
}

function isPlaywrightLocatorExpr(expr, loopVarNames) {
  const u = unwrapExpr(expr);

  if (!u || !ts.isCallExpression(u)) {
    return false;
  }

  const prop = staticPropKey(u.expression);

  if (!prop || !/^(?:locator|getBy[A-Z])/.test(prop)) {
    return false;
  }

  const ids = collectReferencedIdents(u);

  return [...ids].some(id => loopVarNames.has(id));
}

function hasStraightLineModuleExpect(node, loopVarNames) {
  let found = false;

  function scan(stmt, locatorVars) {
    if (found || !stmt) {
      return;
    }

    if (ts.isBlock(stmt)) {
      const localLocators = new Set(locatorVars);

      for (const s of stmt.statements) {
        if (ts.isVariableStatement(s)) {
          for (const decl of s.declarationList.declarations) {
            if (ts.isIdentifier(decl.name) && decl.initializer && isPlaywrightLocatorExpr(decl.initializer, loopVarNames)) {
              localLocators.add(decl.name.text);
            }
          }

          continue;
        }

        scan(s, localLocators);
      }

      return;
    }

    if (ts.isTryStatement(stmt) && !stmt.catchClause) {
      scan(stmt.tryBlock, locatorVars);

      return;
    }

    if (ts.isExpressionStatement(stmt)) {
      const expr = unwrapExpr(stmt.expression);

      if (!expr || !ts.isAwaitExpression(expr)) {
        return;
      }

      const call = unwrapExpr(expr.expression);

      if (!call || !ts.isCallExpression(call)) {
        return;
      }

      const callee = unwrapExpr(call.expression);

      if (callee && ts.isPropertyAccessExpression(callee)) {
        const expectCall = unwrapExpr(callee.expression);

        if (
          expectCall
          && ts.isCallExpression(expectCall)
          && ts.isIdentifier(unwrapExpr(expectCall.expression))
          && unwrapExpr(expectCall.expression).text === 'expect'
          && expectCall.arguments[0]
        ) {
          const arg0 = unwrapExpr(expectCall.arguments[0]);

          if (arg0 && ((ts.isIdentifier(arg0) && locatorVars.has(arg0.text)) || isPlaywrightLocatorExpr(arg0, loopVarNames))) {
            found = true;
          }
        }
      }
    }
  }

  scan(node, new Set());

  return found;
}

function isNeverSettlingPromiseExpr(expr) {
  const u = unwrapExpr(expr);

  if (!u || !ts.isNewExpression(u) || !u.arguments || u.arguments.length < 1) {
    return false;
  }

  const ctor = unwrapExpr(u.expression);

  if (!ctor || !ts.isIdentifier(ctor) || ctor.text !== 'Promise') {
    return false;
  }

  const exec = unwrapExpr(u.arguments[0]);

  if (!exec || (!ts.isArrowFunction(exec) && !ts.isFunctionExpression(exec))) {
    return false;
  }

  if (exec.parameters.length === 0) {
    return true;
  }

  const resolveParam = exec.parameters[0].name;

  if (!ts.isIdentifier(resolveParam)) {
    return false;
  }

  const refs = collectReferencedIdents(exec.body);

  return !refs.has(resolveParam.text);
}

function stmtCanExitWithoutThrow(stmt, env = null, tainted = null) {
  if (!stmt) {
    return false;
  }

  if (ts.isFunctionExpression(stmt) || ts.isArrowFunction(stmt) || ts.isFunctionDeclaration(stmt)) {
    return false;
  }

  if (ts.isReturnStatement(stmt) || ts.isBreakStatement(stmt) || ts.isContinueStatement(stmt)) {
    return true;
  }

  if (ts.isThrowStatement(stmt)) {
    return false;
  }

  if (ts.isBlock(stmt)) {
    for (const s of stmt.statements) {
      if (blockAlwaysThrows(s, env, tainted)) {
        return false;
      }

      if (stmtCanExitWithoutThrow(s, env, tainted)) {
        return true;
      }
    }

    return false;
  }

  if (ts.isIfStatement(stmt)) {
    const cv = env && tainted ? evalPureVal(stmt.expression, env, tainted) : null;

    if (cv?.kind === 'prim') {
      return cv.value
        ? stmtCanExitWithoutThrow(stmt.thenStatement, env, tainted)
        : Boolean(stmt.elseStatement && stmtCanExitWithoutThrow(stmt.elseStatement, env, tainted));
    }

    return stmtCanExitWithoutThrow(stmt.thenStatement, env, tainted)
      || Boolean(stmt.elseStatement && stmtCanExitWithoutThrow(stmt.elseStatement, env, tainted));
  }

  if (ts.isLabeledStatement(stmt)) {
    return stmtCanExitWithoutThrow(stmt.statement, env, tainted);
  }

  if (ts.isTryStatement(stmt)) {
    return stmtCanExitWithoutThrow(stmt.tryBlock, env, tainted)
      || Boolean(stmt.catchClause && stmtCanExitWithoutThrow(stmt.catchClause.block, env, tainted))
      || Boolean(stmt.finallyBlock && stmtCanExitWithoutThrow(stmt.finallyBlock, env, tainted));
  }

  if (ts.isSwitchStatement(stmt)) {
    return stmt.caseBlock.clauses.some(cl => cl.statements.some(s => stmtCanExitWithoutThrow(s, env, tainted)));
  }

  if (ts.isForStatement(stmt) || ts.isForOfStatement(stmt) || ts.isForInStatement(stmt) || ts.isWhileStatement(stmt) || ts.isDoStatement(stmt)) {
    return stmtCanExitWithoutThrow(stmt.statement, env, tainted);
  }

  return false;
}

function blockAlwaysThrows(stmt, env = null, tainted = null) {
  if (!stmt) {
    return false;
  }

  if (ts.isThrowStatement(stmt)) {
    return true;
  }

  if (ts.isBlock(stmt)) {
    for (const s of stmt.statements) {
      if (blockAlwaysThrows(s, env, tainted)) {
        return true;
      }

      if (stmtCanExitWithoutThrow(s, env, tainted)) {
        return false;
      }
    }

    return false;
  }

  if (ts.isIfStatement(stmt)) {
    const cv = env && tainted ? evalPureVal(stmt.expression, env, tainted) : null;

    if (cv?.kind === 'prim') {
      return cv.value
        ? blockAlwaysThrows(stmt.thenStatement, env, tainted)
        : Boolean(stmt.elseStatement && blockAlwaysThrows(stmt.elseStatement, env, tainted));
    }

    return Boolean(stmt.elseStatement && blockAlwaysThrows(stmt.thenStatement, env, tainted) && blockAlwaysThrows(stmt.elseStatement, env, tainted));
  }

  if (ts.isLabeledStatement(stmt)) {
    return blockAlwaysThrows(stmt.statement, env, tainted);
  }

  if (ts.isTryStatement(stmt)) {
    if (stmt.finallyBlock && blockAlwaysThrows(stmt.finallyBlock, env, tainted)) {
      return true;
    }

    if (stmt.catchClause) {
      return blockAlwaysThrows(stmt.tryBlock, env, tainted) && blockAlwaysThrows(stmt.catchClause.block, env, tainted);
    }

    return blockAlwaysThrows(stmt.tryBlock, env, tainted);
  }

  return false;
}

function callbackAlwaysThrows(argExpr, env, tainted, fns) {
  const u = unwrapExpr(argExpr);

  if (!u) {
    return false;
  }

  let fnNode = null;

  if (ts.isArrowFunction(u) || ts.isFunctionExpression(u)) {
    fnNode = u;
  } else if (ts.isIdentifier(u) && fns && fns.has(u.text)) {
    fnNode = fns.get(u.text).fn;
  }

  if (!fnNode || !ts.isBlock(fnNode.body)) {
    return false;
  }

  return blockAlwaysThrows(fnNode.body, env, tainted);
}

function isPromiseRejectExpr(expr, env, tainted) {
  const u = unwrapExpr(expr);

  if (!u) {
    return false;
  }

  if (ts.isCallExpression(u)) {
    const chain = staticMemberChain(u.expression);

    if (chain && chain.length === 2 && chain[0] === 'Promise' && chain[1] === 'reject') {
      return true;
    }
  }

  if (ts.isIdentifier(u) && !tainted.has(u.text)) {
    const bound = env.get(u.text);

    if (bound?.kind === 'rejectedPromise') {
      return true;
    }
  }

  return false;
}

function makeLexicalScope(parent = null, initialNames = []) {
  const bindings = new Map();

  for (const name of initialNames) {
    bindings.set(name, null);
  }

  return { bindings, parent };
}

function declareScopeVar(scope, name, value) {
  if (scope) {
    scope.bindings.set(name, value ?? null);
  }
}

function assignScopeVar(scope, name, value) {
  let cur = scope;

  while (cur) {
    if (cur.bindings.has(name)) {
      cur.bindings.set(name, value ?? null);

      return;
    }

    cur = cur.parent;
  }
}

function lookupScopeVar(scope, name) {
  let cur = scope;

  while (cur) {
    if (cur.bindings.has(name)) {
      return cur.bindings.get(name);
    }

    cur = cur.parent;
  }

  return null;
}

function scanPossibleAbruptExits(rootNode, env, tainted, fns, insideTryCatch, initialLoopDepth = 0, initialSwitchDepth = 0) {
  const result = {
    canReturn: false,
    canThrow: false,
    canBreakEnclosing: false,
    breakLabels: new Set(),
    canContinueEnclosing: false,
    contLabels: new Set(),
  };

  function visit(node, loopDepth, switchDepth, catchDepth, internalLabels) {
    if (!node) {
      return;
    }

    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isFunctionDeclaration(node)) {
      return;
    }

    if (ts.isReturnStatement(node)) {
      result.canReturn = true;

      return;
    }

    if (ts.isThrowStatement(node)) {
      if (insideTryCatch && catchDepth === 0) {
        result.canThrow = true;
      }

      return;
    }

    if (ts.isBreakStatement(node)) {
      if (!node.label) {
        if (loopDepth === 0 && switchDepth === 0) {
          result.canBreakEnclosing = true;
        }
      } else if (!internalLabels.has(node.label.text)) {
        result.canBreakEnclosing = true;
        result.breakLabels.add(node.label.text);
      }

      return;
    }

    if (ts.isContinueStatement(node)) {
      if (!node.label) {
        if (loopDepth === 0) {
          result.canContinueEnclosing = true;
        }
      } else if (!internalLabels.has(node.label.text)) {
        result.canContinueEnclosing = true;
        result.contLabels.add(node.label.text);
      }

      return;
    }

    if (ts.isIfStatement(node)) {
      const cond = evalPureVal(node.expression, env, tainted);

      if (cond?.kind === 'prim') {
        if (cond.value) {
          visit(node.thenStatement, loopDepth, switchDepth, catchDepth, internalLabels);
        } else if (node.elseStatement) {
          visit(node.elseStatement, loopDepth, switchDepth, catchDepth, internalLabels);
        }

        return;
      }
    }

    if (ts.isLabeledStatement(node)) {
      const nextLabels = new Set(internalLabels);

      nextLabels.add(node.label.text);
      visit(node.statement, loopDepth, switchDepth, catchDepth, nextLabels);

      return;
    }

    if (ts.isTryStatement(node)) {
      visit(node.tryBlock, loopDepth, switchDepth, node.catchClause ? catchDepth + 1 : catchDepth, internalLabels);

      if (node.catchClause) {
        visit(node.catchClause.block, loopDepth, switchDepth, catchDepth, internalLabels);
      }

      if (node.finallyBlock) {
        visit(node.finallyBlock, loopDepth, switchDepth, catchDepth, internalLabels);
      }

      return;
    }

    if (ts.isCallExpression(node) && insideTryCatch && catchDepth === 0 && fns) {
      const callee = unwrapExpr(node.expression);

      if (callee && ts.isIdentifier(callee) && fns.has(callee.text)) {
        const entry = fns.get(callee.text);

        if (hasUncaughtThrow(entry.fn.body)) {
          result.canThrow = true;
        }
      }
    }

    const nextLoopDepth = (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node))
      ? loopDepth + 1
      : loopDepth;
    const nextSwitchDepth = ts.isSwitchStatement(node) ? switchDepth + 1 : switchDepth;

    ts.forEachChild(node, child => visit(child, nextLoopDepth, nextSwitchDepth, catchDepth, internalLabels));
  }

  visit(rootNode, initialLoopDepth, initialSwitchDepth, 0, new Set());

  return result;
}

function hasUncaughtThrow(body) {
  let found = false;

  function scan(node, catchDepth) {
    if (found || !node) {
      return;
    }

    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isFunctionDeclaration(node)) {
      return;
    }

    if (ts.isThrowStatement(node) && catchDepth === 0) {
      found = true;

      return;
    }

    if (ts.isTryStatement(node)) {
      scan(node.tryBlock, node.catchClause ? catchDepth + 1 : catchDepth);

      if (node.catchClause) {
        scan(node.catchClause.block, catchDepth);
      }

      if (node.finallyBlock) {
        scan(node.finallyBlock, catchDepth);
      }

      return;
    }

    ts.forEachChild(node, child => scan(child, catchDepth));
  }

  scan(body, 0);

  return found;
}

function analyzeSpecAst(filePath, content) {
  const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const tainted = collectTaintedNames(sf);
  const allCallables = collectAllCallableBindings(sf);
  const baseSurface = filePath === SURFACE_SPEC ? createSurfaceState(sf) : null;
  const imports = new Set();
  const pwTestNames = new Set();
  const guardHelperNames = new Set();
  const settingsNavHelperNames = new Set();
  const rootConstInits = collectPureConstMap(sf);
  const rootEnv = new Map();
  const rootFns = new Map();
  let hasForbiddenTestCall = false;
  let hasForbiddenTestConfig = false;
  let hasForceTrue = false;
  let hasWaitForTimeout = false;

  const isTrustedGuardSource = mod => /^(?:\.\.?\/)+e2e-helpers(?:\.(?:js|ts|mjs|mts))?$/.test(mod);
  const isTrustedSettingsNavSource = mod => /^(?:\.\.?\/)+settings-nav-helpers(?:\.(?:js|ts|mjs|mts))?$/.test(mod);
  const isTrustedSectionPathsSource = mod => /\/section-paths(?:\.(?:js|ts|mjs|mts))?$/.test(mod);
  const isTrustedSettingsNavRegistrySource = mod => /\/settings-nav(?:\.(?:js|ts|mjs|mts))?$/.test(mod);
  const isTrustedSmartModulesSource = mod => /\/price-lists-settings-schemas(?:\.(?:js|ts|mjs|mts))?$/.test(mod);
  const canonicalSurfaceImports = new Set();

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause) {
      const mod = ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : '';

      if (stmt.importClause.name) {
        imports.add(stmt.importClause.name.text);

        if (mod === '@playwright/test') {
          pwTestNames.add(stmt.importClause.name.text);
        }
      }

      if (mod === '@playwright/test' && stmt.importClause.namedBindings && ts.isNamespaceImport(stmt.importClause.namedBindings)) {
        hasForbiddenTestCall = true;
      }

      if (stmt.importClause.namedBindings && ts.isNamedImports(stmt.importClause.namedBindings)) {
        for (const el of stmt.importClause.namedBindings.elements) {
          const orig = el.propertyName ? el.propertyName.text : el.name.text;

          imports.add(el.name.text);

          if (mod === '@playwright/test' && orig === 'test') {
            pwTestNames.add(el.name.text);
          }

          if (orig === 'attachBrowserErrorGuards' && isTrustedGuardSource(mod)) {
            guardHelperNames.add(el.name.text);
          }

          if ((orig === 'enterSettings' || orig === 'pickSettingsLink') && isTrustedSettingsNavSource(mod)) {
            settingsNavHelperNames.add(el.name.text);
          }

          if (orig === 'SECTION_PATHS' && el.name.text === 'SECTION_PATHS' && isTrustedSectionPathsSource(mod)) {
            canonicalSurfaceImports.add('SECTION_PATHS');
          }

          if (orig === 'SETTINGS_NAV_GROUPS' && el.name.text === 'SETTINGS_NAV_GROUPS' && isTrustedSettingsNavRegistrySource(mod)) {
            canonicalSurfaceImports.add('SETTINGS_NAV_GROUPS');
          }

          if (orig === 'smartModulesSchema' && el.name.text === 'smartModulesSchema' && isTrustedSmartModulesSource(mod)) {
            canonicalSurfaceImports.add('smartModulesSchema');
          }
        }
      }
    }

    if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body && !tainted.has(stmt.name.text)) {
      rootFns.set(stmt.name.text, { fn: stmt, env: rootEnv, fns: rootFns, guardScope: null, pageScope: null });
    }
  }

  const SURFACE_REGISTRY_NAMES = new Set(['SECTION_PATHS', 'SETTINGS_NAV_GROUPS', 'smartModulesSchema']);
  let hasShadowedSurfaceRegistry = false;

  if (filePath === SURFACE_SPEC) {
    const checkSurfaceShadow = n => {
      if (hasShadowedSurfaceRegistry || !n) {
        return;
      }

      if (ts.isVariableDeclaration(n)) {
        const names = new Set();

        addBindingNames(n.name, names);

        if ([...names].some(nm => SURFACE_REGISTRY_NAMES.has(nm))) {
          hasShadowedSurfaceRegistry = true;

          return;
        }
      } else if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) && n.name && SURFACE_REGISTRY_NAMES.has(n.name.text)) {
        hasShadowedSurfaceRegistry = true;

        return;
      } else if (ts.isParameter(n)) {
        const names = new Set();

        addBindingNames(n.name, names);

        if ([...names].some(nm => SURFACE_REGISTRY_NAMES.has(nm))) {
          hasShadowedSurfaceRegistry = true;

          return;
        }
      }

      ts.forEachChild(n, checkSurfaceShadow);
    };

    checkSurfaceShadow(sf);
  }

  const testAliases = new Set(pwTestNames);
  const testUseAliases = new Set();
  const testConfigureAliases = new Set();
  const infoAliases = new Set();
  const verifiedExtendNames = new Set();
  const shadowedTestNames = new Set();

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      shadowedTestNames.add(stmt.name.text);
    }
  }

  function isTestExtendExpr(expr) {
    const u = unwrapExpr(expr);

    if (!u || !ts.isCallExpression(u)) {
      return false;
    }

    const callee = unwrapExpr(u.expression);

    if (!callee || (!ts.isPropertyAccessExpression(callee) && !ts.isElementAccessExpression(callee))) {
      return false;
    }

    if (staticPropKey(callee) !== 'extend') {
      return false;
    }

    const base = unwrapExpr(callee.expression);

    if (base && ts.isIdentifier(base) && testAliases.has(base.text)) {
      return true;
    }

    return isTestExtendExpr(base);
  }

  function isTestInfoCall(expr) {
    const u = unwrapExpr(expr);

    if (!u || !ts.isCallExpression(u)) {
      return false;
    }

    const chain = staticMemberChain(u.expression);

    return Boolean(chain && chain.length === 2 && testAliases.has(chain[0]) && chain[1] === 'info');
  }

  function extractHygieneCallbacks(callNode, isStepCall) {
    const indices = isStepCall
      ? (callNode.arguments.length >= 2 ? [1, 0] : [0])
      : Array.from({ length: callNode.arguments.length }, (_, k) => callNode.arguments.length - 1 - k);

    for (const idx of indices) {
      if (idx < 0 || idx >= callNode.arguments.length) {
        continue;
      }

      const arg = unwrapExpr(callNode.arguments[idx]);

      if (arg && (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) {
        return [arg];
      }

      if (arg && ts.isIdentifier(arg) && allCallables.has(arg.text)) {
        return [...allCallables.get(arg.text)];
      }
    }

    return [];
  }

  function hasForbiddenTestAnnotation(callNode) {
    if (callNode.arguments.length < 2) {
      return false;
    }

    const candidateArgs = [];

    if (callNode.arguments.length >= 3) {
      candidateArgs.push(callNode.arguments[1]);
    } else if (callNode.arguments.length === 2) {
      const a0 = unwrapExpr(callNode.arguments[0]);

      if (a0 && ts.isObjectLiteralExpression(a0)) {
        candidateArgs.push(a0);
      }
    }

    for (const optsArg of candidateArgs) {
      const optsObj = resolveObjectExpr(optsArg, rootConstInits);

      if (!optsObj) {
        return true;
      }

      const tmpErrs = [];
      const optsProps = resolveObjectProps(optsObj, rootConstInits, tmpErrs, '');

      if (tmpErrs.length > 0) {
        return true;
      }

      if (!optsProps.has('annotation')) {
        continue;
      }

      const annNode = optsProps.get('annotation');
      const annArr = resolveArrayExpr(annNode, rootConstInits);
      const entries = annArr ? resolveArrayElements(annArr, rootConstInits, tmpErrs, '') : [annNode];

      if (tmpErrs.length > 0) {
        return true;
      }

      for (const entry of entries) {
        const annObj = resolveObjectExpr(entry, rootConstInits);

        if (!annObj) {
          return true;
        }

        const annProps = resolveObjectProps(annObj, rootConstInits, tmpErrs, '');

        if (tmpErrs.length > 0) {
          return true;
        }

        const typeStr = resolveStaticString(annProps.get('type'), rootConstInits);

        if (typeStr === null || FORBIDDEN_TEST_MODIFIERS.has(typeStr)) {
          return true;
        }
      }
    }

    return false;
  }

  const allConstInits = new Map();
  const duplicateConstNames = new Set();
  const allConstFalseNames = new Set();

  function collectFileConstBindings(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const name = node.name.text;
      const isConstDecl = Boolean(
        node.parent
        && ts.isVariableDeclarationList(node.parent)
        && (node.parent.flags & ts.NodeFlags.Const),
      );

      if (isConstDecl && node.initializer && !tainted.has(name) && !duplicateConstNames.has(name)) {
        if (allConstInits.has(name)) {
          allConstInits.delete(name);
          allConstFalseNames.delete(name);
          duplicateConstNames.add(name);
        } else {
          allConstInits.set(name, node.initializer);

          if (unwrapExpr(node.initializer)?.kind === ts.SyntaxKind.FalseKeyword) {
            allConstFalseNames.add(name);
          }
        }
      } else {
        allConstInits.delete(name);
        allConstFalseNames.delete(name);
        duplicateConstNames.add(name);
      }
    }

    ts.forEachChild(node, collectFileConstBindings);
  }

  collectFileConstBindings(sf);

  function isProvenFalseForceExpr(expr) {
    const u = unwrapExpr(expr);

    if (!u) {
      return false;
    }

    if (u.kind === ts.SyntaxKind.FalseKeyword) {
      return true;
    }

    if (ts.isIdentifier(u) && allConstFalseNames.has(u.text)) {
      return true;
    }

    return false;
  }

  function seedAliases(node) {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrapExpr(node.initializer);
      const initChain = staticMemberChain(init, allConstInits);

      if (isTestExtendExpr(init)) {
        if (ts.isIdentifier(node.name)) {
          testAliases.add(node.name.text);
          pwTestNames.add(node.name.text);
          verifiedExtendNames.add(node.name.text);
        }

        if (ts.isObjectBindingPattern(node.name)) {
          for (const el of node.name.elements) {
            if (ts.isBindingElement(el)) {
              const propKey = el.propertyName ? propNameText(el.propertyName, rootConstInits) : (ts.isIdentifier(el.name) ? el.name.text : null);

              if (propKey === 'describe' && ts.isIdentifier(el.name)) {
                testAliases.add(el.name.text);
              }

              if (propKey === 'use' && ts.isIdentifier(el.name)) {
                testUseAliases.add(el.name.text);
              }

              if (propKey === 'configure' && ts.isIdentifier(el.name)) {
                testConfigureAliases.add(el.name.text);
              }
            }
          }
        }
      } else if (initChain && testAliases.has(initChain[0])) {
        if (ts.isIdentifier(node.name)) {
          const last = initChain[initChain.length - 1];

          if (initChain.length === 1 || last === 'describe' || last === 'test') {
            testAliases.add(node.name.text);
          } else if (last === 'use') {
            testUseAliases.add(node.name.text);
          } else if (last === 'configure') {
            testConfigureAliases.add(node.name.text);
          }
        }

        if (ts.isObjectBindingPattern(node.name) && (initChain.length === 1 || initChain[1] === 'describe' || initChain[1] === 'test')) {
          for (const el of node.name.elements) {
            if (ts.isBindingElement(el)) {
              const propKey = el.propertyName ? propNameText(el.propertyName, rootConstInits) : (ts.isIdentifier(el.name) ? el.name.text : null);

              if ((propKey === 'describe' || propKey === 'test') && ts.isIdentifier(el.name)) {
                testAliases.add(el.name.text);
              }

              if (propKey === 'use' && ts.isIdentifier(el.name)) {
                testUseAliases.add(el.name.text);
              }

              if (propKey === 'configure' && ts.isIdentifier(el.name)) {
                testConfigureAliases.add(el.name.text);
              }
            }
          }
        }
      } else if (init && ts.isIdentifier(init)) {
        if (ts.isIdentifier(node.name) && testUseAliases.has(init.text)) {
          testUseAliases.add(node.name.text);
        }

        if (ts.isIdentifier(node.name) && testConfigureAliases.has(init.text)) {
          testConfigureAliases.add(node.name.text);
        }
      }

      if (isTestInfoCall(init) || (init && ts.isIdentifier(init) && infoAliases.has(init.text))) {
        if (ts.isIdentifier(node.name)) {
          infoAliases.add(node.name.text);
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const chain = staticMemberChain(node.expression);
      const prop = staticPropKey(node.expression);

      if (chain && testAliases.has(chain[0]) && (chain.length === 1 || (chain.length === 2 && HOOK_METHODS.has(chain[1])))) {
        for (const cb of extractHygieneCallbacks(node, false)) {
          if (cb.parameters[1] && ts.isIdentifier(cb.parameters[1].name)) {
            infoAliases.add(cb.parameters[1].name.text);
          }
        }
      }

      if (prop === 'step') {
        for (const cb of extractHygieneCallbacks(node, true)) {
          if (cb.parameters[0] && ts.isIdentifier(cb.parameters[0].name)) {
            infoAliases.add(cb.parameters[0].name.text);
          }
        }
      }
    }

    ts.forEachChild(node, seedAliases);
  }

  function checkInfoParamBinding(paramName) {
    if (ts.isIdentifier(paramName)) {
      infoAliases.add(paramName.text);
    } else if (ts.isObjectBindingPattern(paramName)) {
      for (const el of paramName.elements) {
        if (ts.isBindingElement(el)) {
          const pk = el.propertyName ? propNameText(el.propertyName, rootConstInits) : (ts.isIdentifier(el.name) ? el.name.text : null);

          if (pk && FORBIDDEN_TEST_MODIFIERS.has(pk)) {
            hasForbiddenTestCall = true;
          }
        }
      }
    }
  }

  const FORCE_SINGLE_OPT_METHODS = new Set(['click', 'dblclick', 'tap', 'hover', 'check', 'uncheck']);

  function isSafeStaticOptionObject(expr) {
    const u = unwrapExpr(expr);

    if (!u) {
      return false;
    }

    if (u.kind === ts.SyntaxKind.UndefinedKeyword) {
      return true;
    }

    if (ts.isObjectLiteralExpression(u)) {
      for (const prop of u.properties) {
        if (ts.isSpreadAssignment(prop)) {
          return false;
        }
      }

      return true;
    }

    return false;
  }

  function hasForbiddenSpecUseConfig(argExpr) {
    const u = unwrapExpr(argExpr);

    if (!u) {
      return true;
    }

    if (ts.isIdentifier(u) && allConstInits.has(u.text)) {
      return hasForbiddenSpecUseConfig(allConstInits.get(u.text));
    }

    if (!ts.isObjectLiteralExpression(u)) {
      return true;
    }

    for (const prop of u.properties) {
      if (ts.isSpreadAssignment(prop)) {
        return true;
      }

      if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
        const pk = ts.isShorthandPropertyAssignment(prop) ? prop.name.text : propNameText(prop.name, allConstInits);

        if (pk === null || pk === 'baseURL') {
          return true;
        }
      }
    }

    return false;
  }

  function hasForbiddenSpecConfigure(argExpr) {
    const u = unwrapExpr(argExpr);

    if (!u) {
      return true;
    }

    if (ts.isIdentifier(u) && allConstInits.has(u.text)) {
      return hasForbiddenSpecConfigure(allConstInits.get(u.text));
    }

    if (!ts.isObjectLiteralExpression(u)) {
      return true;
    }

    for (const prop of u.properties) {
      if (ts.isSpreadAssignment(prop)) {
        return true;
      }

      if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
        const pk = ts.isShorthandPropertyAssignment(prop) ? prop.name.text : propNameText(prop.name, allConstInits);

        if (pk === null) {
          return true;
        }

        if (pk === 'retries') {
          const val = ts.isShorthandPropertyAssignment(prop) ? prop.name : prop.initializer;

          if (!isNumericLiteralValue(val, 0)) {
            return true;
          }
        }
      }
    }

    return false;
  }

  function scanHygiene(node) {
    if (ts.isPropertyAssignment(node) && propNameText(node.name, allConstInits) === 'force') {
      if (!isProvenFalseForceExpr(node.initializer)) {
        hasForceTrue = true;
      }
    }

    if (ts.isShorthandPropertyAssignment(node) && node.name.text === 'force') {
      if (!allConstFalseNames.has('force')) {
        hasForceTrue = true;
      }
    }

    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const lhs = unwrapExpr(node.left);

      if (lhs && (ts.isPropertyAccessExpression(lhs) || ts.isElementAccessExpression(lhs))) {
        if (staticPropKey(lhs, allConstInits) === 'force' && !isProvenFalseForceExpr(node.right)) {
          hasForceTrue = true;
        }
      }
    }

    if (ts.isBindingElement(node)) {
      const bk = node.propertyName ? propNameText(node.propertyName, allConstInits) : (ts.isIdentifier(node.name) ? node.name.text : null);

      if (bk === 'waitForTimeout') {
        hasWaitForTimeout = true;
      }
    }

    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrapExpr(node.initializer);
      const initChain = staticMemberChain(init, allConstInits);

      if (isTestExtendExpr(init)) {
        if (ts.isIdentifier(node.name)) {
          testAliases.add(node.name.text);
          pwTestNames.add(node.name.text);
          verifiedExtendNames.add(node.name.text);
        }

        if (ts.isObjectBindingPattern(node.name)) {
          for (const el of node.name.elements) {
            if (ts.isBindingElement(el)) {
              const propKey = el.propertyName ? propNameText(el.propertyName, allConstInits) : (ts.isIdentifier(el.name) ? el.name.text : null);

              if (propKey && FORBIDDEN_TEST_MODIFIERS.has(propKey)) {
                hasForbiddenTestCall = true;
              }

              if (propKey === 'describe' && ts.isIdentifier(el.name)) {
                testAliases.add(el.name.text);
              }

              if (propKey === 'use' && ts.isIdentifier(el.name)) {
                testUseAliases.add(el.name.text);
              }

              if (propKey === 'configure' && ts.isIdentifier(el.name)) {
                testConfigureAliases.add(el.name.text);
              }
            }
          }
        }
      } else if (initChain && testAliases.has(initChain[0])) {
        if (initChain.slice(1).some(part => FORBIDDEN_TEST_MODIFIERS.has(part))) {
          hasForbiddenTestCall = true;
        }

        if (ts.isIdentifier(node.name)) {
          const last = initChain[initChain.length - 1];

          if (initChain.length === 1 || last === 'describe' || last === 'test') {
            testAliases.add(node.name.text);
          } else if (last === 'use') {
            testUseAliases.add(node.name.text);
          } else if (last === 'configure') {
            testConfigureAliases.add(node.name.text);
          }
        }

        if (ts.isObjectBindingPattern(node.name) && (initChain.length === 1 || initChain[1] === 'describe' || initChain[1] === 'test')) {
          for (const el of node.name.elements) {
            if (ts.isBindingElement(el)) {
              const propKey = el.propertyName ? propNameText(el.propertyName, allConstInits) : (ts.isIdentifier(el.name) ? el.name.text : null);

              if (propKey && FORBIDDEN_TEST_MODIFIERS.has(propKey)) {
                hasForbiddenTestCall = true;
              }

              if ((propKey === 'describe' || propKey === 'test') && ts.isIdentifier(el.name)) {
                testAliases.add(el.name.text);
              }

              if (propKey === 'use' && ts.isIdentifier(el.name)) {
                testUseAliases.add(el.name.text);
              }

              if (propKey === 'configure' && ts.isIdentifier(el.name)) {
                testConfigureAliases.add(el.name.text);
              }
            }
          }
        }
      }

      if (isTestInfoCall(init) || (init && ts.isIdentifier(init) && infoAliases.has(init.text))) {
        checkInfoParamBinding(node.name);
      }
    }

    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const prop = staticPropKey(node, allConstInits);
      const chain = staticMemberChain(node, allConstInits);
      const recvChain = staticMemberChain(node.expression, allConstInits);
      const isPwReceiver = Boolean(
        (recvChain && (testAliases.has(recvChain[0]) || infoAliases.has(recvChain[0])))
        || isTestExtendExpr(node.expression)
        || isTestInfoCall(node.expression),
      );

      if (ts.isElementAccessExpression(node) && isPwReceiver && prop === null) {
        hasForbiddenTestCall = true;
      }

      if (chain && testAliases.has(chain[0]) && chain.slice(1).some(part => FORBIDDEN_TEST_MODIFIERS.has(part))) {
        hasForbiddenTestCall = true;
      }

      if (prop === 'waitForTimeout') {
        hasWaitForTimeout = true;
      }

      if (prop && FORBIDDEN_TEST_MODIFIERS.has(prop) && isPwReceiver) {
        hasForbiddenTestCall = true;
      }
    }

    if (ts.isCallExpression(node)) {
      const chain = staticMemberChain(node.expression, allConstInits);
      const prop = staticPropKey(node.expression, allConstInits);

      if (chain && testAliases.has(chain[0]) && chain.slice(1).some(part => FORBIDDEN_TEST_MODIFIERS.has(part))) {
        hasForbiddenTestCall = true;
      }

      const callExpr = unwrapExpr(node.expression);
      const isAliasedUseCall = Boolean(callExpr && ts.isIdentifier(callExpr) && testUseAliases.has(callExpr.text));
      const isAliasedConfigureCall = Boolean(callExpr && ts.isIdentifier(callExpr) && testConfigureAliases.has(callExpr.text));
      const isExtendUseCall = Boolean(
        prop === 'use'
        && callExpr
        && (ts.isPropertyAccessExpression(callExpr) || ts.isElementAccessExpression(callExpr))
        && isTestExtendExpr(callExpr.expression),
      );
      const isExtendConfigureCall = Boolean(
        prop === 'configure'
        && callExpr
        && (ts.isPropertyAccessExpression(callExpr) || ts.isElementAccessExpression(callExpr))
        && (isTestExtendExpr(callExpr.expression)
          || ((ts.isPropertyAccessExpression(callExpr.expression) || ts.isElementAccessExpression(callExpr.expression))
            && staticPropKey(callExpr.expression) === 'describe'
            && isTestExtendExpr(callExpr.expression.expression))),
      );

      if ((chain && testAliases.has(chain[0]) && chain[chain.length - 1] === 'use') || isAliasedUseCall || isExtendUseCall) {
        if (hasForbiddenSpecUseConfig(node.arguments[0])) {
          hasForbiddenTestConfig = true;
        }
      }

      if ((chain && testAliases.has(chain[0]) && chain[chain.length - 1] === 'configure') || isAliasedConfigureCall || isExtendConfigureCall) {
        if (hasForbiddenSpecConfigure(node.arguments[0])) {
          hasForbiddenTestConfig = true;
        }
      }

      if (chain && chain.length === 2 && chain[0] === 'Object' && chain[1] === 'defineProperty' && node.arguments.length >= 2) {
        if (resolveStaticString(node.arguments[1], allConstInits) === 'force') {
          hasForceTrue = true;
        }
      }

      if (prop && FORCE_SINGLE_OPT_METHODS.has(prop) && node.arguments.length === 1) {
        const arg0 = unwrapExpr(node.arguments[0]);

        if (arg0 && !ts.isStringLiteral(arg0) && !ts.isNoSubstitutionTemplateLiteral(arg0) && !isSafeStaticOptionObject(arg0)) {
          hasForceTrue = true;
        }
      }

      if (prop && FORCE_SINGLE_OPT_METHODS.has(prop) && node.arguments.length === 2) {
        const arg0 = unwrapExpr(node.arguments[0]);
        const arg1 = unwrapExpr(node.arguments[1]);

        if (arg0 && (ts.isStringLiteral(arg0) || ts.isNoSubstitutionTemplateLiteral(arg0)) && arg1 && !isSafeStaticOptionObject(arg1)) {
          hasForceTrue = true;
        }
      }

      if (chain && testAliases.has(chain[0]) && (chain.length === 1 || chain[1] === 'describe')) {
        if (hasForbiddenTestAnnotation(node)) {
          hasForbiddenTestCall = true;
        }
      }

      if (chain && testAliases.has(chain[0]) && (chain.length === 1 || (chain.length === 2 && HOOK_METHODS.has(chain[1])))) {
        for (const cb of extractHygieneCallbacks(node, false)) {
          if (cb.parameters[1]) {
            checkInfoParamBinding(cb.parameters[1].name);
          }
        }
      }

      if (prop === 'step') {
        for (const cb of extractHygieneCallbacks(node, true)) {
          if (cb.parameters[0]) {
            checkInfoParamBinding(cb.parameters[0].name);
          }
        }
      }

      if (prop === 'waitForTimeout') {
        hasWaitForTimeout = true;
      }
    }

    ts.forEachChild(node, scanHygiene);
  }

  function extractCallbackAt(callNode, argIndex, fns) {
    if (argIndex < 0 || argIndex >= callNode.arguments.length) {
      return null;
    }

    const arg = unwrapExpr(callNode.arguments[argIndex]);

    if (arg && (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) {
      return { fn: arg, env: null, fns: null, guardScope: null, pageScope: null };
    }

    if (arg && ts.isIdentifier(arg) && !tainted.has(arg.text) && fns.has(arg.text)) {
      return fns.get(arg.text);
    }

    return null;
  }

  function extractLastCallback(callNode, fns) {
    for (let i = callNode.arguments.length - 1; i >= 0; i -= 1) {
      const cb = extractCallbackAt(callNode, i, fns);

      if (cb) {
        return cb;
      }
    }

    return null;
  }

  function extractStepCallback(callNode, fns) {
    return extractCallbackAt(callNode, 1, fns) ?? extractCallbackAt(callNode, 0, fns);
  }

  const rootSuite = { beforeEach: [], afterEach: [], items: [], declaredVars: new Set() };

  function walkStmt(node, env, fns, ctx, loopLabels = new Set(), guardScope = null, pageScope = null, insideTryCatch = false) {
    if (!node) {
      return NO_FLOW;
    }

    if (ts.isFunctionDeclaration(node)) {
      if (node.name && node.body && !tainted.has(node.name.text)) {
        fns.set(node.name.text, { fn: node, env, fns, guardScope, pageScope });
      }

      return NO_FLOW;
    }

    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
      return NO_FLOW;
    }

    if (ts.isLabeledStatement(node)) {
      const labels = new Set(loopLabels);
      let cur = node;

      while (ts.isLabeledStatement(cur)) {
        labels.add(cur.label.text);
        cur = cur.statement;
      }

      const res = walkStmt(cur, env, fns, ctx, labels, guardScope, pageScope, insideTryCatch);

      if (res.flow === 'break' && [...res.breakLabels].some(lbl => labels.has(lbl))) {
        const rem = new Set([...res.breakLabels].filter(lbl => !labels.has(lbl)));

        return { flow: 'none', breakLabels: rem, contLabels: res.contLabels };
      }

      return res;
    }

    if (ts.isReturnStatement(node)) {
      let returnGuardId = null;
      let returnPageId = null;
      let returnPropGuardIds = null;

      if (node.expression) {
        const er = walkExpr(node.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch, Boolean(ctx.returnAwaited));

        if (er.flow === 'throw') {
          return er;
        }

        returnGuardId = er.guardId ?? null;
        returnPageId = er.pageId ?? null;
        returnPropGuardIds = er.propGuardIds ?? null;
      }

      return { flow: 'return', breakLabels: new Set(), contLabels: new Set(), returnGuardId, returnPageId, returnPropGuardIds };
    }

    if (ts.isThrowStatement(node)) {
      if (node.expression) {
        walkExpr(node.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);
      }

      return { flow: 'throw', definiteThrow: true, breakLabels: new Set(), contLabels: new Set() };
    }

    if (ts.isBreakStatement(node)) {
      const breakLabels = new Set();

      if (node.label) {
        breakLabels.add(node.label.text);
      }

      return { flow: 'break', breakLabels, contLabels: new Set() };
    }

    if (ts.isContinueStatement(node)) {
      const contLabels = new Set();

      if (node.label) {
        contLabels.add(node.label.text);
      }

      return { flow: 'continue', breakLabels: new Set(), contLabels };
    }

    if (ts.isBlock(node)) {
      const blockEnv = new Map(env);
      const blockFns = new Map(fns);
      const blockGuardScope = makeLexicalScope(guardScope);
      const blockPageScope = makeLexicalScope(pageScope);

      for (const stmt of node.statements) {
        if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body && !tainted.has(stmt.name.text)) {
          blockFns.set(stmt.name.text, { fn: stmt, env: blockEnv, fns: blockFns, guardScope: blockGuardScope, pageScope: blockPageScope });
        }
      }

      for (const stmt of node.statements) {
        const res = walkStmt(stmt, blockEnv, blockFns, ctx, new Set(), blockGuardScope, blockPageScope, insideTryCatch);

        if (res.flow !== 'none') {
          return res;
        }
      }

      return NO_FLOW;
    }

    if (ts.isVariableStatement(node)) {
      const isConst = Boolean(node.declarationList.flags & ts.NodeFlags.Const);

      for (const decl of node.declarationList.declarations) {
        let initGuardId = null;
        let initPageId = null;
        let initPropGuardIds = null;

        if (decl.initializer) {
          const initRes = walkExpr(decl.initializer, env, fns, ctx, guardScope, pageScope, insideTryCatch);

          if (initRes.flow === 'throw') {
            return initRes;
          }

          initGuardId = initRes.guardId ?? null;
          initPageId = initRes.pageId ?? null;
          initPropGuardIds = initRes.propGuardIds ?? null;
        }

        const val = isConst && decl.initializer ? evalPureVal(decl.initializer, env, tainted) : null;

        deleteBindings(decl.name, env, fns);

        if (ts.isIdentifier(decl.name)) {
          if (ctx.mode === 'register') {
            ctx.suite.declaredVars.add(decl.name.text);

            if (!verifiedExtendNames.has(decl.name.text)) {
              shadowedTestNames.add(decl.name.text);
            }
          }

          if (ctx.mode === 'exec') {
            declareScopeVar(guardScope, decl.name.text, initGuardId);
            declareScopeVar(pageScope, decl.name.text, initPageId);

            if (ctx.surface && decl.initializer) {
              recordSurfaceVarDecl(ctx.surface, decl.name.text, decl.initializer);
            }
          }

          if (decl.initializer && !tainted.has(decl.name.text)) {
            const init = unwrapExpr(decl.initializer);

            if (isConst && isPromiseRejectExpr(init, env, tainted)) {
              env.set(decl.name.text, { kind: 'rejectedPromise' });
              continue;
            }

            if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
              fns.set(decl.name.text, { fn: init, env, fns, guardScope, pageScope });
              continue;
            }

            if (init && ts.isIdentifier(init) && !tainted.has(init.text) && fns.has(init.text)) {
              fns.set(decl.name.text, fns.get(init.text));
              continue;
            }
          }
        } else if (ctx.mode === 'exec') {
          const names = new Set();

          addBindingNames(decl.name, names);

          for (const n of names) {
            declareScopeVar(guardScope, n, null);
            declareScopeVar(pageScope, n, null);
          }

          if (initPropGuardIds && ts.isObjectBindingPattern(decl.name)) {
            for (const el of decl.name.elements) {
              if (ts.isBindingElement(el) && ts.isIdentifier(el.name)) {
                const pk = el.propertyName ? propNameText(el.propertyName, rootConstInits) : el.name.text;

                if (pk !== null && initPropGuardIds.has(pk)) {
                  declareScopeVar(guardScope, el.name.text, initPropGuardIds.get(pk));
                }
              }
            }
          }
        }

        if (isConst) {
          bindPurePattern(decl.name, val, env, fns);
        }
      }

      return NO_FLOW;
    }

    if (ts.isExpressionStatement(node)) {
      if (ctx.mode === 'exec' && ctx.surface) {
        if (exprHasIllegalNarrowing(node.expression, ctx.surface.sectionOrigins, ctx.surface.settingsOrigins, ctx.surface.narrowedVars, ctx.surface.moduleOrigins)) {
          ctx.surface.hasNarrowing = true;
        }

        if (
          hasSubtree(node.expression, n => (
            ts.isBinaryExpression(n)
            && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
            && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
            && [...collectReferencedIdents(n.left)].some(id => (
              ctx.surface.sectionOrigins.has(id)
              || ctx.surface.settingsOrigins.has(id)
              || ctx.surface.moduleOrigins.has(id)
            ))
          ))
        ) {
          ctx.surface.hasNarrowing = true;
        }
      }

      return walkExpr(node.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);
    }

    if (ts.isIfStatement(node)) {
      const condRes = walkExpr(node.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);

      if (condRes.flow === 'throw') {
        return condRes;
      }

      const condVal = evalPureVal(node.expression, env, tainted);

      if (condVal?.kind === 'prim') {
        if (condVal.value) {
          return walkStmt(node.thenStatement, env, fns, ctx, loopLabels, guardScope, pageScope, insideTryCatch);
        }

        return node.elseStatement ? walkStmt(node.elseStatement, env, fns, ctx, loopLabels, guardScope, pageScope, insideTryCatch) : NO_FLOW;
      }

      const tFlow = walkStmt(
        node.thenStatement,
        new Map(env),
        new Map(fns),
        makeDryCtx(ctx),
        loopLabels,
        makeLexicalScope(guardScope),
        makeLexicalScope(pageScope),
        insideTryCatch,
      );
      const eFlow = node.elseStatement
        ? walkStmt(
          node.elseStatement,
          new Map(env),
          new Map(fns),
          makeDryCtx(ctx),
          loopLabels,
          makeLexicalScope(guardScope),
          makeLexicalScope(pageScope),
          insideTryCatch,
        )
        : NO_FLOW;

      if (tFlow.flow !== 'none' && eFlow.flow !== 'none') {
        if (tFlow.flow === 'throw' && eFlow.flow === 'throw') {
          return { flow: 'throw', definiteThrow: Boolean(tFlow.definiteThrow && eFlow.definiteThrow), breakLabels: new Set(), contLabels: new Set() };
        }

        return tFlow.flow === eFlow.flow ? tFlow : { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      if (tFlow.flow === 'return' || eFlow.flow === 'return') {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      if (insideTryCatch && (tFlow.flow === 'throw' || eFlow.flow === 'throw')) {
        return { flow: 'throw', definiteThrow: false, breakLabels: new Set(), contLabels: new Set() };
      }

      if (tFlow.flow === 'break' || eFlow.flow === 'break') {
        return tFlow.flow === 'break' ? tFlow : eFlow;
      }

      if (tFlow.flow === 'continue' || eFlow.flow === 'continue') {
        return tFlow.flow === 'continue' ? tFlow : eFlow;
      }

      return NO_FLOW;
    }

    if (ts.isTryStatement(node)) {
      const hasCatch = Boolean(node.catchClause);
      const swallowsCatch = Boolean(node.catchClause && !blockAlwaysThrows(node.catchClause.block, env, tainted));
      const swallowsFinally = Boolean(node.finallyBlock && stmtCanExitWithoutThrow(node.finallyBlock, env, tainted));

      if (swallowsCatch || swallowsFinally) {
        ctx.swallowDepth = (ctx.swallowDepth ?? 0) + 1;
      }

      const tryRes = walkStmt(node.tryBlock, env, fns, ctx, loopLabels, guardScope, pageScope, insideTryCatch || hasCatch);

      if (swallowsCatch || swallowsFinally) {
        ctx.swallowDepth -= 1;
      }

      let bodyRes = tryRes;

      if (tryRes.flow === 'throw' && node.catchClause) {
        if (tryRes.definiteThrow) {
          const catchEnv = new Map(env);
          const catchFns = new Map(fns);
          const catchGuardScope = makeLexicalScope(guardScope);
          const catchPageScope = makeLexicalScope(pageScope);

          if (node.catchClause.variableDeclaration) {
            deleteBindings(node.catchClause.variableDeclaration.name, catchEnv, catchFns);
          }

          if (swallowsFinally) {
            ctx.swallowDepth = (ctx.swallowDepth ?? 0) + 1;
          }

          bodyRes = walkStmt(node.catchClause.block, catchEnv, catchFns, ctx, loopLabels, catchGuardScope, catchPageScope, insideTryCatch);

          if (swallowsFinally) {
            ctx.swallowDepth -= 1;
          }
        } else {
          bodyRes = NO_FLOW;
        }
      }

      if (node.finallyBlock) {
        const finRes = walkStmt(node.finallyBlock, env, fns, ctx, loopLabels, guardScope, pageScope, insideTryCatch);

        if (finRes.flow !== 'none') {
          return finRes;
        }
      }

      return bodyRes;
    }

    if (ts.isSwitchStatement(node)) {
      const discRes = walkExpr(node.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);

      if (discRes.flow === 'throw') {
        return discRes;
      }

      const discVal = evalPureVal(node.expression, env, tainted);

      if (discVal?.kind === 'prim') {
        const clauses = node.caseBlock.clauses;
        let matchedIdx = -1;
        let defaultIdx = -1;
        let allPureKnown = true;

        for (let i = 0; i < clauses.length; i += 1) {
          const cl = clauses[i];

          if (ts.isDefaultClause(cl)) {
            defaultIdx = i;
            continue;
          }

          if (containsCallOrMutation(cl.expression)) {
            allPureKnown = false;
            break;
          }

          const cv = evalPureVal(cl.expression, env, tainted);

          if (cv?.kind !== 'prim') {
            allPureKnown = false;
            break;
          }

          if (cv.value === discVal.value) {
            matchedIdx = i;
            break;
          }
        }

        const startIdx = matchedIdx !== -1 ? matchedIdx : (allPureKnown ? defaultIdx : -1);

        if (startIdx !== -1) {
          const swEnv = new Map(env);
          const swFns = new Map(fns);
          const swGuardScope = makeLexicalScope(guardScope);
          const swPageScope = makeLexicalScope(pageScope);

          for (let i = startIdx; i < clauses.length; i += 1) {
            for (const stmt of clauses[i].statements) {
              const res = walkStmt(stmt, swEnv, swFns, ctx, new Set(), swGuardScope, swPageScope, insideTryCatch);

              if (res.flow !== 'none') {
                if (res.flow === 'break' && res.breakLabels.size === 0) {
                  return NO_FLOW;
                }

                return res;
              }
            }
          }

          return NO_FLOW;
        }
      }

      const exits = scanPossibleAbruptExits(node.caseBlock, env, tainted, fns, insideTryCatch, 0, 1);

      if (exits.canReturn) {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      if (insideTryCatch && exits.canThrow) {
        return { flow: 'throw', definiteThrow: false, breakLabels: new Set(), contLabels: new Set() };
      }

      if (exits.canContinueEnclosing) {
        return { flow: 'continue', breakLabels: new Set(), contLabels: exits.contLabels };
      }

      if (exits.canBreakEnclosing) {
        return { flow: 'break', breakLabels: exits.breakLabels, contLabels: new Set() };
      }

      return NO_FLOW;
    }

    if (ts.isForOfStatement(node) || ts.isForInStatement(node)) {
      const exprRes = walkExpr(node.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);

      if (exprRes.flow === 'throw') {
        return exprRes;
      }

      if (ts.isForOfStatement(node) && ctx.mode === 'exec' && ctx.surface && (ctx.swallowDepth ?? 0) === 0) {
        const surface = ctx.surface;
        const iterIds = collectReferencedIdents(node.expression);
        const usesSection = [...iterIds].some(id => surface.sectionOrigins.has(id));
        const usesSettings = [...iterIds].some(id => surface.settingsOrigins.has(id));
        const usesModules = hasSmartModulesShapeAccess(node.expression) || [...iterIds].some(id => surface.moduleOrigins.has(id));
        const loopVarNames = new Set();

        if (ts.isVariableDeclarationList(node.initializer)) {
          for (const d of node.initializer.declarations) {
            addBindingNames(d.name, loopVarNames);
          }
        } else {
          for (const id of collectAssignTargetIds(node.initializer)) {
            loopVarNames.add(id.text);
          }
        }

        if (usesSection || usesSettings) {
          if (exprHasIllegalNarrowing(node.expression, surface.sectionOrigins, surface.settingsOrigins, surface.narrowedVars, surface.moduleOrigins)) {
            surface.hasNarrowing = true;
          } else if (!hasLoopSkipControl(node.statement, insideTryCatch)) {
            const loopInfo = analyzeSurfaceLoopBody(node.statement, loopVarNames, pageScope, env, tainted);

            if (loopInfo && loopInfo.pageId) {
              for (const dep of surfaceTransitiveDeps(surface, iterIds)) {
                if (surface.varDeps.has(dep) && dep !== 'SECTION_PATHS' && dep !== 'SETTINGS_NAV_GROUPS') {
                  surface.traversedVars.add(dep);
                }
              }

              hasSubtree(node.statement, n => {
                if (ts.isCallExpression(n)) {
                  const callee = unwrapExpr(n.expression);
                  const prop = staticPropKey(callee);

                  if ((prop === 'add' || prop === 'push') && callee && ts.isPropertyAccessExpression(callee)) {
                    const recv = unwrapExpr(callee.expression);

                    if (recv && ts.isIdentifier(recv)) {
                      surface.loopRecordedVars.add(recv.text);
                    }
                  }
                }

                return false;
              });

              const hasBoundSectionUrls = [...iterIds].some(id => surface.sectionTargetUrlOrigins.has(id));
              const hasSettingsUrl = loopInfo.hasSettingsUrl || [...iterIds].some(id => surface.settingsTabUrlOrigins.has(id));

              surface.loopEvents.push({
                usesSection: Boolean(usesSection && hasBoundSectionUrls),
                usesSettings: Boolean(usesSettings && hasSettingsUrl),
                hasReadiness: loopInfo.hasReadiness,
                hasSectionUrlAssert: loopInfo.hasSectionUrlAssert,
                hasTabUrlAssert: loopInfo.hasTabUrlAssert,
                pageId: loopInfo.pageId,
                activeGuards: new Set(ctx.activeGuards),
                guarded: ctx.pageErrorPages.has(loopInfo.pageId),
              });
            }
          }
        }

        if (usesModules) {
          if (exprHasIllegalNarrowing(node.expression, surface.sectionOrigins, surface.settingsOrigins, surface.narrowedVars, surface.moduleOrigins)) {
            surface.hasNarrowing = true;
          } else if (!hasLoopSkipControl(node.statement, insideTryCatch) && hasStraightLineModuleExpect(node.statement, loopVarNames)) {
            for (const dep of surfaceTransitiveDeps(surface, iterIds)) {
              if (surface.varDeps.has(dep) && dep !== 'smartModulesSchema') {
                surface.traversedModuleVars.add(dep);
              }
            }

            hasSubtree(node.statement, n => {
              if (ts.isCallExpression(n)) {
                const callee = unwrapExpr(n.expression);
                const prop = staticPropKey(callee);

                if ((prop === 'add' || prop === 'push') && callee && ts.isPropertyAccessExpression(callee)) {
                  const recv = unwrapExpr(callee.expression);

                  if (recv && ts.isIdentifier(recv)) {
                    surface.moduleLoopRecordedVars.add(recv.text);
                  }
                }
              }

              return false;
            });

            surface.moduleLoopEvents.push({
              pageId: 'fixture:page',
              activeGuards: new Set(ctx.activeGuards),
              guarded: ctx.pageErrorPages.has('fixture:page'),
            });
          }
        }
      }

      const iterVal = ts.isForOfStatement(node) ? evalPureVal(node.expression, env, tainted) : null;
      const declList = ts.isVariableDeclarationList(node.initializer) ? node.initializer : null;
      const decl = declList ? declList.declarations[0] : null;
      const iterArrayExpr = ts.isForOfStatement(node) ? unwrapExpr(node.expression) : null;
      const iterArrayElems = iterArrayExpr && ts.isArrayLiteralExpression(iterArrayExpr) ? iterArrayExpr.elements : null;

      if (iterVal?.kind !== 'arr' || iterVal.elems.length === 0) {
        if (ctx.mode === 'register' && iterVal?.kind !== 'arr' && containsTestRegistrationCall(node.statement)) {
          ctx.regState.hasUnresolvedTestRegistration = true;
        }

        const exits = scanPossibleAbruptExits(node.statement, env, tainted, fns, insideTryCatch, 1, 0);

        if (exits.canReturn) {
          return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
        }

        if (insideTryCatch && exits.canThrow) {
          return { flow: 'throw', definiteThrow: false, breakLabels: new Set(), contLabels: new Set() };
        }

        if (exits.canBreakEnclosing && [...exits.breakLabels].some(lbl => !loopLabels.has(lbl))) {
          return { flow: 'break', breakLabels: new Set([...exits.breakLabels].filter(lbl => !loopLabels.has(lbl))), contLabels: new Set() };
        }

        if (exits.canContinueEnclosing && [...exits.contLabels].some(lbl => !loopLabels.has(lbl))) {
          return { flow: 'continue', breakLabels: new Set(), contLabels: new Set([...exits.contLabels].filter(lbl => !loopLabels.has(lbl))) };
        }

        return NO_FLOW;
      }

      for (let elIdx = 0; elIdx < iterVal.elems.length; elIdx += 1) {
        const elVal = iterVal.elems[elIdx];
        const iterEnv = new Map(env);
        const iterFns = new Map(fns);
        const iterGuardScope = makeLexicalScope(guardScope);
        const iterPageScope = makeLexicalScope(pageScope);

        if (decl) {
          bindPurePattern(decl.name, elVal, iterEnv, iterFns);

          if (ctx.mode === 'exec' && ts.isIdentifier(decl.name)) {
            const rawEl = iterArrayElems && iterArrayElems.length === iterVal.elems.length
              ? unwrapExpr(iterArrayElems[elIdx])
              : null;
            const elGuardId = rawEl && ts.isIdentifier(rawEl) ? lookupScopeVar(guardScope, rawEl.text) : null;
            const elPageId = rawEl && ts.isIdentifier(rawEl) ? lookupScopeVar(pageScope, rawEl.text) : null;

            declareScopeVar(iterGuardScope, decl.name.text, elGuardId);
            declareScopeVar(iterPageScope, decl.name.text, elPageId);
          }
        }

        const res = walkStmt(node.statement, iterEnv, iterFns, ctx, new Set(), iterGuardScope, iterPageScope, insideTryCatch);

        if (res.flow === 'break') {
          if (res.breakLabels.size === 0 || [...res.breakLabels].some(lbl => loopLabels.has(lbl))) {
            return NO_FLOW;
          }

          return res;
        }

        if (res.flow === 'return' || res.flow === 'throw') {
          return res;
        }

        if (res.flow === 'continue') {
          if (res.contLabels.size === 0 || [...res.contLabels].some(lbl => loopLabels.has(lbl))) {
            continue;
          }

          return res;
        }
      }

      return NO_FLOW;
    }

    if (ts.isForStatement(node)) {
      const counter = getSimpleForCounterName(node);

      if (counter && !tainted.has(counter) && node.condition && node.incrementor) {
        const initDecl = node.initializer.declarations[0];
        const startVal = evalPureVal(initDecl.initializer, env, tainted);
        const cond = unwrapExpr(node.condition);
        const inc = unwrapExpr(node.incrementor);
        let bound = null;

        if (
          startVal?.kind === 'prim'
          && typeof startVal.value === 'number'
          && cond
          && ts.isBinaryExpression(cond)
          && ts.isIdentifier(unwrapExpr(cond.left))
          && unwrapExpr(cond.left).text === counter
          && (cond.operatorToken.kind === ts.SyntaxKind.LessThanToken || cond.operatorToken.kind === ts.SyntaxKind.LessThanEqualsToken)
        ) {
          const rightVal = evalPureVal(cond.right, env, tainted);

          if (rightVal?.kind === 'prim' && typeof rightVal.value === 'number' && rightVal.value <= 2000) {
            bound = cond.operatorToken.kind === ts.SyntaxKind.LessThanToken ? rightVal.value : rightVal.value + 1;
          }
        }

        let step = null;

        if (inc && (ts.isPostfixUnaryExpression(inc) || ts.isPrefixUnaryExpression(inc)) && inc.operator === ts.SyntaxKind.PlusPlusToken && ts.isIdentifier(unwrapExpr(inc.operand)) && unwrapExpr(inc.operand).text === counter) {
          step = 1;
        } else if (inc && ts.isBinaryExpression(inc) && inc.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken && ts.isIdentifier(unwrapExpr(inc.left)) && unwrapExpr(inc.left).text === counter) {
          const sv = evalPureVal(inc.right, env, tainted);

          if (sv?.kind === 'prim' && typeof sv.value === 'number' && sv.value > 0) {
            step = sv.value;
          }
        }

        if (bound !== null && step !== null) {
          for (let i = startVal.value; i < bound; i += step) {
            const iterEnv = new Map(env);
            const iterFns = new Map(fns);
            const iterGuardScope = makeLexicalScope(guardScope);
            const iterPageScope = makeLexicalScope(pageScope);

            iterEnv.set(counter, { kind: 'prim', value: i });

            const res = walkStmt(node.statement, iterEnv, iterFns, ctx, new Set(), iterGuardScope, iterPageScope, insideTryCatch);

            if (res.flow === 'break') {
              return (res.breakLabels.size === 0 || [...res.breakLabels].some(lbl => loopLabels.has(lbl))) ? NO_FLOW : res;
            }

            if (res.flow === 'return' || res.flow === 'throw') {
              return res;
            }

            if (res.flow === 'continue' && res.contLabels.size > 0 && ![...res.contLabels].some(lbl => loopLabels.has(lbl))) {
              return res;
            }
          }

          return NO_FLOW;
        }
      }

      const condVal = node.condition ? evalPureVal(node.condition, env, tainted) : { kind: 'prim', value: true };

      if (condVal?.kind === 'prim' && !condVal.value) {
        return NO_FLOW;
      }

      if (ctx.mode === 'register' && containsTestRegistrationCall(node.statement)) {
        ctx.regState.hasUnresolvedTestRegistration = true;
      }

      if (condVal?.kind === 'prim' && condVal.value && !hasReachableBreak(node.statement, env, tainted, loopLabels)) {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      const exits = scanPossibleAbruptExits(node.statement, env, tainted, fns, insideTryCatch, 1, 0);

      if (exits.canReturn) {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      if (insideTryCatch && exits.canThrow) {
        return { flow: 'throw', definiteThrow: false, breakLabels: new Set(), contLabels: new Set() };
      }

      return NO_FLOW;
    }

    if (ts.isWhileStatement(node) || ts.isDoStatement(node)) {
      const condVal = evalPureVal(node.expression, env, tainted);

      if (ts.isDoStatement(node)) {
        const res = walkStmt(
          node.statement,
          new Map(env),
          new Map(fns),
          ctx,
          new Set(),
          makeLexicalScope(guardScope),
          makeLexicalScope(pageScope),
          insideTryCatch,
        );

        if (res.flow === 'return' || res.flow === 'throw') {
          return res;
        }

        if (res.flow === 'break') {
          return (res.breakLabels.size === 0 || [...res.breakLabels].some(lbl => loopLabels.has(lbl))) ? NO_FLOW : res;
        }
      }

      if (condVal?.kind === 'prim' && !condVal.value) {
        return NO_FLOW;
      }

      if (condVal?.kind === 'prim' && condVal.value && !hasReachableBreak(node.statement, env, tainted, loopLabels)) {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      const exits = scanPossibleAbruptExits(node.statement, env, tainted, fns, insideTryCatch, 1, 0);

      if (exits.canReturn) {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      if (insideTryCatch && exits.canThrow) {
        return { flow: 'throw', definiteThrow: false, breakLabels: new Set(), contLabels: new Set() };
      }

      return NO_FLOW;
    }

    return NO_FLOW;
  }

  function makeDryCtx(ctx) {
    return {
      mode: 'dry',
      suite: ctx.suite,
      suiteGuardScope: ctx.suiteGuardScope,
      suitePageScope: ctx.suitePageScope,
      nextGuardId: 0,
      nextPageId: 0,
      guardPages: new Map(),
      activeGuards: new Set(),
      assertedGuardIds: new Set(),
      pageErrorPages: new Set(),
      openedPageIds: new Set(),
      navEvents: [],
      allNavEvents: [],
      urlAssertEvents: [],
      settingsHelperEvents: [],
      surface: null,
      swallowDepth: ctx.swallowDepth ?? 0,
      returnAwaited: false,
      visitedFns: new Set(ctx.visitedFns),
    };
  }

  function extractExpectArgPageId(callExpr, pageScope) {
    let cur = unwrapExpr(callExpr.expression);

    while (cur && (ts.isPropertyAccessExpression(cur) || ts.isElementAccessExpression(cur))) {
      cur = unwrapExpr(cur.expression);
    }

    if (cur && ts.isCallExpression(cur) && ts.isIdentifier(unwrapExpr(cur.expression)) && unwrapExpr(cur.expression).text === 'expect' && cur.arguments[0]) {
      const arg0 = unwrapExpr(cur.arguments[0]);

      if (arg0 && ts.isIdentifier(arg0)) {
        return lookupScopeVar(pageScope, arg0.text);
      }
    }

    return null;
  }

  function bindCallParamScopes(paramName, argExpr, argGuardId, argPageId, callerGuardScope, callerPageScope, targetGuardScope, targetPageScope) {
    if (ts.isIdentifier(paramName)) {
      declareScopeVar(targetGuardScope, paramName.text, argGuardId ?? null);
      declareScopeVar(targetPageScope, paramName.text, argPageId ?? null);

      return;
    }

    const pNames = new Set();

    addBindingNames(paramName, pNames);

    for (const n of pNames) {
      declareScopeVar(targetGuardScope, n, null);
      declareScopeVar(targetPageScope, n, null);
    }

    const argObj = unwrapExpr(argExpr);

    if (!ts.isObjectBindingPattern(paramName) || !argObj || !ts.isObjectLiteralExpression(argObj)) {
      return;
    }

    const objVals = new Map();

    for (const prop of argObj.properties) {
      if (ts.isShorthandPropertyAssignment(prop)) {
        objVals.set(prop.name.text, prop.name);
      } else if (ts.isPropertyAssignment(prop)) {
        const pk = propNameText(prop.name, rootConstInits);

        if (pk !== null) {
          objVals.set(pk, prop.initializer);
        }
      }
    }

    for (const el of paramName.elements) {
      if (!ts.isBindingElement(el) || !ts.isIdentifier(el.name)) {
        continue;
      }

      const propKey = el.propertyName ? propNameText(el.propertyName, rootConstInits) : el.name.text;
      const valExpr = propKey !== null ? unwrapExpr(objVals.get(propKey)) : null;

      if (valExpr && ts.isIdentifier(valExpr)) {
        declareScopeVar(targetGuardScope, el.name.text, lookupScopeVar(callerGuardScope, valExpr.text));
        declareScopeVar(targetPageScope, el.name.text, lookupScopeVar(callerPageScope, valExpr.text));
      }
    }
  }

  function extractExpectArgGuardId(callExpr, guardScope) {
    let cur = unwrapExpr(callExpr.expression);

    while (cur && (ts.isPropertyAccessExpression(cur) || ts.isElementAccessExpression(cur))) {
      cur = unwrapExpr(cur.expression);
    }

    if (cur && ts.isCallExpression(cur) && ts.isIdentifier(unwrapExpr(cur.expression)) && unwrapExpr(cur.expression).text === 'expect' && cur.arguments[0]) {
      const arg0 = unwrapExpr(cur.arguments[0]);

      if (arg0 && ts.isIdentifier(arg0)) {
        return lookupScopeVar(guardScope, arg0.text);
      }
    }

    return null;
  }

  function markGuardAsserted(ctx, guardId) {
    const guardPageId = ctx.guardPages.get(guardId) ?? null;

    ctx.assertedGuardIds.add(guardId);

    for (const ev of ctx.navEvents) {
      if (ev.activeGuards.has(guardId) && guardPageId !== null && ev.pageId === guardPageId) {
        ev.guarded = true;
      }
    }

    for (const ev of ctx.allNavEvents) {
      if (ev.activeGuards.has(guardId) && guardPageId !== null && ev.pageId === guardPageId) {
        ev.guarded = true;
      }
    }

    for (const ev of ctx.urlAssertEvents) {
      if (ev.activeGuards.has(guardId) && guardPageId !== null && ev.pageId === guardPageId) {
        ev.guarded = true;
      }
    }

    for (const ev of ctx.settingsHelperEvents) {
      if (ev.activeGuards.has(guardId) && guardPageId !== null && ev.pageId === guardPageId) {
        ev.guarded = true;
      }
    }

    if (ctx.surface) {
      for (const ev of ctx.surface.loopEvents) {
        if (ev.activeGuards.has(guardId) && guardPageId !== null && ev.pageId === guardPageId) {
          ev.guarded = true;
        }
      }

      for (const ev of ctx.surface.moduleLoopEvents) {
        if (ev.activeGuards.has(guardId) && guardPageId !== null && ev.pageId === guardPageId) {
          ev.guarded = true;
        }
      }
    }
  }

  function walkExpr(node, env, fns, ctx, guardScope = null, pageScope = null, insideTryCatch = false, isAwaited = false, inPromiseAll = false) {
    if (!node) {
      return NO_FLOW;
    }

    const expr = unwrapExpr(node);

    if (!expr || ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
      return NO_FLOW;
    }

    if (ts.isIdentifier(expr)) {
      if (ctx.mode === 'exec') {
        const gid = lookupScopeVar(guardScope, expr.text);
        const pid = lookupScopeVar(pageScope, expr.text);

        if (gid !== null || pid !== null) {
          return { ...NO_FLOW, guardId: gid, pageId: pid };
        }
      }

      return NO_FLOW;
    }

    if (ts.isAwaitExpression(expr)) {
      if (isPromiseRejectExpr(expr.expression, env, tainted)) {
        walkExpr(expr.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch, false);

        return { flow: 'throw', definiteThrow: true, breakLabels: new Set(), contLabels: new Set() };
      }

      if (isNeverSettlingPromiseExpr(expr.expression)) {
        return { flow: 'return', breakLabels: new Set(), contLabels: new Set() };
      }

      return walkExpr(expr.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch, true, false);
    }

    if (ts.isObjectLiteralExpression(expr)) {
      const propGuardIds = ctx.mode === 'exec' ? new Map() : null;

      for (const prop of expr.properties) {
        if (ts.isShorthandPropertyAssignment(prop)) {
          const r = walkExpr(prop.name, env, fns, ctx, guardScope, pageScope, insideTryCatch);

          if (r.flow === 'throw') {
            return r;
          }

          if (propGuardIds && r.guardId !== null && r.guardId !== undefined) {
            propGuardIds.set(prop.name.text, r.guardId);
          }
        } else if (ts.isPropertyAssignment(prop)) {
          const r = walkExpr(prop.initializer, env, fns, ctx, guardScope, pageScope, insideTryCatch);

          if (r.flow === 'throw') {
            return r;
          }

          const pk = propNameText(prop.name, rootConstInits);

          if (propGuardIds && pk !== null && r.guardId !== null && r.guardId !== undefined) {
            propGuardIds.set(pk, r.guardId);
          }
        } else if (ts.isSpreadAssignment(prop)) {
          const r = walkExpr(prop.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);

          if (r.flow === 'throw') {
            return r;
          }
        }
      }

      return propGuardIds && propGuardIds.size > 0 ? { ...NO_FLOW, propGuardIds } : NO_FLOW;
    }

    if (ts.isBinaryExpression(expr)) {
      const op = expr.operatorToken.kind;

      if (op >= ts.SyntaxKind.FirstAssignment && op <= ts.SyntaxKind.LastAssignment) {
        const rhsRes = walkExpr(expr.right, env, fns, ctx, guardScope, pageScope, insideTryCatch);

        if (rhsRes.flow === 'throw') {
          return rhsRes;
        }

        if (ctx.mode === 'exec') {
          const lhs = unwrapExpr(expr.left);

          if (lhs && ts.isIdentifier(lhs)) {
            assignScopeVar(guardScope, lhs.text, op === ts.SyntaxKind.EqualsToken ? (rhsRes.guardId ?? null) : null);
            assignScopeVar(pageScope, lhs.text, op === ts.SyntaxKind.EqualsToken ? (rhsRes.pageId ?? null) : null);
          }
        }

        return op === ts.SyntaxKind.EqualsToken && (rhsRes.guardId || rhsRes.pageId)
          ? { ...NO_FLOW, guardId: rhsRes.guardId ?? null, pageId: rhsRes.pageId ?? null }
          : NO_FLOW;
      }

      if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
        const lr = walkExpr(expr.left, env, fns, ctx, guardScope, pageScope, insideTryCatch);

        if (lr.flow === 'throw') {
          return lr;
        }

        const lv = evalPureVal(expr.left, env, tainted);

        if (lv?.kind === 'prim' && lv.value) {
          return walkExpr(expr.right, env, fns, ctx, guardScope, pageScope, insideTryCatch);
        }

        return NO_FLOW;
      }

      if (op === ts.SyntaxKind.BarBarToken) {
        const lr = walkExpr(expr.left, env, fns, ctx, guardScope, pageScope, insideTryCatch);

        if (lr.flow === 'throw') {
          return lr;
        }

        const lv = evalPureVal(expr.left, env, tainted);

        if (lv?.kind === 'prim' && !lv.value) {
          return walkExpr(expr.right, env, fns, ctx, guardScope, pageScope, insideTryCatch);
        }

        return NO_FLOW;
      }

      if (op === ts.SyntaxKind.QuestionQuestionToken) {
        const lr = walkExpr(expr.left, env, fns, ctx, guardScope, pageScope, insideTryCatch);

        if (lr.flow === 'throw') {
          return lr;
        }

        const lv = evalPureVal(expr.left, env, tainted);

        if (isDefNullish(lv)) {
          return walkExpr(expr.right, env, fns, ctx, guardScope, pageScope, insideTryCatch);
        }

        return NO_FLOW;
      }
    }

    if (ts.isConditionalExpression(expr)) {
      const cr = walkExpr(expr.condition, env, fns, ctx, guardScope, pageScope, insideTryCatch);

      if (cr.flow === 'throw') {
        return cr;
      }

      const cv = evalPureVal(expr.condition, env, tainted);

      if (cv?.kind === 'prim') {
        return walkExpr(cv.value ? expr.whenTrue : expr.whenFalse, env, fns, ctx, guardScope, pageScope, insideTryCatch);
      }

      return NO_FLOW;
    }

    if (ts.isCallExpression(expr)) {
      const callee = unwrapExpr(expr.expression);
      const prop = staticPropKey(callee);
      const isSwallowingPromiseMethod = Boolean(
        ctx.mode === 'exec'
        && callee
        && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))
        && (
          (prop === 'catch' && expr.arguments.length >= 1 && !callbackAlwaysThrows(expr.arguments[0], env, tainted, fns))
          || (prop === 'then' && expr.arguments.length >= 2 && !callbackAlwaysThrows(expr.arguments[1], env, tainted, fns))
        ),
      );
      let recvGuardId = null;
      let recvPageId = null;

      if (callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))) {
        if (isSwallowingPromiseMethod) {
          ctx.swallowDepth = (ctx.swallowDepth ?? 0) + 1;
        }

        const rr = walkExpr(
          callee.expression,
          env,
          fns,
          ctx,
          guardScope,
          pageScope,
          insideTryCatch,
          Boolean((prop === 'finally' || (prop === 'catch' && !isSwallowingPromiseMethod)) && isAwaited),
        );

        if (isSwallowingPromiseMethod) {
          ctx.swallowDepth -= 1;
        }

        if (rr.flow === 'throw') {
          return rr;
        }

        recvGuardId = rr.guardId ?? null;
        recvPageId = rr.pageId ?? null;

        if (ts.isElementAccessExpression(callee) && callee.argumentExpression) {
          const kr = walkExpr(callee.argumentExpression, env, fns, ctx, guardScope, pageScope, insideTryCatch);

          if (kr.flow === 'throw') {
            return kr;
          }
        }
      } else {
        const er = walkExpr(expr.expression, env, fns, ctx, guardScope, pageScope, insideTryCatch);

        if (er.flow === 'throw') {
          return er;
        }
      }

      const calleeIdent = callee && ts.isIdentifier(callee) ? callee.text : null;
      const chain = staticMemberChain(callee);
      const isPromiseAll = Boolean(chain && chain.length === 2 && chain[0] === 'Promise' && chain[1] === 'all');
      const argGuardIds = [];
      const argPageIds = [];

      for (const arg of expr.arguments) {
        const ar = walkExpr(
          ts.isSpreadElement(arg) ? arg.expression : arg,
          env,
          fns,
          ctx,
          guardScope,
          pageScope,
          insideTryCatch,
          Boolean(isPromiseAll && isAwaited),
          Boolean(isPromiseAll && isAwaited),
        );

        if (ar.flow === 'throw') {
          return ar;
        }

        argGuardIds.push(ar.guardId ?? null);
        argPageIds.push(ar.pageId ?? null);
      }

      if (ctx.mode === 'register' && chain && pwTestNames.has(chain[0]) && !shadowedTestNames.has(chain[0]) && !env.has(chain[0]) && !fns.has(chain[0])) {
        const cb = extractLastCallback(expr, fns);

        if (chain.length === 1 && cb) {
          ctx.suite.items.push({ kind: 'test', entry: { fn: cb.fn, env: new Map(cb.env ?? env), fns: new Map(cb.fns ?? fns) } });

          return NO_FLOW;
        }

        if (chain[1] === 'describe' && cb) {
          const childSuite = { beforeEach: [], afterEach: [], items: [], declaredVars: new Set() };
          const dEnv = new Map(cb.env ?? env);
          const dFns = new Map(cb.fns ?? fns);

          for (const p of cb.fn.parameters) {
            deleteBindings(p.name, dEnv, dFns);
          }

          ctx.suite.items.push({ kind: 'suite', suite: childSuite });
          walkStmt(cb.fn.body, dEnv, dFns, { ...ctx, suite: childSuite }, new Set(), null, null, false);

          return NO_FLOW;
        }

        if (chain.length === 2 && (chain[1] === 'beforeEach' || chain[1] === 'afterEach') && cb) {
          ctx.suite[chain[1]].push({ fn: cb.fn, env: new Map(cb.env ?? env), fns: new Map(cb.fns ?? fns) });

          return NO_FLOW;
        }
      }

      let returnedGuardId = null;
      let returnedPageId = null;

      if (ctx.mode === 'exec') {
        if (prop === 'newPage') {
          ctx.nextPageId += 1;
          returnedPageId = `newPage:${ctx.nextPageId}`;
          ctx.openedPageIds.add(returnedPageId);
        }

        const isUnshadowedGuardHelper = Boolean(
          calleeIdent
          && guardHelperNames.has(calleeIdent)
          && !env.has(calleeIdent)
          && !fns.has(calleeIdent),
        );

        if (isUnshadowedGuardHelper) {
          ctx.nextGuardId += 1;
          returnedGuardId = ctx.nextGuardId;
          ctx.activeGuards.add(returnedGuardId);
          ctx.guardPages.set(returnedGuardId, argPageIds[0] ?? null);
        }

        const notSwallowed = (ctx.swallowDepth ?? 0) === 0;

        if (notSwallowed && prop === 'assertClean' && recvGuardId !== null && ctx.activeGuards.has(recvGuardId)) {
          markGuardAsserted(ctx, recvGuardId);
        }

        if (notSwallowed && isEmptyArrayAssertion(expr)) {
          const arrGuardId = extractExpectArgGuardId(expr, guardScope);

          if (arrGuardId !== null && ctx.activeGuards.has(arrGuardId)) {
            markGuardAsserted(ctx, arrGuardId);
          }
        }

        if (
          notSwallowed
          && isAwaited
          && calleeIdent
          && settingsNavHelperNames.has(calleeIdent)
          && !env.has(calleeIdent)
        ) {
          const helperPageId = argPageIds[0] ?? null;

          ctx.settingsHelperEvents.push({
            pageId: helperPageId,
            activeGuards: new Set(ctx.activeGuards),
            guarded: Boolean(helperPageId && ctx.pageErrorPages.has(helperPageId)),
          });
        }

        if (prop === 'on' && extractStrings(evalPureVal(expr.arguments[0], env, tainted)).includes('pageerror') && recvPageId !== null) {
          const handlerKind = classifyPageErrorHandler(expr.arguments[1], fns, env, tainted);

          if (handlerKind?.kind === 'throws') {
            ctx.pageErrorPages.add(recvPageId);
          } else if (handlerKind?.kind === 'collects') {
            ctx.nextGuardId += 1;
            const errArrGuardId = ctx.nextGuardId;

            ctx.activeGuards.add(errArrGuardId);
            ctx.guardPages.set(errArrGuardId, recvPageId);
            assignScopeVar(guardScope, handlerKind.varName, errArrGuardId);
          }
        }

        if (notSwallowed && isAwaited && prop === 'toHaveURL' && !isNegatedExpectCall(expr)) {
          const expectPageId = extractExpectArgPageId(expr, pageScope);
          const urls = [];

          for (const arg of expr.arguments) {
            const u = unwrapExpr(arg);

            if (u && ts.isRegularExpressionLiteral(u)) {
              urls.push(u.text.replace(/^\/|\/[a-z]*$/g, '').replaceAll('\\/', '/'));
            } else {
              urls.push(...extractStrings(evalPureVal(arg, env, tainted)));
            }
          }

          if (urls.length > 0 && expectPageId !== null) {
            ctx.urlAssertEvents.push({
              urls,
              pageId: expectPageId,
              activeGuards: new Set(ctx.activeGuards),
              guarded: ctx.pageErrorPages.has(expectPageId),
            });
          }
        }

        if (prop === 'goto') {
          const navEv = {
            urls: [],
            pageId: recvPageId,
            activeGuards: new Set(ctx.activeGuards),
            guarded: Boolean(recvPageId && ctx.pageErrorPages.has(recvPageId)),
          };

          ctx.allNavEvents.push(navEv);

          if (notSwallowed && isAwaited) {
            for (const arg of expr.arguments) {
              navEv.urls.push(...extractStrings(evalPureVal(arg, env, tainted)));
            }

            ctx.navEvents.push(navEv);
          }
        }

        if (
          notSwallowed
          && ctx.surface
          && !isNegatedExpectCall(expr)
          && (prop === 'toBe' || prop === 'toEqual' || prop === 'toStrictEqual')
          && callee
          && ts.isPropertyAccessExpression(callee)
          && expr.arguments.length >= 1
        ) {
          const expectCall = unwrapExpr(callee.expression);

          if (
            expectCall
            && ts.isCallExpression(expectCall)
            && ts.isIdentifier(unwrapExpr(expectCall.expression))
            && unwrapExpr(expectCall.expression).text === 'expect'
            && expectCall.arguments.length >= 1
          ) {
            const surface = ctx.surface;
            const actualIds = collectReferencedIdents(expectCall.arguments[0]);
            const expectedExpr = expr.arguments[0];
            const expectedIds = collectReferencedIdents(expectedExpr);
            const comparesLoopVisited = [...actualIds].some(id => surface.loopRecordedVars.has(id));
            const comparesModuleVisited = [...actualIds].some(id => surface.moduleLoopRecordedVars.has(id));
            const expectedTransitive = surfaceTransitiveDeps(surface, expectedIds);
            const reusesTraversed = [...expectedTransitive].some(v => surface.traversedVars.has(v));
            const reusesTraversedModules = [...expectedTransitive].some(v => surface.traversedModuleVars.has(v));

            if (
              comparesLoopVisited
              && !reusesTraversed
              && !exprHasIllegalNarrowing(expectedExpr, surface.sectionOrigins, surface.settingsOrigins, surface.narrowedVars, surface.moduleOrigins)
            ) {
              if (expectedTransitive.has('SECTION_PATHS')) {
                surface.assertedSections = true;
              }

              if ([...expectedIds].some(id => surface.directSettingsOrigins.has(id))) {
                surface.assertedSettings = true;
              }
            }

            if (
              comparesModuleVisited
              && !reusesTraversedModules
              && hasSmartModulesShapeAccess(expectedExpr)
              && !exprHasIllegalNarrowing(expectedExpr, surface.sectionOrigins, surface.settingsOrigins, surface.narrowedVars, surface.moduleOrigins)
            ) {
              surface.assertedModules = true;
            }
          }
        }
      }

      if (callee && (ts.isArrowFunction(callee) || ts.isFunctionExpression(callee))) {
        const iEnv = new Map(env);
        const iFns = new Map(fns);
        const iGuardScope = makeLexicalScope(guardScope);
        const iPageScope = makeLexicalScope(pageScope);

        callee.parameters.forEach((p, idx) => {
          bindPurePattern(p.name, expr.arguments[idx] ? evalPureVal(expr.arguments[idx], env, tainted) : null, iEnv, iFns);
          bindCallParamScopes(p.name, expr.arguments[idx], argGuardIds[idx], argPageIds[idx], guardScope, pageScope, iGuardScope, iPageScope);
        });

        const prevReturnAwaited = Boolean(ctx.returnAwaited);
        const isUnawaitedAsyncIife = Boolean(
          ctx.mode === 'exec'
          && !isAwaited
          && callee.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword),
        );

        ctx.returnAwaited = isAwaited;

        if (isUnawaitedAsyncIife) {
          ctx.swallowDepth = (ctx.swallowDepth ?? 0) + 1;
        }

        const res = ts.isBlock(callee.body)
          ? walkStmt(callee.body, iEnv, iFns, ctx, new Set(), iGuardScope, iPageScope, insideTryCatch)
          : walkExpr(callee.body, iEnv, iFns, ctx, iGuardScope, iPageScope, insideTryCatch, isAwaited);

        if (isUnawaitedAsyncIife) {
          ctx.swallowDepth -= 1;
        }

        ctx.returnAwaited = prevReturnAwaited;

        if (res.flow === 'throw') {
          return res;
        }

        const gid = res.returnGuardId ?? res.guardId ?? null;
        const pid = res.returnPageId ?? res.pageId ?? null;

        return (gid !== null || pid !== null) ? { ...NO_FLOW, guardId: gid, pageId: pid } : NO_FLOW;
      }

      const canWalkArrayIter = ctx.mode === 'register'
        ? Boolean(prop && FULL_ARRAY_ITER_METHODS.has(prop))
        : Boolean(prop === 'map' && inPromiseAll);

      if (canWalkArrayIter && callee && (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))) {
        const arrVal = evalPureVal(callee.expression, env, tainted);

        if (arrVal?.kind === 'arr' && arrVal.elems.length > 0) {
          const cb = extractCallbackAt(expr, 0, fns);

          if (cb) {
            for (let idx = 0; idx < arrVal.elems.length; idx += 1) {
              const cEnv = new Map(cb.env ?? env);
              const cFns = new Map(cb.fns ?? fns);
              const cGuardScope = makeLexicalScope(cb.guardScope ?? guardScope);
              const cPageScope = makeLexicalScope(cb.pageScope ?? pageScope);

              cb.fn.parameters.forEach((p, pIdx) => {
                const pv = pIdx === 0 ? arrVal.elems[idx] : (pIdx === 1 ? { kind: 'prim', value: idx } : null);

                bindPurePattern(p.name, pv, cEnv, cFns);

                const pNames = new Set();

                addBindingNames(p.name, pNames);

                for (const n of pNames) {
                  declareScopeVar(cGuardScope, n, null);
                  declareScopeVar(cPageScope, n, null);
                }
              });

              const cbAwaited = prop === 'map' && inPromiseAll;
              const prevReturnAwaited = Boolean(ctx.returnAwaited);

              ctx.returnAwaited = cbAwaited;

              const res = ts.isBlock(cb.fn.body)
                ? walkStmt(cb.fn.body, cEnv, cFns, ctx, new Set(), cGuardScope, cPageScope, insideTryCatch)
                : walkExpr(cb.fn.body, cEnv, cFns, ctx, cGuardScope, cPageScope, insideTryCatch, cbAwaited);

              ctx.returnAwaited = prevReturnAwaited;

              if (res.flow === 'throw') {
                return res;
              }
            }
          }
        } else if (ctx.mode === 'register' && arrVal?.kind !== 'arr') {
          const cb = extractCallbackAt(expr, 0, fns);

          if (cb && containsTestRegistrationCall(cb.fn.body)) {
            ctx.regState.hasUnresolvedTestRegistration = true;
          }
        }
      } else if (
        ctx.mode === 'exec'
        && isAwaited
        && chain
        && chain.length === 2
        && pwTestNames.has(chain[0])
        && !shadowedTestNames.has(chain[0])
        && !env.has(chain[0])
        && !fns.has(chain[0])
        && chain[1] === 'step'
      ) {
        const cb = extractStepCallback(expr, fns);

        if (cb) {
          const cEnv = new Map(cb.env ?? env);
          const cFns = new Map(cb.fns ?? fns);
          const cGuardScope = makeLexicalScope(cb.guardScope ?? guardScope);
          const cPageScope = makeLexicalScope(cb.pageScope ?? pageScope);

          for (const p of cb.fn.parameters) {
            deleteBindings(p.name, cEnv, cFns);

            const pNames = new Set();

            addBindingNames(p.name, pNames);

            for (const n of pNames) {
              declareScopeVar(cGuardScope, n, null);
              declareScopeVar(cPageScope, n, null);
            }
          }

          const prevReturnAwaited = Boolean(ctx.returnAwaited);

          ctx.returnAwaited = isAwaited;

          const res = ts.isBlock(cb.fn.body)
            ? walkStmt(cb.fn.body, cEnv, cFns, ctx, new Set(), cGuardScope, cPageScope, insideTryCatch)
            : walkExpr(cb.fn.body, cEnv, cFns, ctx, cGuardScope, cPageScope, insideTryCatch, isAwaited);

          ctx.returnAwaited = prevReturnAwaited;

          if (res.flow === 'throw') {
            return res;
          }
        }
      }

      if (callee && ts.isIdentifier(callee) && !tainted.has(callee.text) && fns.has(callee.text) && !ctx.visitedFns.has(callee.text)) {
        const hEntry = fns.get(callee.text);

        ctx.visitedFns.add(callee.text);

        const hEnv = new Map(hEntry.env);
        const hFns = new Map(hEntry.fns);
        const hGuardScope = makeLexicalScope(hEntry.guardScope ?? ctx.suiteGuardScope ?? null);
        const hPageScope = makeLexicalScope(hEntry.pageScope ?? ctx.suitePageScope ?? null);

        hEntry.fn.parameters.forEach((p, idx) => {
          bindPurePattern(p.name, expr.arguments[idx] ? evalPureVal(expr.arguments[idx], env, tainted) : null, hEnv, hFns);
          bindCallParamScopes(p.name, expr.arguments[idx], argGuardIds[idx], argPageIds[idx], guardScope, pageScope, hGuardScope, hPageScope);
        });

        const prevReturnAwaited = Boolean(ctx.returnAwaited);
        const isUnawaitedAsyncHelper = Boolean(
          ctx.mode === 'exec'
          && !isAwaited
          && hEntry.fn.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword),
        );

        ctx.returnAwaited = isAwaited;

        if (isUnawaitedAsyncHelper) {
          ctx.swallowDepth = (ctx.swallowDepth ?? 0) + 1;
        }

        const res = ts.isBlock(hEntry.fn.body)
          ? walkStmt(hEntry.fn.body, hEnv, hFns, ctx, new Set(), hGuardScope, hPageScope, insideTryCatch)
          : walkExpr(hEntry.fn.body, hEnv, hFns, ctx, hGuardScope, hPageScope, insideTryCatch, isAwaited);

        if (isUnawaitedAsyncHelper) {
          ctx.swallowDepth -= 1;
        }

        ctx.returnAwaited = prevReturnAwaited;

        ctx.visitedFns.delete(callee.text);

        if (res.flow === 'throw' && (!hasAnyReachableReturn(hEntry.fn.body, hEnv, tainted) || insideTryCatch)) {
          return res;
        }

        if (insideTryCatch && hasUncaughtThrow(hEntry.fn.body)) {
          return { flow: 'throw', definiteThrow: false, breakLabels: new Set(), contLabels: new Set() };
        }

        const helperGuardId = res.returnGuardId ?? res.guardId ?? null;
        const helperPageId = res.returnPageId ?? res.pageId ?? null;
        const helperPropGuardIds = res.returnPropGuardIds ?? res.propGuardIds ?? null;

        if (helperGuardId !== null) {
          returnedGuardId = helperGuardId;
        }

        if (helperPageId !== null) {
          returnedPageId = helperPageId;
        }

        if (helperPropGuardIds && helperPropGuardIds.size > 0) {
          return { ...NO_FLOW, guardId: returnedGuardId, pageId: returnedPageId, propGuardIds: helperPropGuardIds };
        }
      }

      return (returnedGuardId !== null || returnedPageId !== null)
        ? { ...NO_FLOW, guardId: returnedGuardId, pageId: returnedPageId }
        : NO_FLOW;
    }

    let threw = false;

    ts.forEachChild(expr, child => {
      const forwardPromiseAll = Boolean(inPromiseAll && ts.isArrayLiteralExpression(expr));
      const forwardAwaited = Boolean(isAwaited && ts.isArrayLiteralExpression(expr));

      if (!threw && walkExpr(child, env, fns, ctx, guardScope, pageScope, insideTryCatch, forwardAwaited, forwardPromiseAll).flow === 'throw') {
        threw = true;
      }
    });

    return threw ? { flow: 'throw', definiteThrow: true, breakLabels: new Set(), contLabels: new Set() } : NO_FLOW;
  }

  function containsTestRegistrationCall(node) {
    return hasSubtree(node, n => {
      if (!ts.isCallExpression(n)) {
        return false;
      }

      const chain = staticMemberChain(n.expression);

      return Boolean(chain && (pwTestNames.has(chain[0]) || testAliases.has(chain[0])) && (chain.length === 1 || chain[1] === 'describe'));
    });
  }

  for (let pass = 0; pass < 8; pass += 1) {
    const prevSize = testAliases.size + testUseAliases.size + testConfigureAliases.size + infoAliases.size + pwTestNames.size;

    seedAliases(sf);

    if (testAliases.size + testUseAliases.size + testConfigureAliases.size + infoAliases.size + pwTestNames.size === prevSize) {
      break;
    }
  }

  scanHygiene(sf);

  const regState = { hasUnresolvedTestRegistration: false };
  const regCtx = { mode: 'register', suite: rootSuite, visitedFns: new Set(), regState };

  for (const stmt of sf.statements) {
    if (walkStmt(stmt, rootEnv, rootFns, regCtx, new Set(), null, null, false).flow !== 'none') {
      break;
    }
  }

  const testResults = [];

  function runEntry(entry, execCtx, suiteGuardScope, suitePageScope) {
    const eEnv = new Map(entry.env);
    const eFns = new Map(entry.fns);
    const entryGuardScope = makeLexicalScope(suiteGuardScope);
    const entryPageScope = makeLexicalScope(suitePageScope);

    for (const [k, v] of rootEnv.entries()) {
      if (!eEnv.has(k)) {
        eEnv.set(k, v);
      }
    }

    for (const [k, f] of rootFns.entries()) {
      if (!eFns.has(k)) {
        eFns.set(k, f);
      }
    }

    entry.fn.parameters.forEach((p, idx) => {
      deleteBindings(p.name, eEnv, eFns);

      const pNames = new Set();

      addBindingNames(p.name, pNames);

      for (const n of pNames) {
        declareScopeVar(entryGuardScope, n, null);
        declareScopeVar(entryPageScope, n, null);
      }

      if (idx === 0 && ts.isObjectBindingPattern(p.name)) {
        for (const el of p.name.elements) {
          if (ts.isBindingElement(el)) {
            let propKey = null;

            if (el.propertyName) {
              propKey = propNameText(el.propertyName, rootConstInits);
            } else if (ts.isIdentifier(el.name)) {
              propKey = el.name.text;
            }

            if (propKey === 'page' || propKey === 'context' || propKey === 'browser') {
              execCtx.usesBrowser = true;
            }

            if (propKey === 'page' && ts.isIdentifier(el.name)) {
              declareScopeVar(entryPageScope, el.name.text, 'fixture:page');
            }
          }
        }
      }
    });

    if (ts.isBlock(entry.fn.body)) {
      walkStmt(entry.fn.body, eEnv, eFns, execCtx, new Set(), entryGuardScope, entryPageScope, false);
    } else {
      walkExpr(entry.fn.body, eEnv, eFns, execCtx, entryGuardScope, entryPageScope, false);
    }
  }

  function runSuite(suite, ancestors) {
    const chain = [...ancestors, suite];

    for (const item of suite.items) {
      if (item.kind === 'suite') {
        runSuite(item.suite, chain);
        continue;
      }

      const declaredSuiteVars = new Set();

      for (const s of chain) {
        for (const v of s.declaredVars) {
          declaredSuiteVars.add(v);
        }
      }

      const suiteGuardScope = makeLexicalScope(null, declaredSuiteVars);
      const suitePageScope = makeLexicalScope(null, declaredSuiteVars);
      const execCtx = {
        mode: 'exec',
        suite,
        suiteGuardScope,
        suitePageScope,
        usesBrowser: false,
        nextGuardId: 0,
        nextPageId: 0,
        guardPages: new Map(),
        activeGuards: new Set(),
        assertedGuardIds: new Set(),
        pageErrorPages: new Set(),
        openedPageIds: new Set(),
        navEvents: [],
        allNavEvents: [],
        urlAssertEvents: [],
        settingsHelperEvents: [],
        surface: baseSurface ? cloneSurfaceState(baseSurface) : null,
        swallowDepth: 0,
        returnAwaited: false,
        visitedFns: new Set(),
      };

      for (const s of chain) {
        for (const h of s.beforeEach) {
          runEntry(h, execCtx, suiteGuardScope, suitePageScope);
        }
      }

      runEntry(item.entry, execCtx, suiteGuardScope, suitePageScope);

      for (let i = chain.length - 1; i >= 0; i -= 1) {
        for (const h of chain[i].afterEach) {
          runEntry(h, execCtx, suiteGuardScope, suitePageScope);
        }
      }

      const guardedGotoNavStrings = execCtx.navEvents.filter(ev => ev.guarded).flatMap(ev => ev.urls);
      const guardedUrlAssertStrings = execCtx.urlAssertEvents.filter(ev => ev.guarded).flatMap(ev => ev.urls);
      const hasGuardedSettingsNavHelper = execCtx.settingsHelperEvents.some(ev => ev.guarded);
      const guardedPageIds = new Set(execCtx.pageErrorPages);

      for (const gid of execCtx.assertedGuardIds) {
        const gpid = execCtx.guardPages.get(gid) ?? null;

        if (gpid !== null) {
          guardedPageIds.add(gpid);
        }
      }

      const hasUnguardedOpenedPage = [...execCtx.openedPageIds].some(pid => !guardedPageIds.has(pid));
      const hasUnguardedNav = execCtx.allNavEvents.some(ev => !ev.guarded)
        || execCtx.settingsHelperEvents.some(ev => !ev.guarded)
        || hasUnguardedOpenedPage;
      const usesBrowser = execCtx.usesBrowser
        || execCtx.navEvents.length > 0
        || execCtx.settingsHelperEvents.length > 0
        || execCtx.nextPageId > 0;
      const surfaceOk = execCtx.surface
        ? Boolean(
          !execCtx.surface.hasNarrowing
          && execCtx.surface.loopEvents.some(ev => ev.guarded && ev.usesSection && ev.hasReadiness && ev.hasSectionUrlAssert)
          && execCtx.surface.loopEvents.some(ev => ev.guarded && ev.usesSettings && ev.hasReadiness && ev.hasTabUrlAssert)
          && execCtx.surface.moduleLoopEvents.some(ev => ev.guarded)
          && execCtx.surface.assertedSections
          && execCtx.surface.assertedSettings
          && execCtx.surface.assertedModules,
        )
        : false;

      testResults.push({
        fn: item.entry.fn,
        usesBrowser,
        hasUnguardedNav,
        gotoNavStrings: guardedGotoNavStrings,
        urlAssertStrings: guardedUrlAssertStrings,
        hasGuardAndAssert: execCtx.assertedGuardIds.size > 0,
        hasPageErrorListener: execCtx.pageErrorPages.size > 0,
        hasSettingsNavHelper: hasGuardedSettingsNavHelper,
        surfaceOk,
      });
    }
  }

  runSuite(rootSuite, []);

  const surfaceTraversalValid = filePath === SURFACE_SPEC
    ? (!hasShadowedSurfaceRegistry && canonicalSurfaceImports.size === 3 && testResults.some(u => isGuardedTest(u) && u.surfaceOk))
    : true;

  return {
    imports,
    testResults,
    hasExecutableTest: testResults.length > 0,
    hasUnresolvedTestRegistration: regState.hasUnresolvedTestRegistration,
    hasForbiddenTestCall,
    hasForbiddenTestConfig,
    hasForceTrue,
    hasWaitForTimeout,
    surfaceTraversalValid,
  };
}

function escapeRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isGuardedTest(unit) {
  return unit.hasGuardAndAssert || unit.hasPageErrorListener;
}

function navReferencesRoute(analysis, routePath) {
  const guarded = analysis.testResults.filter(isGuardedTest);

  if (routePath === '/') {
    return guarded.some(u => u.gotoNavStrings.some(s => /^\/(?!\/)(?:[?#].*)?$/.test(s)));
  }

  const re = new RegExp(`^${escapeRe(routePath)}(?:[?#].*)?$`);

  return guarded.some(u => u.gotoNavStrings.some(s => re.test(s)));
}

function parseSettingsTabUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
    return { isSettingsPath: false, tabId: null, hasSettingsTabParam: false };
  }

  try {
    const parsed = new URL(rawUrl, 'http://localhost');

    if (parsed.pathname !== '/settings') {
      return {
        isSettingsPath: false,
        tabId: null,
        hasSettingsTabParam: parsed.searchParams.has('settingsTab'),
      };
    }

    const tabs = parsed.searchParams.getAll('settingsTab');

    return {
      isSettingsPath: true,
      tabId: tabs.length === 1 ? tabs[0] : null,
      hasSettingsTabParam: tabs.length > 0,
    };
  } catch {
    return { isSettingsPath: false, tabId: null, hasSettingsTabParam: false };
  }
}

function navReferencesSettingsTab(analysis, tabId) {
  const assertRe = new RegExp(`settingsTab=${escapeRe(tabId)}(?![a-z0-9-])`);

  return analysis.testResults.filter(isGuardedTest).some(unit => {
    const parsedUrls = unit.gotoNavStrings.map(parseSettingsTabUrl);

    if (parsedUrls.some(p => p.isSettingsPath && p.tabId === tabId)) {
      return true;
    }

    if (parsedUrls.some(p => !p.isSettingsPath && p.hasSettingsTabParam)) {
      return false;
    }

    return unit.hasSettingsNavHelper && unit.urlAssertStrings.some(s => assertRe.test(s));
  });
}

function findHelperFiles(absDir, relPrefix = 'e2e') {
  const results = [];

  for (const entry of readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules') {
      continue;
    }

    const abs = join(absDir, entry.name);
    const rel = `${relPrefix}/${entry.name}`;

    if (entry.isDirectory()) {
      results.push(...findHelperFiles(abs, rel));
    } else if (
      entry.isFile()
      && /\.(?:ts|mts|cts)$/i.test(entry.name)
      && !/\.d\.(?:ts|mts|cts)$/i.test(entry.name)
      && !/\.spec\.ts$/i.test(entry.name)
    ) {
      results.push(rel);
    }
  }

  return results;
}

function findSpecFiles(absDir, relPrefix = 'e2e') {
  const results = [];

  for (const entry of readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules') {
      continue;
    }

    const abs = join(absDir, entry.name);
    const rel = `${relPrefix}/${entry.name}`;

    if (entry.isDirectory()) {
      results.push(...findSpecFiles(abs, rel));
    } else if (entry.isFile() && /\.spec\.ts$/i.test(entry.name)) {
      results.push(rel);
    }
  }

  return results;
}

function checkMappedEntries(errors, kind, entries, mapObj, analysisBySpec, checkRef) {
  const validKeys = new Set();

  for (const [key, refTarget] of entries) {
    validKeys.add(key);

    const mapped = mapObj[key];

    if (typeof mapped !== 'string' || !mapped) {
      errors.push(`e2e/uat-coverage.manifest.json: missing interactive E2E spec for ${kind} '${key}'`);
      continue;
    }

    if (mapped === SURFACE_SPEC) {
      errors.push(`e2e/uat-coverage.manifest.json: ${kind} '${key}' must map to an interactive spec, not ${SURFACE_SPEC}`);
      continue;
    }

    const analysis = analysisBySpec.get(mapped);

    if (!analysis) {
      errors.push(`e2e/uat-coverage.manifest.json: ${kind} '${key}' maps to missing spec '${mapped}'`);
    } else if (!checkRef(analysis, refTarget)) {
      errors.push(`e2e/uat-coverage.manifest.json: spec '${mapped}' does not navigate to '${refTarget}' for ${kind} '${key}'`);
    }
  }

  for (const key of Object.keys(mapObj)) {
    if (!validKeys.has(key)) {
      errors.push(`e2e/uat-coverage.manifest.json: stale ${kind} entry '${key}' not found in source`);
    }
  }
}

export function checkE2eCoverageAndHygiene(root) {
  const errors = [];
  const e2eDir = join(root, 'e2e');
  const sectionPathsFile = join(root, 'apps/web/src/app/section-paths.ts');
  const settingsNavFile = join(root, 'apps/web/src/app/settings-nav.ts');
  const manifestFile = join(root, 'e2e/uat-coverage.manifest.json');

  if (!existsSync(e2eDir)) {
    return errors;
  }

  checkPlaywrightConfig(root, errors);

  const specFiles = findSpecFiles(e2eDir);
  const helperFiles = findHelperFiles(e2eDir);
  const analysisBySpec = new Map();

  for (const rel of helperFiles) {
    const analysis = analyzeSpecAst(rel, readFileSync(join(root, rel), 'utf8'));

    if (analysis.hasForceTrue) {
      errors.push(`${rel}: forbids force: true clicks (fix overlapping UI or layout instead)`);
    }

    if (analysis.hasForbiddenTestCall) {
      errors.push(`${rel}: forbids test.only/skip/fixme/fail in committed E2E specs`);
    }

    if (analysis.hasForbiddenTestConfig) {
      errors.push(`${rel}: forbids spec-level baseURL or non-zero retries overrides`);
    }

    if (analysis.hasWaitForTimeout) {
      errors.push(`${rel}: forbids arbitrary waitForTimeout() sleeps (use expect/expect.poll assertions)`);
    }
  }

  for (const rel of specFiles) {
    if (!rel.endsWith('.spec.ts')) {
      errors.push(`${rel}: non-canonical spec filename casing (must end with lowercase .spec.ts)`);
    }

    const analysis = analyzeSpecAst(rel, readFileSync(join(root, rel), 'utf8'));

    analysisBySpec.set(rel, analysis);

    if (!analysis.hasExecutableTest) {
      errors.push(`${rel}: must register at least one top-level executable test()`);
    }

    if (analysis.hasUnresolvedTestRegistration) {
      errors.push(`${rel}: unresolved dynamic test registration loop (cannot verify all generated tests are guarded)`);
    }

    const browserTests = analysis.testResults.filter(u => u.usesBrowser);
    const allBrowserTestsGuarded = browserTests.length > 0
      ? browserTests.every(u => isGuardedTest(u) && !u.hasUnguardedNav)
      : analysis.testResults.some(isGuardedTest);

    if (!allBrowserTestsGuarded) {
      errors.push(`${rel}: reachable test code must invoke attachBrowserErrorGuards(page) + guard.assertClean() or non-empty pageerror handler`);
    }

    if (analysis.hasForceTrue) {
      errors.push(`${rel}: forbids force: true clicks (fix overlapping UI or layout instead)`);
    }

    if (analysis.hasForbiddenTestCall) {
      errors.push(`${rel}: forbids test.only/skip/fixme/fail in committed E2E specs`);
    }

    if (analysis.hasForbiddenTestConfig) {
      errors.push(`${rel}: forbids spec-level baseURL or non-zero retries overrides`);
    }

    if (!WAIT_TIMEOUT_ALLOWLIST.has(rel) && analysis.hasWaitForTimeout) {
      errors.push(`${rel}: forbids arbitrary waitForTimeout() sleeps (use expect/expect.poll assertions)`);
    }
  }

  if (!existsSync(sectionPathsFile)) {
    errors.push('apps/web/src/app/section-paths.ts: missing route registry source');

    return errors;
  }

  if (!existsSync(settingsNavFile)) {
    errors.push('apps/web/src/app/settings-nav.ts: missing Settings nav source');

    return errors;
  }

  if (!existsSync(manifestFile)) {
    errors.push('e2e/uat-coverage.manifest.json: missing UAT coverage manifest');

    return errors;
  }

  let manifest;

  try {
    manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  } catch (err) {
    errors.push(`e2e/uat-coverage.manifest.json: invalid JSON (${err instanceof Error ? err.message : String(err)})`);

    return errors;
  }

  const uatSpecs = Array.isArray(manifest.uatSpecs) ? manifest.uatSpecs : [];

  if (uatSpecs.length === 0) {
    errors.push('e2e/uat-coverage.manifest.json: uatSpecs must list Tier-1 UAT specs');
  } else if (!uatSpecs.includes(SURFACE_SPEC)) {
    errors.push(`e2e/uat-coverage.manifest.json: uatSpecs must include ${SURFACE_SPEC}`);
  }

  for (const rel of uatSpecs) {
    if (!analysisBySpec.has(rel)) {
      errors.push(`e2e/uat-coverage.manifest.json: uatSpec '${rel}' does not exist`);
    }
  }

  const surface = analysisBySpec.get(SURFACE_SPEC);

  if (!surface) {
    errors.push(`${SURFACE_SPEC}: missing dynamic full-surface UAT spec`);
  } else {
    for (const token of ['SECTION_PATHS', 'SETTINGS_NAV_GROUPS', 'smartModulesSchema']) {
      if (!surface.imports.has(token)) {
        errors.push(`${SURFACE_SPEC}: must dynamically import '${token}' (no hardcoded route/tab/module lists)`);
      }
    }

    if (!surface.surfaceTraversalValid) {
      errors.push(`${SURFACE_SPEC}: must dynamically traverse full SECTION_PATHS & SETTINGS_NAV_GROUPS and assert complete visited counts without narrowing`);
    }
  }

  const routes = extractSectionPaths(readFileSync(sectionPathsFile, 'utf8'), errors);
  const tabs = extractSettingsTabs(readFileSync(settingsNavFile, 'utf8'), errors);
  const routeMap = manifest.routes && typeof manifest.routes === 'object' ? manifest.routes : {};
  const tabMap = manifest.settingsTabs && typeof manifest.settingsTabs === 'object' ? manifest.settingsTabs : {};

  checkMappedEntries(errors, 'route', routes, routeMap, analysisBySpec, navReferencesRoute);
  checkMappedEntries(
    errors,
    'Settings tab',
    tabs.map(t => [t, t]),
    tabMap,
    analysisBySpec,
    navReferencesSettingsTab,
  );

  return errors;
}
