const test = require('node:test');
const assert = require('node:assert/strict');

const money = require('../../miniprogram/utils/money');
const cartStore = require('../../miniprogram/utils/cart');

test('整数分格式化不使用浮点元换算', () => {
  assert.equal(money.formatMoney(0), '0.00');
  assert.equal(money.formatMoney(5), '0.05');
  assert.equal(money.formatMoney(50), '0.50');
  assert.equal(money.formatMoney(1800), '18.00');
  assert.equal(money.formatMoney(123456), '1234.56');
  assert.equal(money.multiplyMoney(1800, 2), 3600);
  assert.equal(money.sumMoney([3600, 3200]), 6800);
  assert.throws(() => money.formatMoney(18.5));
  assert.throws(() => money.formatMoney(-1));
  assert.throws(() => money.multiplyMoney(100, 1.5));
});

test('购物车只持久化菜品 ID 和正整数数量', (t) => {
  const storage = {};
  const originalWx = global.wx;
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = JSON.parse(JSON.stringify(value)); },
    removeStorageSync: (key) => { delete storage[key]; }
  };
  t.after(() => { global.wx = originalWx; });

  cartStore.setQuantity('item-rice', 2);
  cartStore.setQuantity('item-tea', 1);
  assert.deepEqual(storage[cartStore.CART_STORAGE_KEY], {
    'item-rice': 2,
    'item-tea': 1
  });
  assert.equal(storage[cartStore.CART_STORAGE_KEY].price, undefined);
  assert.equal(storage[cartStore.CART_STORAGE_KEY].name, undefined);

  cartStore.changeQuantity('item-rice', 1);
  assert.deepEqual(cartStore.readCart(), { 'item-rice': 3, 'item-tea': 1 });
  cartStore.setQuantity('item-tea', 0);
  assert.deepEqual(cartStore.readCart(), { 'item-rice': 3 });
  assert.throws(() => cartStore.setQuantity('item-rice', -1));
  assert.throws(() => cartStore.setQuantity('item-rice', 1.5));
  assert.throws(() => cartStore.setQuantity('', 1));
});

test('页面重开可从 storage 恢复，损坏数据不会进入购物车', (t) => {
  const storage = {
    [cartStore.CART_STORAGE_KEY]: {
      'item-rice': 2,
      'item-zero': 0,
      'item-float': 1.5,
      'item-object': { quantity: 3, price: 999 }
    }
  };
  const originalWx = global.wx;
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; }
  };
  t.after(() => { global.wx = originalWx; });

  const modulePath = require.resolve('../../miniprogram/utils/cart');
  delete require.cache[modulePath];
  const reopenedCart = require('../../miniprogram/utils/cart');
  assert.deepEqual(reopenedCart.readCart(), { 'item-rice': 2 });
  reopenedCart.clearCart();
  assert.equal(storage[cartStore.CART_STORAGE_KEY], undefined);
});
