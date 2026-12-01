const { BusinessError } = require('./shared/errors');
const { LIMITS } = require('./constants');

const CLIENT_TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertOnlyFields(value, allowedFields) {
  const invalidField = Object.keys(value).find((key) => !allowedFields.includes(key));
  if (invalidField) {
    throw new BusinessError('INVALID_PARAMS', `不支持的参数：${invalidField}`);
  }
}

function invalidItems(message) {
  throw new BusinessError('INVALID_ITEMS', message);
}

function normalizePayload(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw new BusinessError('INVALID_PARAMS', '下单参数必须为对象');
  }
  assertOnlyFields(event, ['clientToken', 'tableNo', 'items', 'remark']);

  if (typeof event.clientToken !== 'string' || !CLIENT_TOKEN_PATTERN.test(event.clientToken.trim())) {
    throw new BusinessError('INVALID_PARAMS', 'clientToken 必须为有效 UUID');
  }
  if (typeof event.tableNo !== 'string' || !event.tableNo.trim() || event.tableNo.trim().length > 20) {
    throw new BusinessError('INVALID_TABLE_NO', '桌号不能为空且不能超过 20 个字符');
  }
  if (event.remark !== undefined && typeof event.remark !== 'string') {
    throw new BusinessError('INVALID_PARAMS', '订单备注必须为字符串');
  }
  const remark = event.remark || '';
  if (remark.length > 100) {
    throw new BusinessError('INVALID_PARAMS', '订单备注不能超过 100 个字符');
  }
  if (!Array.isArray(event.items) || event.items.length === 0) {
    invalidItems('订单至少需要一个菜品');
  }
  if (event.items.length > LIMITS.MAX_INPUT_ITEMS) {
    invalidItems(`订单菜品行不能超过 ${LIMITS.MAX_INPUT_ITEMS} 行`);
  }

  const merged = new Map();
  event.items.forEach((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      invalidItems('菜品参数必须为对象');
    }
    assertOnlyFields(item, ['menuItemId', 'quantity']);
    if (typeof item.menuItemId !== 'string' || !item.menuItemId.trim() || item.menuItemId.trim().length > 64) {
      invalidItems('菜品 ID 无效');
    }
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0 || item.quantity > LIMITS.MAX_ITEM_QUANTITY) {
      invalidItems(`单项菜品数量必须为 1 至 ${LIMITS.MAX_ITEM_QUANTITY} 的整数`);
    }
    const menuItemId = item.menuItemId.trim();
    const quantity = (merged.get(menuItemId) || 0) + item.quantity;
    if (quantity > LIMITS.MAX_ITEM_QUANTITY) {
      invalidItems(`同一菜品合并后不能超过 ${LIMITS.MAX_ITEM_QUANTITY} 份`);
    }
    merged.set(menuItemId, quantity);
  });

  if (merged.size > LIMITS.MAX_DISTINCT_ITEMS) {
    invalidItems(`订单菜品不能超过 ${LIMITS.MAX_DISTINCT_ITEMS} 种`);
  }
  const items = Array.from(merged, ([menuItemId, quantity]) => ({ menuItemId, quantity }));
  const totalQuantity = items.reduce((total, item) => total + item.quantity, 0);
  if (totalQuantity > LIMITS.MAX_TOTAL_QUANTITY) {
    invalidItems(`整单菜品不能超过 ${LIMITS.MAX_TOTAL_QUANTITY} 份`);
  }

  return {
    clientToken: event.clientToken.trim().toLowerCase(),
    tableNo: event.tableNo.trim(),
    items,
    remark: remark.trim()
  };
}

module.exports = {
  normalizePayload
};
