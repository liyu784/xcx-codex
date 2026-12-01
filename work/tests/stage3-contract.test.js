const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..', '..');
const functionNames = ['submitOrder', 'getMyOrders', 'getOrderDetail'];

function collectJs(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolutePath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectJs(absolutePath));
    if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolutePath);
  }
  return files;
}

test('三个新增云函数均无包外引用且部署配置完整', () => {
  for (const functionName of functionNames) {
    const functionRoot = path.join(projectRoot, 'cloudfunctions', functionName);
    for (const file of collectJs(functionRoot)) {
      const source = fs.readFileSync(file, 'utf8');
      const dependencies = [...source.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((match) => match[1]);
      for (const dependency of dependencies) {
        if (!dependency.startsWith('.')) continue;
        const resolved = path.resolve(path.dirname(file), dependency);
        const relative = path.relative(functionRoot, resolved);
        assert.ok(!relative.startsWith('..') && !path.isAbsolute(relative), `${functionName} 引用了包外模块 ${dependency}`);
        assert.ok(fs.existsSync(`${resolved}.js`) || fs.existsSync(path.join(resolved, 'index.js')));
      }
    }
    const packageJson = JSON.parse(fs.readFileSync(path.join(functionRoot, 'package.json'), 'utf8'));
    const config = JSON.parse(fs.readFileSync(path.join(functionRoot, 'config.json'), 'utf8'));
    assert.ok(packageJson.dependencies['wx-server-sdk']);
    assert.deepEqual(config.permissions.openapi, []);
  }
});

test('公共模块与订单模块在三个函数内均和唯一维护源一致', () => {
  for (const functionName of functionNames) {
    for (const directory of ['shared', 'order-shared']) {
      const sourceDirectory = directory === 'shared' ? '_shared' : '_order_shared';
      const sourceDir = path.join(projectRoot, 'cloudfunctions', sourceDirectory);
      const targetDir = path.join(projectRoot, 'cloudfunctions', functionName, directory);
      const sourceFiles = fs.readdirSync(sourceDir).filter((name) => name.endsWith('.js')).sort();
      const targetFiles = fs.readdirSync(targetDir).filter((name) => name.endsWith('.js')).sort();
      assert.deepEqual(targetFiles, sourceFiles);
      for (const fileName of sourceFiles) {
        assert.equal(
          fs.readFileSync(path.join(targetDir, fileName), 'utf8'),
          fs.readFileSync(path.join(sourceDir, fileName), 'utf8')
        );
      }
    }
  }
});

test('下单未使用 count+1，身份只取微信上下文，店员接口未新增', () => {
  const submitSource = fs.readFileSync(path.join(projectRoot, 'cloudfunctions/submitOrder/index.js'), 'utf8');
  const contextSource = fs.readFileSync(path.join(projectRoot, 'cloudfunctions/_shared/context.js'), 'utf8');
  const cloudDirectories = fs.readdirSync(path.join(projectRoot, 'cloudfunctions'));

  assert.doesNotMatch(submitSource, /\.count\s*\(/);
  assert.match(submitSource, /getOpenId\(cloud\)/);
  assert.match(contextSource, /cloud\.getWXContext\(\)/);
  for (const forbidden of ['listStoreOrders', 'updateOrderStatus', 'updatePaymentStatus', 'getStaffContext']) {
    assert.ok(!cloudDirectories.includes(forbidden));
  }
});

test('真实 AppID 和云环境未清空，私有项目配置仍被忽略', () => {
  const project = JSON.parse(fs.readFileSync(path.join(projectRoot, 'project.config.json'), 'utf8'));
  const cloudConfig = require('../../miniprogram/config/cloud');
  const ignore = fs.readFileSync(path.join(projectRoot, '.gitignore'), 'utf8');

  assert.match(project.appid, /^wx[0-9a-f]{16}$/);
  assert.ok(cloudConfig.env.length > 0);
  assert.equal(project.miniprogramRoot, 'miniprogram/');
  assert.equal(project.cloudfunctionRoot, 'cloudfunctions/');
  assert.match(ignore, /^project\.private\.config\.json$/m);
});
