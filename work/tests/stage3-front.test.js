const test = require('node:test');
const assert = require('node:assert/strict');

const cartStore = require('../../miniprogram/utils/cart');
const { createClientToken } = require('../../miniprogram/utils/id');
const { formatDateTime } = require('../../miniprogram/utils/order-format');
const request = require('../../miniprogram/utils/request');

function createBootstrap() {
  return {
    store: { storeName: '示例门店', isOpen: true, notice: '', allowTableNos: ['A01', 'A02'] },
    categories: [{ _id: 'category-main', name: '主食', sort: 1 }],
    items: [{ _id: 'item-rice', categoryId: 'category-main', name: '卤肉饭', price: 2800, soldOut: false, sort: 1 }]
  };
}

function orderSummary(index = 1) {
  return {
    orderId: `order-${index}`,
    orderNo: `20261201000000000${index}`,
    tableNo: 'A01',
    totalQuantity: 2,
    totalAmount: 5600,
    orderStatus: 'PENDING',
    payStatus: 'UNPAID',
    createdAt: 1796083200000
  };
}

function orderDetail() {
  return {
    ...orderSummary(),
    items: [{ menuItemId: 'item-rice', name: '卤肉饭', price: 2800, quantity: 2, subtotal: 5600 }],
    remark: '少辣',
    updatedAt: 1796083200000,
    completedAt: null,
    cancelReason: ''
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

function createPage(definition) {
  const page = { ...definition, data: JSON.parse(JSON.stringify(definition.data)) };
  page.setData = function setData(patch) { Object.assign(this.data, patch); };
  return page;
}

function mockWx(t, handler, initialCart = {}) {
  const originalWx = global.wx;
  const originalGetCurrentPages = global.getCurrentPages;
  const storage = { [cartStore.CART_STORAGE_KEY]: initialCart };
  const calls = [];
  const toasts = [];
  const redirects = [];
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = JSON.parse(JSON.stringify(value)); },
    removeStorageSync: (key) => { delete storage[key]; },
    cloud: {
      callFunction: (options) => {
        calls.push(options);
        return handler(options);
      }
    },
    showToast: (options) => toasts.push(options),
    stopPullDownRefresh() {},
    setNavigationBarTitle() {},
    navigateTo() {},
    navigateBack() {},
    reLaunch() {},
    redirectTo: (options) => redirects.push(options)
  };
  global.getCurrentPages = () => [{}];
  t.after(() => {
    global.wx = originalWx;
    global.getCurrentPages = originalGetCurrentPages;
  });
  return { storage, calls, toasts, redirects };
}

function success(data) {
  return Promise.resolve({ result: { code: 'OK', message: '成功', data } });
}

