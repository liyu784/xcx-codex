const test = require('node:test');
const assert = require('node:assert/strict');
const { loadCloudFunction, createDatabase } = require('./helpers/cloud-function-test');

function makeOrder(index, openId = 'customer-a') {
  return {
    _id: `order_${String(index).padStart(3, '0')}`,
    orderNo: `20261201${String(index).padStart(4, '0')}`,
    userOpenId: openId,
    clientToken: `token-${index}`,
    tableNo: 'A01',
    items: [{ menuItemId: 'item-rice', name: '卤肉饭', price: 2800, quantity: 2, subtotal: 5600 }],
    remark: '少辣',
    totalAmount: 5600,
    orderStatus: 'PENDING',
    payStatus: index % 2 === 0 ? 'PAID' : 'UNPAID',
    createdAt: new Date(1796083200000 - Math.floor(index / 3) * 60000),
    updatedAt: new Date(1796083200000 - Math.floor(index / 3) * 60000)
  };
}

test('我的订单只返回本人摘要，同时间戳游标分页不遗漏不重复', async () => {
  const orders = Array.from({ length: 25 }, (_, index) => makeOrder(index));
  orders.push(...Array.from({ length: 5 }, (_, index) => makeOrder(100 + index, 'customer-b')));
  const db = createDatabase({ collections: { orders, staff: [] } });
  const main = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db, openId: 'customer-a' });
  const received = [];
  let cursor = null;
  let pages = 0;

  do {
    const response = await main({ cursor, limit: 10 });
    assert.equal(response.code, 'OK');
    pages += 1;
    received.push(...response.data.items);
    cursor = response.data.nextCursor;
    if (!response.data.hasMore) {
      assert.equal(cursor, null);
      break;
    }
  } while (pages < 10);

  assert.equal(pages, 3);
  assert.equal(received.length, 25);
  assert.equal(new Set(received.map((order) => order.orderId)).size, 25);
  assert.ok(received.every((order) => order.orderId.startsWith('order_0') && !order.items));
  assert.ok(received.every((order) => Number.isSafeInteger(order.createdAt)));
  for (let index = 1; index < received.length; index += 1) {
    const previous = received[index - 1];
    const current = received[index];
    assert.ok(previous.createdAt > current.createdAt || (
      previous.createdAt === current.createdAt && previous.orderId > current.orderId
    ));
  }
});

test('订单列表拒绝伪造身份字段和非法游标', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDatabase({ collections: { orders: [], staff: [] } });
  const main = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db, openId: 'customer-a' });

  assert.equal((await main({ openId: 'customer-b' })).code, 'INVALID_PARAMS');
  assert.equal((await main({ cursor: 'not-a-cursor' })).code, 'INVALID_PARAMS');
  assert.equal((await main({ limit: 0 })).code, 'INVALID_PARAMS');
});

test('订单本人可读取完整快照，响应不暴露 OPENID 和幂等 token', async () => {
  const order = makeOrder(1);
  const db = createDatabase({ collections: { orders: [order], staff: [] } });
  const main = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-a' });
  const response = await main({ orderId: order._id });

  assert.equal(response.code, 'OK');
  assert.equal(response.data.items[0].subtotal, 5600);
  assert.equal(response.data.totalQuantity, 2);
  assert.equal(response.data.totalAmount, 5600);
  assert.equal(response.data.createdAt, order.createdAt.getTime());
  assert.equal(response.data.userOpenId, undefined);
  assert.equal(response.data.clientToken, undefined);
});

test('其他顾客不能凭 orderId 越权读取，有效店员仍符合原接口鉴权约定', async (t) => {
  t.mock.method(console, 'error', () => {});
  const order = makeOrder(2);
  const db = createDatabase({ collections: { orders: [order], staff: [] } });
  const customerMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-b' });
  assert.equal((await customerMain({ orderId: order._id })).code, 'FORBIDDEN');

  db.collections.staff.set('staff-1', {
    _id: 'staff-1', openId: 'staff-open-id', name: '前台', role: 'STAFF', active: true
  });
  const staffMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'staff-open-id' });
  assert.equal((await staffMain({ orderId: order._id })).code, 'OK');
});

test('不存在订单和伪造详情身份参数返回明确错误', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDatabase({ collections: { orders: [], staff: [] } });
  const main = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-a' });

  assert.equal((await main({ orderId: 'missing' })).code, 'ORDER_NOT_FOUND');
  assert.equal((await main({ orderId: 'missing', openId: 'customer-b' })).code, 'INVALID_PARAMS');
});
