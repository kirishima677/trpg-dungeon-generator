import { ts } from "./common";
import type { TrackedFile } from "./common";
const control = (n: ts.Node) =>
  ts.isIfStatement(n) ||
  ts.isIterationStatement(n, false) ||
  ts.isSwitchStatement(n) ||
  ts.isConditionalExpression(n) ||
  ts.isTryStatement(n) ||
  ts.isCatchClause(n);
export const functionNode = (n: ts.Node): n is ts.FunctionLikeDeclaration =>
  ts.isFunctionLike(n) && "body" in n && !!n.body;
export function nodeName(n: ts.Node, sf: ts.SourceFile) {
  const a = n as ts.NamedDeclaration;
  if (a.name) return a.name.getText(sf);
  if (ts.isVariableDeclaration(n.parent) || ts.isPropertyAssignment(n.parent))
    return n.parent.name.getText(sf);
  return `<callback@${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}>`;
}
export const line = (sf: ts.SourceFile, n: ts.Node) =>
  sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
export function analyzeFunction(
  n: ts.FunctionLikeDeclaration,
  f: TrackedFile,
  sf: ts.SourceFile,
) {
  let branches = 0,
    maxDepth = 0,
    returns = 0,
    localFunctions = 0,
    assignments = 0,
    jsx = false;
  const walk = (node: ts.Node, depth = 0) => {
    if (node !== n && functionNode(node)) {
      localFunctions++;
      return;
    }
    if (
      ts.isJsxElement(node) ||
      ts.isJsxSelfClosingElement(node) ||
      ts.isJsxFragment(node)
    )
      jsx = true;
    if (
      ts.isIfStatement(node) ||
      ts.isIterationStatement(node, false) ||
      ts.isCaseClause(node) ||
      ts.isCatchClause(node) ||
      ts.isConditionalExpression(node)
    )
      branches++;
    if (ts.isBinaryExpression(node)) {
      if (
        [
          ts.SyntaxKind.AmpersandAmpersandToken,
          ts.SyntaxKind.BarBarToken,
          ts.SyntaxKind.QuestionQuestionToken,
        ].includes(node.operatorToken.kind)
      )
        branches++;
      if (
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      )
        assignments++;
    }
    if (ts.isReturnStatement(node)) returns++;
    const next = depth + (control(node) ? 1 : 0);
    maxDepth = Math.max(maxDepth, next);
    ts.forEachChild(node, (c) => walk(c, next));
  };
  walk(n);
  const name = nodeName(n, sf);
  return {
    path: f.path,
    name,
    line: line(sf, n),
    endLine: sf.getLineAndCharacterOfPosition(n.end - 1).line + 1,
    loc: sf.getLineAndCharacterOfPosition(n.end - 1).line - line(sf, n) + 2,
    parameters: n.parameters.length,
    destructuredProps:
      n.parameters[0] && ts.isObjectBindingPattern(n.parameters[0].name)
        ? n.parameters[0].name.elements.length
        : null,
    cyclomatic: 1 + branches,
    branches,
    maxNesting: maxDepth,
    returns,
    localFunctions,
    assignments,
    genericParameters: n.typeParameters?.length ?? 0,
    component: /^[A-Z]/.test(name) && jsx,
    hook: /^use[A-Z]/.test(name),
    category: f.category,
    module: f.module,
  };
}
