function assertMoney(value, fieldName = '金额') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${fieldName}必须为非负整数分`);
  }
  return value;
}

function formatMoney(value) {
  assertMoney(value);
  const digits = String(value).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function multiplyMoney(price, quantity) {
  assertMoney(price, '菜品价格');
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new Error('菜品数量必须为非负整数');
  }
  return assertMoney(price * quantity, '菜品小计');
}

function sumMoney(amounts) {
  const total = amounts.reduce((sum, amount) => {
    assertMoney(amount);
    return sum + amount;
  }, 0);
  return assertMoney(total, '订单金额');
}

module.exports = {
  formatMoney,
  multiplyMoney,
  sumMoney
};
