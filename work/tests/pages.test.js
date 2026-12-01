const test = require('node:test');
const assert = require('node:assert/strict');

const cartStore = require('../../miniprogram/utils/cart');

function createBootstrap() {
  return {
    store: {
      storeName: '示例门店',
      isOpen: true,
      notice: '请按订单金额线下扫码付款',
      allowTableNos: ['A01', 'A02']
    },
    categories: [
      { _id: 'category-main', name: '主食', sort: 1 },
      { _id: 'category-drink', name: '饮品', sort: 2 }
    ],
    items: [
      { _id: 'item-rice', categoryId: 'category-main', name: '卤肉饭', description: '招牌', price: 2800, soldOut: false, sort: 1, imageFileId: 'cloud://rice.png' },
      { _id: 'item-sold-out', categoryId: 'category-main', name: '牛肉面', price: 3200, soldOut: true, sort: 2 },
      { _id: 'item-tea', categoryId: 'category-drink', name: '柠檬茶', price: 1800, soldOut: false, sort: 1 },
      { _id: 'item-disabled', categoryId: 'category-main', name: '下架菜', price: 1000, enabled: false, sort: 3 }
    ]
  };
}

function loadPage(t, relativePath) {
  const originalPage = global.Page;
  let definition;
  global.Page = (value) => { definition = value; };
  const modulePath = require.resolve(relativePath);
  delete require.cache[modulePath];
  require(modulePath);
  t.after(() => { global.Page = originalPage; });
  return definition;
}

function createPageInstance(definition) {
  const page = { ...definition };
  page.data = JSON.parse(JSON.stringify(definition.data));
  page.setData = function setData(patch) {
    Object.assign(this.data, patch);
  };
  return page;
}

function mockWx(t, bootstrap, initialCart = {}, callHandler) {
  const originalWx = global.wx;
  const originalGetCurrentPages = global.getCurrentPages;
  const storage = { [cartStore.CART_STORAGE_KEY]: initialCart };
  const calls = [];
  const toasts = [];
  const navigations = [];
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = JSON.parse(JSON.stringify(value)); },
    removeStorageSync: (key) => { delete storage[key]; },
    cloud: {
      callFunction: (options) => {
        calls.push(options);
        if (callHandler) return callHandler(options, bootstrap);
        return Promise.resolve({ result: { code: 'OK', message: '成功', data: bootstrap } });
      }
    },
    setNavigationBarTitle() {},
    stopPullDownRefresh() {},
    showToast: (options) => toasts.push(options),
    navigateTo: (options) => navigations.push({ type: 'navigateTo', options }),
    navigateBack: (options) => navigations.push({ type: 'navigateBack', options }),
    redirectTo: (options) => navigations.push({ type: 'redirectTo', options }),
    reLaunch: (options) => navigations.push({ type: 'reLaunch', options })
  };
  global.getCurrentPages = () => [{}];
  t.after(() => {
    global.wx = originalWx;
    global.getCurrentPages = originalGetCurrentPages;
  });
  return { storage, calls, toasts, navigations };
}

function tap(id) {
  return { currentTarget: { dataset: { id } } };
}

test('菜单页加载、恢复购物车、加购持久化和售罄拦截', async (t) => {
  const bootstrap = createBootstrap();
  const wxMock = mockWx(t, bootstrap, { 'item-rice': 1, 'item-sold-out': 1 });
  const definition = loadPage(t, '../../miniprogram/pages/menu/index.js');
  const page = createPageInstance(definition);

  await page.loadMenu();
  assert.equal(page.data.hasMenu, true);
  assert.equal(page.data.store.storeName, '示例门店');
  assert.equal(page.data.visibleItems.length, 2);
  assert.equal(page.data.visibleItems[0].quantity, 1);
  assert.equal(page.data.totalQuantity, 2);
  assert.equal(page.data.totalAmountText, '28.00');
  assert.equal(page.data.unavailableCount, 1);

  page.onIncrease(tap('item-rice'));
  assert.deepEqual(wxMock.storage[cartStore.CART_STORAGE_KEY], { 'item-rice': 2, 'item-sold-out': 1 });
  assert.equal(page.data.totalAmountText, '56.00');
  page.onIncrease(tap('item-sold-out'));
  assert.equal(wxMock.storage[cartStore.CART_STORAGE_KEY]['item-sold-out'], 1);
  assert.equal(wxMock.toasts.at(-1).title, '该菜品已售罄');

  page.onSelectCategory(tap('category-drink'));
  assert.deepEqual(page.data.visibleItems.map((item) => item._id), ['item-tea']);
  page.onSelectCategory(tap('category-main'));
  page.onImageError(tap('item-rice'));
  assert.equal(page.data.visibleItems[0].imageFailed, true);
  assert.deepEqual(wxMock.calls.map((call) => call.name), ['getBootstrap']);
});

test('确认页重新获取价格，支持数量、桌号、备注和失效项移除', async (t) => {
  const bootstrap = createBootstrap();
  const wxMock = mockWx(t, bootstrap, {
    'item-rice': 1,
    'item-sold-out': 1,
    'item-removed': 2
  });
  const definition = loadPage(t, '../../miniprogram/pages/order/confirm/index.js');
  const page = createPageInstance(definition);

  await page.loadConfirmation();
  assert.equal(page.data.items.length, 3);
  assert.equal(page.data.totalAmountText, '28.00');
  assert.equal(page.data.unavailableCount, 2);
  assert.equal(page.data.items.find((item) => item._id === 'item-removed').missing, true);

  page.onIncrease(tap('item-rice'));
  assert.equal(page.data.totalAmountText, '56.00');
  page.onDecrease(tap('item-sold-out'));
  assert.equal(page.data.items.some((item) => item._id === 'item-sold-out'), false);
  page.onRemoveItem(tap('item-removed'));
  assert.deepEqual(wxMock.storage[cartStore.CART_STORAGE_KEY], { 'item-rice': 2 });

  page.onTableChange({ detail: { value: '1' } });
  assert.equal(page.data.tableNo, 'A02');
  page.onRemarkInput({ detail: { value: '少辣'.repeat(51) } });
  assert.equal(page.data.remarkLength, 100);
  assert.equal(page.data.remark.length, 100);

  bootstrap.items[0].price = 3000;
  await page.loadConfirmation();
  assert.equal(page.data.totalAmountText, '60.00');
  assert.match(page.data.checkMessage, /价格已更新/);
  assert.deepEqual(wxMock.calls.map((call) => call.name), ['getBootstrap', 'getBootstrap']);
});

test('确认页接口失败显示真实提示，不伪造订单结果', async (t) => {
  const originalWx = global.wx;
  global.wx = {
    getStorageSync: () => ({ 'item-rice': 1 }),
    cloud: {
      callFunction: () => Promise.resolve({
        result: { code: 'STORE_NOT_CONFIGURED', message: '门店尚未初始化', data: null }
      })
    }
  };
  t.after(() => { global.wx = originalWx; });
  const definition = loadPage(t, '../../miniprogram/pages/order/confirm/index.js');
  const page = createPageInstance(definition);

  await page.loadConfirmation();
  assert.equal(page.data.hasData, false);
  assert.equal(page.data.loadError, '门店尚未初始化');
  assert.equal(typeof definition.onSubmitOrder, 'function');
});
