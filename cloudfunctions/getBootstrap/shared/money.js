const { BusinessError } = require('./errors');

function assertMoney(value, fieldName = '金额') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new BusinessError('INVALID_PARAMS', `${fieldName}必须为非负整数分`);
  }
  return value;
}

function multiplyMoney(price, quantity) {
  assertMoney(price, '菜品单价');
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new BusinessError('INVALID_PARAMS', '菜品数量必须为非负整数');
  }
  const subtotal = price * quantity;
  return assertMoney(subtotal, '菜品小计');
}

function sumMoney(amounts) {
  if (!Array.isArray(amounts)) {
    throw new BusinessError('INVALID_PARAMS', '金额列表必须为数组');
  }
  const total = amounts.reduce((sum, amount) => {
    assertMoney(amount);
    return sum + amount;
  }, 0);
  return assertMoney(total, '订单总金额');
}

module.exports = {
  assertMoney,
  multiplyMoney,
  sumMoney
};

