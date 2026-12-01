// 首版单桌保护上限，集中定义以避免异常大订单和恶意数组输入。
const LIMITS = Object.freeze({
  MAX_INPUT_ITEMS: 60,
  MAX_DISTINCT_ITEMS: 30,
  MAX_ITEM_QUANTITY: 20,
  MAX_TOTAL_QUANTITY: 60,
  MAX_ORDER_NO_ATTEMPTS: 5,
  MAX_CONFLICT_READS: 3
});

module.exports = {
  LIMITS
};
