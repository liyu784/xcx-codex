const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..', '..');

function read(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

test('顾客页面注册完整且不包含店员页面', () => {
  const app = JSON.parse(read('miniprogram/app.json'));
  assert.deepEqual(app.pages, [
    'pages/menu/index',
    'pages/order/confirm/index',
    'pages/order/list/index',
    'pages/order/detail/index'
  ]);
  assert.equal(app.usingComponents, undefined);
  assert.ok(app.pages.every((page) => !page.includes('/staff/')));
});

test('页面具备加载失败、空数据和图片失败占位', () => {
  for (const page of ['menu/index', 'order/confirm/index']) {
    const wxml = read(`miniprogram/pages/${page}.wxml`);
    assert.match(wxml, /loadError/);
    assert.match(wxml, /binderror="onImageError"/);
    assert.match(wxml, /image-placeholder/);
  }
  assert.match(read('miniprogram/pages/menu/index.wxml'), /暂无可点菜品/);
  assert.match(read('miniprogram/pages/order/confirm/index.wxml'), /购物车为空/);
});

test('确认页保留 100 字备注并提供防连点提交能力', () => {
  const wxml = read('miniprogram/pages/order/confirm/index.wxml');
  const js = read('miniprogram/pages/order/confirm/index.js');
  assert.match(wxml, /maxlength="100"/);
  assert.match(wxml, /loading="{{submitting}}"/);
  assert.match(wxml, /disabled="{{submitting}}"/);
  assert.match(wxml, /bindtap="onSubmitOrder"/);
  assert.doesNotMatch(wxml, /待阶段3接入/);
  assert.match(js, /async onSubmitOrder\(\)/);
  assert.match(js, /clientToken: this\.ensureClientToken\(\)/);
});

test('前端不直连数据库且仅调用本阶段顾客云函数', () => {
  const sourceFiles = [];
  function collect(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolutePath = path.join(dir, entry.name);
      if (entry.isDirectory()) collect(absolutePath);
      if (entry.isFile() && /\.(js|wxml)$/.test(entry.name)) sourceFiles.push(absolutePath);
    }
  }
  collect(path.join(projectRoot, 'miniprogram'));

  for (const file of sourceFiles) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /wx\.cloud\.database/);
    assert.doesNotMatch(source, /listStoreOrders|updateOrderStatus|updatePaymentStatus/);
  }
  const requestSource = read('miniprogram/utils/request.js');
  const calledNames = [...requestSource.matchAll(/callFunction\('([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(calledNames, ['getBootstrap', 'submitOrder', 'getMyOrders', 'getOrderDetail']);
});
