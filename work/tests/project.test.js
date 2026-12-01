const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..', '..');

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(projectRoot, relativePath), 'utf8'));
}

test('项目目录和页面配置文件完整', () => {
  const project = readJson('project.config.json');
  const app = readJson('miniprogram/app.json');

  assert.equal(project.miniprogramRoot, 'miniprogram/');
  assert.equal(project.cloudfunctionRoot, 'cloudfunctions/');
  assert.match(project.appid, /^wx[0-9a-f]{16}$/);
  assert.ok(app.pages.length > 0);

  for (const page of app.pages) {
    for (const extension of ['js', 'json', 'wxml', 'wxss']) {
      assert.ok(fs.existsSync(path.join(projectRoot, 'miniprogram', `${page}.${extension}`)), `${page}.${extension} 缺失`);
    }
  }
});

test('真实云环境只有单一配置来源且项目配置保持有效', () => {
  const cloudConfig = require('../../miniprogram/config/cloud');
  const appSource = fs.readFileSync(path.join(projectRoot, 'miniprogram/app.js'), 'utf8');

  assert.ok(typeof cloudConfig.env === 'string' && cloudConfig.env.trim().length > 0);
  assert.match(appSource, /require\('\.\/config\/cloud'\)/);
  assert.match(appSource, /wx\.cloud\.init\(options\)/);
});

test('getBootstrap 的本地依赖均位于函数目录内', () => {
  const functionRoot = path.join(projectRoot, 'cloudfunctions', 'getBootstrap');
  const files = [];
  function collect(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolutePath = path.join(dir, entry.name);
      if (entry.isDirectory()) collect(absolutePath);
      if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolutePath);
    }
  }
  collect(functionRoot);

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const dependencies = [...source.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((match) => match[1]);
    for (const dependency of dependencies) {
      if (!dependency.startsWith('.')) continue;
      const resolved = path.resolve(path.dirname(file), dependency);
      const relative = path.relative(functionRoot, resolved);
      assert.ok(!relative.startsWith('..') && !path.isAbsolute(relative), `${file} 引用了包外模块 ${dependency}`);
      assert.ok(
        fs.existsSync(`${resolved}.js`) || fs.existsSync(path.join(resolved, 'index.js')),
        `${file} 的本地依赖 ${dependency} 不存在`
      );
    }
  }

  const packageJson = readJson('cloudfunctions/getBootstrap/package.json');
  assert.ok(packageJson.dependencies['wx-server-sdk']);
});

test('函数内公共模块与唯一源文件逐字一致', () => {
  const sourceDir = path.join(projectRoot, 'cloudfunctions', '_shared');
  const targetDir = path.join(projectRoot, 'cloudfunctions', 'getBootstrap', 'shared');
  const sourceFiles = fs.readdirSync(sourceDir).filter((name) => name.endsWith('.js')).sort();
  const targetFiles = fs.readdirSync(targetDir).filter((name) => name.endsWith('.js')).sort();

  assert.deepEqual(targetFiles, sourceFiles);
  for (const fileName of sourceFiles) {
    assert.equal(
      fs.readFileSync(path.join(targetDir, fileName), 'utf8'),
      fs.readFileSync(path.join(sourceDir, fileName), 'utf8'),
      `${fileName} 未同步`
    );
  }
});

test('测试种子数据包含核心菜单边界且金额为整数分', () => {
  const store = readJson('work/seed/store_config.json');
  const categories = fs.readFileSync(path.join(projectRoot, 'work/seed/menu_category.json'), 'utf8')
    .trim().split(/\r?\n/).map((row) => JSON.parse(row));
  const items = fs.readFileSync(path.join(projectRoot, 'work/seed/menu_item.json'), 'utf8')
    .trim().split(/\r?\n/).map((row) => JSON.parse(row));

  assert.equal(store._id, 'main');
  assert.deepEqual(store.allowTableNos, ['A01', 'A02', 'A03', 'A04']);
  assert.ok(categories.some((item) => item.enabled === false));
  assert.ok(items.some((item) => item.enabled === true && item.soldOut === true));
  assert.ok(items.some((item) => item.enabled === false));
  for (const item of items) {
    assert.ok(Number.isSafeInteger(item.price) && item.price >= 0);
    assert.ok(Number.isSafeInteger(item.createdAt));
    assert.ok(Number.isSafeInteger(item.updatedAt));
  }
});
