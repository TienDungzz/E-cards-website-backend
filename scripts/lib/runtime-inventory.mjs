import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);
const relative = (root, file) => path.relative(root, file).replaceAll('\\', '/');
const compare = (a, b) => a < b ? -1 : Number(a > b);

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : entry.isFile() && file.endsWith('.ts') ? [file] : [];
  }).sort();
}

export function runtimeRoutes(root) {
  const routes = [];
  for (const file of sourceFiles(path.join(root, 'src/routes'))) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = node => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        node.expression.expression.getText(source) === 'app' && methods.has(node.expression.name.text)) {
        const argument = node.arguments[0];
        if (!argument || !ts.isStringLiteral(argument)) throw new Error('Non-literal route needs inventory support: ' + relative(root, file));
        routes.push({ method: node.expression.name.text.toUpperCase(), path: argument.text, source: relative(root, file),
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  const keys = routes.map(route => route.method + ' ' + route.path);
  if (new Set(keys).size !== keys.length) throw new Error('Duplicate route in runtime inventory.');
  return routes.sort((a, b) => compare(a.path + ' ' + a.method, b.path + ' ' + b.method));
}

export function runtimeMigrations(root) {
  return fs.readdirSync(path.join(root, 'migrations')).filter(name => name.endsWith('.sql')).sort().map(name => {
    const sql = fs.readFileSync(path.join(root, 'migrations', name), 'utf8');
    const tables = [...sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.([a-z_][a-z0-9_]*)/gi)].map(match => match[1]);
    return { name, tables };
  });
}

export function verifyApiCoverage(root, routes) {
  const api = fs.readFileSync(path.join(root, 'docs/product/api.md'), 'utf8');
  const keys = new Set([...api.matchAll(/^\|\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s*\|\s*`([^`]+)`/gm)]
    .map(match => match[1] + ' ' + match[2]));
  const missing = routes.filter(route => !keys.has(route.method + ' ' + route.path));
  if (missing.length) throw new Error('Runtime routes missing from docs/product/api.md: ' + missing.map(r => r.method + ' ' + r.path).join(', '));
}

export function renderRuntimeInventory(root) {
  const routes = runtimeRoutes(root), migrations = runtimeMigrations(root);
  verifyApiCoverage(root, routes);
  const scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;
  const escape = value => value.replaceAll('|', '\\|').replaceAll('`', '\\`');
  const routeRows = routes.map(r => `| ${r.method} | \`${r.path}\` | [${r.source}](../../${r.source}#L${r.line}) |`).join('\n');
  const migrationRows = migrations.map(m => `| [${m.name}](../../migrations/${m.name}) | ${m.tables.map(t => '\`' + t + '\`').join(', ') || '— (ALTER/function/trigger)'} |`).join('\n');
  const scriptRows = Object.entries(scripts).sort(([a], [b]) => compare(a, b)).map(([name, command]) => `| \`${name}\` | \`${escape(command)}\` |`).join('\n');
  return `# Bản kê code trên nhánh đang đọc

File tự sinh từ src/routes/**/*.ts, migrations/*.sql và package.json bằng \`npm run docs:runtime\`; không sửa tay. \`npm run check:runtime\` kiểm tra độ lệch và yêu cầu endpoint runtime có trong [API chuẩn](../product/api.md). Không đọc .env hoặc kết nối dịch vụ.

Bản kê phản ánh **code của checkout hiện tại**, không phải trạng thái deploy hoặc bằng chứng đã chạy test. main và phase có thể có số lượng khác nhau. Route cần cấu hình/quyền/DB/provider phù hợp mới sử dụng được; chưa có UI hoặc gửi provider thật chỉ từ việc khai báo route. Tiến độ và bằng chứng tại [kế hoạch](../product/implementation-plan.md).

## Routes khai báo trực tiếp

${routes.length} route từ src/routes/. Không liệt kê HEAD tự sinh, CORS OPTIONS ở middleware hoặc route chỉ có trong test. Bộ đọc AST hỗ trợ TypeScript generic; route động cần bổ sung hỗ trợ, không tự bỏ qua.

| Method | Path | Nguồn |
| --- | --- | --- |
${routeRows}

## SQL migration có trong checkout

${migrations.length} file; ${new Set(migrations.flatMap(m => m.tables)).size} bảng khai báo CREATE TABLE. Không đếm ledger schema_migrations do runner tạo. Danh sách không xác nhận database nào đã áp dụng migration; đọc SQL là nguồn chính cho cột/FK/index/trigger runtime. [Schema sản phẩm](../product/database.md) còn chứa phần thiết kế chưa triển khai.

| Migration | Bảng khai báo CREATE TABLE |
| --- | --- |
${migrationRows}

## Npm scripts

Nguồn trực tiếp từ package.json; hướng dẫn môi trường tại [getting started](../getting-started.md) và [Docker](docker.md).

| Script | Command |
| --- | --- |
${scriptRows}
`;
}
