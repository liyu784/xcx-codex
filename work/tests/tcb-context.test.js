const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadCloudFunction, createDatabase } = require('./helpers/cloud-function-test');

function createSubmitDb() {
  return createDatabase({
    collections: {
      store_config: [{ _id: 'main', storeName: '示例门店', isOpen: true, allowTableNos: ['A01'] }],
      menu_item: [{ _id: 'item-rice', name: '卤肉饭', price: 2800, enabled: true, soldOut: false }],
      orders: [],
      staff: []
    }
  });
}

function validEvent(token = '123e4567-e89b-42d3-a456-426614174000') {
  return {
    clientToken: token,
    tableNo: 'A01',
    items: [{ menuItemId: 'item-rice', quantity: 2 }],
    remark: '少辣'
  };
}

function makeOrder(orderId, openId) {
  return {
    _id: orderId,
    orderNo: `20261201000000000${orderId === 'order-a' ? 1 : 2}`,
    userOpenId: openId,
    clientToken: `token-${orderId}`,
    tableNo: 'A01',
    items: [{ menuItemId: 'item-rice', name: '卤肉饭', price: 2800, quantity: 2, subtotal: 5600 }],
    remark: '',
    totalAmount: 5600,
    orderStatus: 'PENDING',
    payStatus: 'UNPAID',
    createdAt: new Date('2026-12-01T08:00:00.000Z'),
    updatedAt: new Date('2026-12-01T08:00:00.000Z')
  };
}

test('submitOrder 接受平台 tcbContext，伪造身份金额无效且同 token 仍幂等', async () => {
  const db = createSubmitDb();
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: 'customer-a' });
  const event = {
    ...validEvent(),
    tcbContext: {
      OPENID: 'forged-user',
      openId: 'forged-user',
      totalAmount: 1,
      price: 1,
      isStaff: true
    }
  };

  const first = await main(event);
  const second = await main(event);
  assert.equal(first.code, 'OK');
  assert.equal(first.data.totalAmount, 5600);
  assert.deepEqual(second.data, first.data);
  assert.equal(db.collections.orders.size, 1);
  const order = db.collections.orders.get(first.data.orderId);
  assert.equal(order.userOpenId, 'customer-a');
  assert.equal(order.totalAmount, 5600);
  assert.ok(event.tcbContext);
});

test('getMyOrders 接受 tcbContext 但仍只按微信 OPENID 查询', async () => {
  const db = createDatabase({
    collections: {
      orders: [makeOrder('order-a', 'customer-a'), makeOrder('order-b', 'customer-b')],
      staff: []
    }
  });
  const main = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db, openId: 'customer-a' });
  const response = await main({
    cursor: null,
    limit: 20,
    tcbContext: { OPENID: 'customer-b', openId: 'customer-b' }
  });

  assert.equal(response.code, 'OK');
  assert.deepEqual(response.data.items.map((order) => order.orderId), ['order-a']);
});

test('getOrderDetail 接受 tcbContext 但不能借伪造上下文绕过订单归属', async (t) => {
  t.mock.method(console, 'error', () => {});
  const order = makeOrder('order-a', 'customer-a');
  const db = createDatabase({ collections: { orders: [order], staff: [] } });
  const ownerMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-a' });
  const ownerResponse = await ownerMain({ orderId: 'order-a', tcbContext: { OPENID: 'customer-b' } });
  assert.equal(ownerResponse.code, 'OK');

  const otherMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-b' });
  const otherResponse = await otherMain({ orderId: 'order-a', tcbContext: { OPENID: 'customer-a', isStaff: true } });
  assert.equal(otherResponse.code, 'FORBIDDEN');
});

test('三个接口仅豁免 tcbContext，其他未知字段和 items 价格仍严格拒绝', async (t) => {
  t.mock.method(console, 'error', () => {});
  const unknownFields = ['price', 'totalAmount', 'openId', 'isStaff', 'unexpectedBusinessField'];
  const submitDb = createSubmitDb();
  const submitMain = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db: submitDb, openId: 'customer-a' });
  let seed = 0;
  for (const field of unknownFields) {
    seed += 1;
    const event = {
      ...validEvent(`123e4567-e89b-42d3-a456-${String(seed).padStart(12, '0')}`),
      [field]: field === 'price' || field === 'totalAmount' ? 1 : true,
      tcbContext: { source: 'platform' }
    };
    assert.equal((await submitMain(event)).code, 'INVALID_PARAMS', field);
  }
  const itemPriceEvent = {
    ...validEvent('123e4567-e89b-42d3-a456-426614174001'),
    items: [{ menuItemId: 'item-rice', quantity: 1, price: 1 }],
    tcbContext: { source: 'platform' }
  };
  assert.equal((await submitMain(itemPriceEvent)).code, 'INVALID_PARAMS');
  assert.equal(submitDb.collections.orders.size, 0);

  const queryDb = createDatabase({ collections: { orders: [], staff: [] } });
  const listMain = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db: queryDb, openId: 'customer-a' });
  const detailMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db: queryDb, openId: 'customer-a' });
  for (const field of unknownFields) {
    assert.equal((await listMain({ [field]: true, tcbContext: {} })).code, 'INVALID_PARAMS', `list ${field}`);
    assert.equal((await detailMain({ orderId: 'missing', [field]: true, tcbContext: {} })).code, 'INVALID_PARAMS', `detail ${field}`);
  }

  const requestSource = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/utils/request.js'), 'utf8');
  assert.doesNotMatch(requestSource, /tcbContext/);
});