test('clientToken 为 UUID v4，订单时间明确按东八区展示', () => {
  const tokens = new Set(Array.from({ length: 100 }, () => createClientToken()));
  assert.equal(tokens.size, 100);
  tokens.forEach((value) => assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
  assert.equal(formatDateTime(1796083200000), '2026-12-01 08:00');
});

test('请求封装只发送订单接口规定字段', async (t) => {
  const wxMock = mockWx(t, (options) => success({ orderId: 'order-1', items: [], nextCursor: null, hasMore: false }));
  await request.submitOrder({ clientToken: 'token', tableNo: 'A01', items: [], remark: '' });
  await request.getMyOrders({ cursor: 'cursor-a', limit: 10 });
  await request.getOrderDetail('order-1');

  assert.deepEqual(wxMock.calls.map((call) => call.name), ['submitOrder', 'getMyOrders', 'getOrderDetail']);
  assert.deepEqual(wxMock.calls[1].data, { cursor: 'cursor-a', limit: 10 });
  assert.deepEqual(wxMock.calls[2].data, { orderId: 'order-1' });
});

test('提交防连点只调用一次，成功后清空购物车并跳转订单详情', async (t) => {
  let finishSubmit;
  const wxMock = mockWx(t, (options) => {
    if (options.name === 'getBootstrap') return success(createBootstrap());
    if (options.name === 'submitOrder') {
      return new Promise((resolve) => { finishSubmit = resolve; });
    }
    throw new Error('未预期接口');
  }, { 'item-rice': 2 });
  const page = createPage(loadPage(t, '../../miniprogram/pages/order/confirm/index.js'));
  await page.loadConfirmation();
  page.onTableChange({ detail: { value: '0' } });

  const first = page.onSubmitOrder();
  await page.onSubmitOrder();
  const submitCalls = wxMock.calls.filter((call) => call.name === 'submitOrder');
  assert.equal(submitCalls.length, 1);
  assert.equal(page.data.submitting, true);
  assert.deepEqual(Object.keys(submitCalls[0].data).sort(), ['clientToken', 'items', 'remark', 'tableNo']);
  assert.deepEqual(submitCalls[0].data.items, [{ menuItemId: 'item-rice', quantity: 2 }]);
  assert.equal(submitCalls[0].data.price, undefined);

  finishSubmit({ result: { code: 'OK', message: '成功', data: { orderId: 'order-1' } } });
  await first;
  assert.equal(wxMock.storage[cartStore.CART_STORAGE_KEY], undefined);
  assert.equal(page.clientToken, null);
  assert.equal(page.data.submitting, false);
  assert.match(wxMock.redirects[0].url, /orderId=order-1/);
});

test('提交失败保留购物车和 token，重试成功后旧 token 才失效', async (t) => {
  let attempt = 0;
  const tokens = [];
  const wxMock = mockWx(t, (options) => {
    if (options.name === 'getBootstrap') return success(createBootstrap());
    if (options.name === 'submitOrder') {
      attempt += 1;
      tokens.push(options.data.clientToken);
      if (attempt === 1) return Promise.reject(new Error('network timeout'));
      return success({ orderId: 'order-retry' });
    }
    throw new Error('未预期接口');
  }, { 'item-rice': 1 });
  const page = createPage(loadPage(t, '../../miniprogram/pages/order/confirm/index.js'));
  await page.loadConfirmation();
  page.onTableChange({ detail: { value: '0' } });

  await page.onSubmitOrder();
  assert.equal(page.data.submitError, '云服务连接失败，请检查网络后重试');
  assert.deepEqual(wxMock.storage[cartStore.CART_STORAGE_KEY], { 'item-rice': 1 });
  await page.onSubmitOrder();

  assert.equal(tokens.length, 2);
  assert.equal(tokens[0], tokens[1]);
  assert.equal(wxMock.storage[cartStore.CART_STORAGE_KEY], undefined);
  assert.equal(page.clientToken, null);
});

test('未选桌号、打烊和失效菜品在提交前给出明确提示', async (t) => {
  const wxMock = mockWx(t, (options) => {
    if (options.name === 'getBootstrap') return success(createBootstrap());
    return success({ orderId: 'should-not-create' });
  }, { 'item-rice': 1 });
  const page = createPage(loadPage(t, '../../miniprogram/pages/order/confirm/index.js'));
  await page.loadConfirmation();

  await page.onSubmitOrder();
  assert.equal(page.data.submitError, '请选择桌号');
  page.onTableChange({ detail: { value: '0' } });
  page.data.store.isOpen = false;
  await page.onSubmitOrder();
  assert.equal(page.data.submitError, '门店已打烊，暂不可下单');
  page.data.store.isOpen = true;
  page.data.unavailableCount = 1;
  await page.onSubmitOrder();
  assert.equal(page.data.submitError, '请先移除已售罄或下架菜品');
  assert.equal(wxMock.calls.filter((call) => call.name === 'submitOrder').length, 0);
});

test('顾客订单列表按游标加载下一页并格式化摘要', async (t) => {
  const wxMock = mockWx(t, (options) => {
    assert.equal(options.name, 'getMyOrders');
    if (!options.data.cursor) {
      return success({ items: [orderSummary(1), orderSummary(2)], nextCursor: 'cursor-2', hasMore: true });
    }
    assert.equal(options.data.cursor, 'cursor-2');
    return success({ items: [orderSummary(3)], nextCursor: null, hasMore: false });
  });
  const page = createPage(loadPage(t, '../../miniprogram/pages/order/list/index.js'));

  await page.refreshOrders();
  assert.equal(page.data.items.length, 2);
  assert.equal(page.data.hasMore, true);
  await page.loadMore();
  assert.equal(page.data.items.length, 3);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.items[0].totalAmountText, '56.00');
  assert.equal(page.data.items[0].createdAtText, '2026-12-01 08:00');
  assert.equal(page.data.items[0].payStatusText, '未付款');
  assert.ok(wxMock.calls.every((call) => call.data.limit === 20));
});

test('订单详情每 5 秒轮询，隐藏和卸载均释放定时器', async (t) => {
  const originalSetInterval = global.setInterval;
  const originalClearInterval = global.clearInterval;
  const timers = new Map();
  let timerId = 0;
  global.setInterval = (callback, milliseconds) => {
    timerId += 1;
    timers.set(timerId, { callback, milliseconds });
    return timerId;
  };
  global.clearInterval = (id) => { timers.delete(id); };
  t.after(() => {
    global.setInterval = originalSetInterval;
    global.clearInterval = originalClearInterval;
  });
  const wxMock = mockWx(t, (options) => {
    assert.equal(options.name, 'getOrderDetail');
    return success(orderDetail());
  });
  const page = createPage(loadPage(t, '../../miniprogram/pages/order/detail/index.js'));
  page.orderId = 'order-1';
  await page.loadDetail();
  page.onShow();

  assert.equal(timers.size, 1);
  assert.equal(timers.get(1).milliseconds, 5000);
  timers.get(1).callback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(wxMock.calls.length, 2);
  assert.equal(page.data.order.items[0].subtotalText, '56.00');

  page.onHide();
  assert.equal(timers.size, 0);
  assert.equal(page.pollTimer, null);
  page.onShow();
  assert.equal(timers.size, 1);
  page.onUnload();
  assert.equal(timers.size, 0);
  const callCount = wxMock.calls.length;
  await page.loadDetail(true);
  assert.equal(wxMock.calls.length, callCount);
});
