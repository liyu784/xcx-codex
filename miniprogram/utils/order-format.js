const { formatMoney } = require('./money');

const ORDER_STATUS_TEXT = {
  PENDING: '待确认',
  PREPARING: '制作中',
  READY: '待取餐',
  COMPLETED: '已完成',
  CANCELLED: '已取消'
};

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatDateTime(timestamp) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) return '';
  const date = new Date(timestamp + 8 * 60 * 60 * 1000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function formatOrderSummary(order) {
  return {
    ...order,
    createdAtText: formatDateTime(order.createdAt),
    totalAmountText: formatMoney(order.totalAmount),
    orderStatusText: ORDER_STATUS_TEXT[order.orderStatus] || '状态未知',
    payStatusText: order.payStatus === 'PAID' ? '已付款' : '未付款',
    isPaid: order.payStatus === 'PAID'
  };
}

function formatOrderDetail(order) {
  return {
    ...formatOrderSummary(order),
    items: (order.items || []).map((item) => ({
      ...item,
      priceText: formatMoney(item.price),
      subtotalText: formatMoney(item.subtotal)
    })),
    updatedAtText: formatDateTime(order.updatedAt),
    completedAtText: order.completedAt === null ? '' : formatDateTime(order.completedAt)
  };
}

module.exports = {
  formatDateTime,
  formatOrderSummary,
  formatOrderDetail
};
