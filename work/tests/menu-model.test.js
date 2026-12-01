const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeBootstrap,
  calculateCart,
  buildMenuView,
  buildConfirmation
} = require('../../miniprogram/utils/menu-model');

function createMenu() {
  return normalizeBootstrap({
    store: {
      storeName: '示例门店',
      isOpen: false,
      notice: '请按订单金额线下扫码付款',
      allowTableNos: ['A01', 'A02']
    },
    categories: [
      { _id: 'category-main', name: '主食', sort: 1 },
      { _id: 'category-drink', name: '饮品', sort: 2 },
      { _id: 'category-hidden', name: '下架分类', enabled: false, sort: 3 }
    ],
    items: [
      { _id: 'item-rice', categoryId: 'category-main', name: '卤肉饭', price: 2500, soldOut: false, sort: 1 },
      { _id: 'item-sold-out', categoryId: 'category-main', name: '牛肉面', price: 3200, soldOut: true, sort: 2 },
      { _id: 'item-tea', categoryId: 'category-drink', name: '柠檬茶', price: 1800, soldOut: false, sort: 1 },
      { _id: 'item-disabled', categoryId: 'category-main', name: '下架菜', price: 1000, enabled: false, sort: 3 }
    ]
  });
}

test('菜单模型防御性过滤下架数据并保留售罄状态', () => {
  const menu = createMenu();
  assert.equal(menu.store.isOpen, false);
  assert.deepEqual(menu.categories.map((item) => item._id), ['category-main', 'category-drink']);
  assert.deepEqual(menu.items.map((item) => item._id), ['item-rice', 'item-sold-out', 'item-tea']);
  assert.equal(menu.items[1].soldOut, true);
});

test('购物车汇总使用最新整数价格并单独标记失效项', () => {
  const menu = createMenu();
  const cart = {
    'item-rice': 2,
    'item-tea': 1,
    'item-sold-out': 4,
    'item-removed': 1
  };
  const totals = calculateCart(menu.items, cart);

  assert.equal(totals.totalQuantity, 8);
  assert.equal(totals.totalAmount, 6800);
  assert.equal(totals.totalAmountText, '68.00');
  assert.equal(totals.unavailableCount, 2);
});

test('分类视图恢复数量、保留空分类并标记图片失败', () => {
  const view = buildMenuView(createMenu(), { 'item-rice': 2 }, 'unknown', { 'item-rice': true });

  assert.equal(view.activeCategoryId, 'category-main');
  assert.equal(view.categories.length, 2);
  assert.equal(view.categories[0].quantity, 2);
  assert.equal(view.visibleItems.length, 2);
  assert.equal(view.visibleItems[0].quantity, 2);
  assert.equal(view.visibleItems[0].imageFailed, true);
  assert.equal(view.visibleItems[0].priceText, '25.00');
});

test('确认页使用本次接口价格，售罄和下架菜品不计入有效金额', () => {
  const confirmation = buildConfirmation(createMenu(), {
    'item-rice': 2,
    'item-sold-out': 1,
    'item-removed': 3
  });

  assert.equal(confirmation.items.length, 3);
  const rice = confirmation.items.find((item) => item._id === 'item-rice');
  const soldOut = confirmation.items.find((item) => item._id === 'item-sold-out');
  const removed = confirmation.items.find((item) => item._id === 'item-removed');
  assert.equal(rice.priceText, '25.00');
  assert.equal(rice.subtotalText, '50.00');
  assert.equal(soldOut.unavailable, true);
  assert.equal(soldOut.subtotalText, '--');
  assert.equal(removed.missing, true);
  assert.equal(removed.quantity, 3);
  assert.equal(confirmation.totalAmountText, '50.00');
  assert.equal(confirmation.unavailableCount, 2);
});

test('非法菜品价格不会被当作有效金额展示', () => {
  assert.throws(
    () => normalizeBootstrap({
      store: { storeName: '门店', isOpen: true, allowTableNos: [] },
      categories: [],
      items: [{ _id: 'bad', price: 10.5 }]
    }),
    /价格数据异常/
  );
});
