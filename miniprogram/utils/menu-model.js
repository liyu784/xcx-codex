const { formatMoney, multiplyMoney, sumMoney } = require('./money');

function normalizeBootstrap(data) {
  if (!data || typeof data !== 'object' || !data.store || !Array.isArray(data.categories) || !Array.isArray(data.items)) {
    throw new Error('菜单数据格式异常，请稍后重试');
  }

  const store = data.store;
  if (typeof store.storeName !== 'string' || typeof store.isOpen !== 'boolean' || !Array.isArray(store.allowTableNos)) {
    throw new Error('门店数据不完整，请稍后重试');
  }

  const categories = data.categories
    .filter((category) => category && category.enabled !== false)
    .map((category) => ({
      _id: String(category._id || ''),
      name: String(category.name || '未命名分类'),
      sort: Number.isFinite(category.sort) ? category.sort : 0
    }))
    .filter((category) => category._id);

  const items = data.items
    .filter((item) => item && item.enabled !== false)
    .map((item) => {
      if (!Number.isSafeInteger(item.price) || item.price < 0) {
        throw new Error('菜品价格数据异常，请稍后重试');
      }
      return {
        _id: String(item._id || ''),
        categoryId: String(item.categoryId || ''),
        name: String(item.name || '未命名菜品'),
        description: typeof item.description === 'string' ? item.description : '',
        imageFileId: typeof item.imageFileId === 'string' ? item.imageFileId : '',
        price: item.price,
        soldOut: item.soldOut === true,
        sort: Number.isFinite(item.sort) ? item.sort : 0
      };
    })
    .filter((item) => item._id);

  return {
    store: {
      storeName: store.storeName,
      isOpen: store.isOpen,
      notice: typeof store.notice === 'string' ? store.notice : '',
      allowTableNos: store.allowTableNos.filter((tableNo) => typeof tableNo === 'string' && tableNo)
    },
    categories,
    items
  };
}

function calculateCart(items, cart) {
  const itemMap = new Map(items.map((item) => [item._id, item]));
  const amounts = [];
  let totalQuantity = 0;
  let unavailableCount = 0;

  Object.keys(cart).forEach((menuItemId) => {
    const quantity = cart[menuItemId];
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return;
    totalQuantity += quantity;
    const item = itemMap.get(menuItemId);
    if (!item || item.soldOut) {
      unavailableCount += 1;
      return;
    }
    amounts.push(multiplyMoney(item.price, quantity));
  });

  const totalAmount = sumMoney(amounts);
  return {
    totalQuantity,
    totalAmount,
    totalAmountText: formatMoney(totalAmount),
    unavailableCount
  };
}

function buildMenuView(menu, cart, activeCategoryId, imageErrors = {}) {
  const activeExists = menu.categories.some((category) => category._id === activeCategoryId);
  const resolvedCategoryId = activeExists
    ? activeCategoryId
    : (menu.categories[0] ? menu.categories[0]._id : '');
  const items = menu.items.map((item) => ({
    ...item,
    priceText: formatMoney(item.price),
    quantity: cart[item._id] || 0,
    imageFailed: imageErrors[item._id] === true
  }));
  const categories = menu.categories.map((category) => ({
    ...category,
    quantity: items
      .filter((item) => item.categoryId === category._id)
      .reduce((total, item) => total + item.quantity, 0)
  }));

  return {
    categories,
    activeCategoryId: resolvedCategoryId,
    visibleItems: items.filter((item) => item.categoryId === resolvedCategoryId),
    cart: calculateCart(menu.items, cart),
    hasMenuContent: menu.categories.length > 0 && menu.items.length > 0
  };
}

function buildConfirmation(menu, cart, imageErrors = {}) {
  const availableEntries = menu.items
    .filter((item) => cart[item._id] > 0)
    .map((item) => {
      const quantity = cart[item._id];
      const subtotal = multiplyMoney(item.price, quantity);
      return {
        ...item,
        menuItemId: item._id,
        quantity,
        priceText: formatMoney(item.price),
        subtotalText: item.soldOut ? '--' : formatMoney(subtotal),
        imageFailed: imageErrors[item._id] === true,
        missing: false,
        unavailable: item.soldOut,
        statusText: item.soldOut ? '已售罄' : ''
      };
    });
  const knownIds = new Set(menu.items.map((item) => item._id));
  const missingEntries = Object.keys(cart)
    .filter((menuItemId) => cart[menuItemId] > 0 && !knownIds.has(menuItemId))
    .map((menuItemId) => ({
      _id: menuItemId,
      menuItemId,
      name: '菜品已下架或不存在',
      description: '请从本单移除',
      imageFileId: '',
      imageFailed: true,
      quantity: cart[menuItemId],
      priceText: '--',
      subtotalText: '--',
      missing: true,
      unavailable: true,
      statusText: '已失效'
    }));

  return {
    items: [...availableEntries, ...missingEntries],
    ...calculateCart(menu.items, cart)
  };
}

module.exports = {
  normalizeBootstrap,
  calculateCart,
  buildMenuView,
  buildConfirmation
};
