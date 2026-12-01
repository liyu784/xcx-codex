const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadCloudFunction, createDatabase } = require('./helpers/cloud-function-test');
const { getBusinessEvent, PLATFORM_EVENT_FIELDS } = require('../../cloudfunctions/_order_shared/event');

const TOKEN = '123e4567-e89b-42d3-a456-426614174000';

function createDb() {
  return createDatabase({
    collections: {
      store_config: [{ _id: 'main', storeName: '示例门店', isOpen: true, allowTableNos: ['A01'] }],
      menu_item: [{ _id: 'item-rice', name: '卤肉饭', price: 2800, enabled: true, soldOut: false }],
      orders: [],
      staff: []
    }
  });
}

function validEvent() {
  return {
    clientToken: TOKEN,
    tableNo: 'A01',
    items: [{ menuItemId: 'item-rice', quantity: 2 }],
    remark: '少辣'
  };
}

function platformFields(openId = 'forged-user') {
  return {
    tcbContext: { source: 'platform', OPENID: openId },
    userInfo: { openId, nickName: '伪造昵称', isStaff: true, totalAmount: 1 }
  };
}

test('三个接口同时接受 tcbContext 和 userInfo，身份金额正确且重复下单仍幂等', async () => {
  const db = createDb();
  const submitMain = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: 'customer-a' });
  const event = { ...validEvent(), ...platformFields() };

  const first = await submitMain(event);
  const second = await submitMain(event);
  assert.equal(first.code, 'OK');
  assert.equal(first.data.totalAmount, 5600);
  assert.deepEqual(second.data, first.data);
  assert.equal(db.collections.orders.size, 1);
  assert.equal(db.collections.orders.get(first.data.orderId).userOpenId, 'customer-a');

  const listMain = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db, openId: 'customer-a' });
  const list = await listMain({ cursor: null, limit: 20, ...platformFields('customer-b') });
  assert.equal(list.code, 'OK');
  assert.deepEqual(list.data.items.map((order) => order.orderId), [first.data.orderId]);

  const detailMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-a' });
  const detail = await detailMain({ orderId: first.data.orderId, ...platformFields('customer-b') });
  assert.equal(detail.code, 'OK');
  assert.equal(detail.data.totalAmount, 5600);
});

test('伪造 userInfo.openId 不能跨顾客冒用 token、查询列表或读取订单', async (t) => {
  t.mock.method(console, 'error', () => {});
  const db = createDb();
  const event = { ...validEvent(), ...platformFields('forged-user') };
  const ownerMain = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: 'customer-a' });
  const created = await ownerMain(event);
  assert.equal(created.code, 'OK');

  const otherSubmit = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: 'customer-b' });
  const duplicate = await otherSubmit({ ...validEvent(), ...platformFields('customer-a') });
  assert.equal(duplicate.code, 'DUPLICATE_REQUEST');
  assert.equal(db.collections.orders.size, 1);

  const otherList = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db, openId: 'customer-b' });
  const list = await otherList({ ...platformFields('customer-a') });
  assert.equal(list.code, 'OK');
  assert.deepEqual(list.data.items, []);

  const otherDetail = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db, openId: 'customer-b' });
  const detail = await otherDetail({ orderId: created.data.orderId, ...platformFields('customer-a') });
  assert.equal(detail.code, 'FORBIDDEN');
});

test('公共分离器仅删除两个平台字段，其余未知字段及 items 价格仍被拒绝', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.deepEqual(PLATFORM_EVENT_FIELDS, ['tcbContext', 'userInfo']);
  const original = {
    clientToken: 'business-value',
    unexpectedBusinessField: 'must-remain',
    ...platformFields()
  };
  const businessEvent = getBusinessEvent(original);
  assert.equal(businessEvent.clientToken, 'business-value');
  assert.equal(businessEvent.unexpectedBusinessField, 'must-remain');
  assert.equal(businessEvent.tcbContext, undefined);
  assert.equal(businessEvent.userInfo, undefined);
  assert.ok(original.tcbContext && original.userInfo);

  const db = createDb();
  const submitMain = loadCloudFunction('cloudfunctions/submitOrder/index.js', { db, openId: 'customer-a' });
  const unknownFields = ['price', 'totalAmount', 'openId', 'isStaff', 'unexpectedBusinessField'];
  let seed = 0;
  for (const field of unknownFields) {
    seed += 1;
    const response = await submitMain({
      ...validEvent(),
      clientToken: `123e4567-e89b-42d3-a456-${String(seed).padStart(12, '0')}`,
      [field]: field === 'price' || field === 'totalAmount' ? 1 : true,
      ...platformFields()
    });
    assert.equal(response.code, 'INVALID_PARAMS', field);
  }
  const itemPrice = await submitMain({
    ...validEvent(),
    clientToken: '123e4567-e89b-42d3-a456-426614174001',
    items: [{ menuItemId: 'item-rice', quantity: 1, price: 1 }],
    ...platformFields()
  });
  assert.equal(itemPrice.code, 'INVALID_PARAMS');
  assert.equal(db.collections.orders.size, 0);

  const queryDb = createDatabase({ collections: { orders: [], staff: [] } });
  const listMain = loadCloudFunction('cloudfunctions/getMyOrders/index.js', { db: queryDb, openId: 'customer-a' });
  const detailMain = loadCloudFunction('cloudfunctions/getOrderDetail/index.js', { db: queryDb, openId: 'customer-a' });
  for (const field of unknownFields) {
    assert.equal((await listMain({ [field]: true, ...platformFields() })).code, 'INVALID_PARAMS');
    assert.equal((await detailMain({ orderId: 'missing', [field]: true, ...platformFields() })).code, 'INVALID_PARAMS');
  }

  const requestSource = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/utils/request.js'), 'utf8');
  assert.doesNotMatch(requestSource, /tcbContext|userInfo/);
});
