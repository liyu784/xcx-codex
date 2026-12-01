const test = require('node:test');
const assert = require('node:assert/strict');
const { loadCloudFunction, createDatabase } = require('./helpers/cloud-function-test');

const OPEN_ID = 'customer-a';

function createDb(overrides = {}) {
  return createDatabase({
    addDelay: overrides.addDelay || 0,
    collections: {
      store_config: [{ _id: 'main', storeName: '示例门店', isOpen: true, allowTableNos: ['A01', 'A02'] }],
      menu_item: [
        { _id: 'item-rice', name: '卤肉饭', price: 2800, enabled: true, soldOut: false },
        { _id: 'item-tea', name: '柠檬茶', price: 1800, enabled: true, soldOut: false },
        { _id: 'item-sold', name: '牛肉面', price: 3200, enabled: true, soldOut: true },
        { _id: 'item-disabled', name: '下架菜', price: 1000, enabled: false, soldOut: false }
      ],
      orders: [],
      staff: []
    }
  });
}

function token(seed) {
  const suffix = String(seed).padStart(12, '0').slice(-12);
  return `123e4567-e89b-42d3-a456-${suffix}`;
}

function validEvent(value = 1) {
  return {
    clientToken: token(value),
    tableNo: 'A01',
    items: [
      { menuItemId: 'item-rice', quantity: 1 },
      { menuItemId: 'item-rice', quantity: 2 },
      { menuItemId: 'item-tea', quantity: 1 }
    ],
    remark: '少辣'
  };
}

test('正常下单合并菜品、服务端计价并保存完整快照', async () => {
  const db = createDb();
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });
  const response = await main(validEvent());

  assert.equal(response.code, 'OK');
  assert.equal(response.data.totalAmount, 10200);
  assert.equal(response.data.orderStatus, 'PENDING');
  assert.equal(response.data.payStatus, 'UNPAID');
  assert.match(response.data.orderNo, /^\d{20}$/);
  assert.equal(db.collections.orders.size, 1);
  const order = db.collections.orders.get(response.data.orderId);
  assert.equal(order.userOpenId, OPEN_ID);
  assert.equal(order.items.length, 2);
  assert.deepEqual(order.items[0], {
    menuItemId: 'item-rice',
    name: '卤肉饭',
    price: 2800,
    quantity: 3,
    subtotal: 8400
  });
  assert.equal(order.items[1].subtotal, 1800);
  assert.ok(order.createdAt instanceof Date);
  assert.ok(order.updatedAt instanceof Date);
  assert.equal(order.remark, '少辣');
});

test('同一 token 重试返回原订单，营业和菜品状态变化不影响幂等回读', async () => {
  const db = createDb();
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });
  const event = validEvent(2);
  const first = await main(event);
  db.collections.store_config.get('main').isOpen = false;
  db.collections.menu_item.get('item-rice').soldOut = true;
  const second = await main(event);

  assert.equal(second.code, 'OK');
  assert.deepEqual(second.data, first.data);
  assert.equal(db.collections.orders.size, 1);
  assert.equal(db.calls.filter((call) => call.operation === 'add').length, 1);
});

test('同 token 并发调用通过确定性 ID 和重复键回读只创建一笔订单', async () => {
  const db = createDb({ addDelay: 10 });
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });
  const responses = await Promise.all(Array.from({ length: 6 }, () => main(validEvent(3))));

  assert.equal(db.collections.orders.size, 1);
  const orderIds = new Set(responses.map((response) => response.data.orderId));
  assert.equal(orderIds.size, 1);
  responses.forEach((response) => assert.equal(response.code, 'OK'));
});

test('价格、总额、OPENID 等额外字段被拒绝且不能影响计价', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDb();
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });
  const cases = [
    { ...validEvent(4), totalAmount: 1 },
    { ...validEvent(5), openId: 'fake-user' },
    { ...validEvent(6), items: [{ menuItemId: 'item-rice', quantity: 1, price: 1 }] }
  ];
  for (const event of cases) {
    const response = await main(event);
    assert.equal(response.code, 'INVALID_PARAMS');
  }
  assert.equal(db.collections.orders.size, 0);
});

test('打烊、非法桌号、售罄、下架和不存在菜品均被拦截', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDb();
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });

  db.collections.store_config.get('main').isOpen = false;
  assert.equal((await main(validEvent(7))).code, 'STORE_CLOSED');
  db.collections.store_config.get('main').isOpen = true;

  assert.equal((await main({ ...validEvent(8), tableNo: 'B01' })).code, 'INVALID_TABLE_NO');
  assert.equal((await main({ ...validEvent(9), items: [{ menuItemId: 'item-sold', quantity: 1 }] })).code, 'ITEM_SOLD_OUT');
  assert.equal((await main({ ...validEvent(10), items: [{ menuItemId: 'item-disabled', quantity: 1 }] })).code, 'ITEM_DISABLED');
  assert.equal((await main({ ...validEvent(11), items: [{ menuItemId: 'missing', quantity: 1 }] })).code, 'ITEM_NOT_FOUND');
  assert.equal(db.collections.orders.size, 0);
});

test('数量、备注、菜品行数和 token 参数有明确上限', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDb();
  const main = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });
  let seed = 20;
  const nextEvent = () => validEvent(seed += 1);
  const cases = [
    { ...nextEvent(), items: [] },
    { ...nextEvent(), items: [{ menuItemId: 'item-rice', quantity: 0 }] },
    { ...nextEvent(), items: [{ menuItemId: 'item-rice', quantity: -1 }] },
    { ...nextEvent(), items: [{ menuItemId: 'item-rice', quantity: 1.5 }] },
    { ...nextEvent(), items: [{ menuItemId: 'item-rice', quantity: 21 }] },
    { ...nextEvent(), items: [{ menuItemId: 'item-rice', quantity: 15 }, { menuItemId: 'item-rice', quantity: 6 }] },
    { ...nextEvent(), items: Array.from({ length: 4 }, (_, index) => ({ menuItemId: `item-${index}`, quantity: 20 })) },
    { ...nextEvent(), items: Array.from({ length: 31 }, (_, index) => ({ menuItemId: `item-${index}`, quantity: 1 })) },
    { ...nextEvent(), remark: '辣'.repeat(101) },
    { ...nextEvent(), clientToken: 'invalid-token' }
  ];
  for (const event of cases) {
    const response = await main(event);
    assert.ok(['INVALID_ITEMS', 'INVALID_PARAMS'].includes(response.code), `${response.code}: ${response.message}`);
  }
  assert.equal(db.collections.orders.size, 0);
});

test('其他顾客冒用同一 token 只能得到冲突错误，不能读取原订单', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDb();
  const event = validEvent(40);
  const ownerMain = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: OPEN_ID });
  await ownerMain(event);
  const otherMain = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: 'customer-b' });
  const response = await otherMain(event);

  assert.equal(response.code, 'DUPLICATE_REQUEST');
  assert.equal(response.data, null);
  assert.equal(db.collections.orders.size, 1);
});
