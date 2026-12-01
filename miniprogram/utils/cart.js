const CART_STORAGE_KEY = 'order_cart_v1';

function normalizeMenuItemId(menuItemId) {
  return typeof menuItemId === 'string' ? menuItemId.trim() : '';
}

function sanitizeCart(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  return Object.keys(value).reduce((cart, key) => {
    const menuItemId = normalizeMenuItemId(key);
    const quantity = value[key];
    if (menuItemId && Number.isSafeInteger(quantity) && quantity > 0) {
      cart[menuItemId] = quantity;
    }
    return cart;
  }, {});
}

function readCart() {
  try {
    return sanitizeCart(wx.getStorageSync(CART_STORAGE_KEY));
  } catch (error) {
    return {};
  }
}

function writeCart(value) {
  const cart = sanitizeCart(value);
  wx.setStorageSync(CART_STORAGE_KEY, cart);
  return cart;
}

function setQuantity(menuItemId, quantity) {
  const normalizedId = normalizeMenuItemId(menuItemId);
  if (!normalizedId) {
    throw new Error('菜品 ID 无效');
  }
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new Error('菜品数量必须为非负整数');
  }

  const cart = readCart();
  if (quantity === 0) {
    delete cart[normalizedId];
  } else {
    cart[normalizedId] = quantity;
  }
  return writeCart(cart);
}

function changeQuantity(menuItemId, difference) {
  if (!Number.isSafeInteger(difference)) {
    throw new Error('数量变化值必须为整数');
  }
  const currentQuantity = readCart()[normalizeMenuItemId(menuItemId)] || 0;
  return setQuantity(menuItemId, Math.max(0, currentQuantity + difference));
}

function clearCart() {
  wx.removeStorageSync(CART_STORAGE_KEY);
}

module.exports = {
  CART_STORAGE_KEY,
  sanitizeCart,
  readCart,
  writeCart,
  setQuantity,
  changeQuantity,
  clearCart
};
