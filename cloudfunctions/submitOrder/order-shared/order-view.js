function toTimestamp(value, required = true) {
  if (value === undefined || value === null) {
    if (required) {
      throw new Error('订单时间字段缺失');
    }
    return null;
  }
  const timestamp = value instanceof Date
    ? value.getTime()
    : (Number.isSafeInteger(value) ? value : NaN);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error('订单时间字段异常');
  }
  return timestamp;
}

function getTotalQuantity(order) {
  return (Array.isArray(order.items) ? order.items : [])
    .reduce((total, item) => total + item.quantity, 0);
}

function normalizePayStatus(order) {
  return order.payStatus === 'PAID' ? 'PAID' : 'UNPAID';
}

function toSubmitResult(order) {
  return {
    orderId: order._id,
    orderNo: order.orderNo,
    totalAmount: order.totalAmount,
    orderStatus: order.orderStatus,
    payStatus: normalizePayStatus(order)
  };
}

function toOrderSummary(order) {
  return {
    orderId: order._id,
    orderNo: order.orderNo,
    tableNo: order.tableNo,
    totalQuantity: getTotalQuantity(order),
    totalAmount: order.totalAmount,
    orderStatus: order.orderStatus,
    payStatus: normalizePayStatus(order),
    createdAt: toTimestamp(order.createdAt)
  };
}

function toOrderDetail(order) {
  return {
    orderId: order._id,
    orderNo: order.orderNo,
    tableNo: order.tableNo,
    items: (order.items || []).map((item) => ({
      menuItemId: item.menuItemId,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      subtotal: item.subtotal
    })),
    remark: typeof order.remark === 'string' ? order.remark : '',
    totalQuantity: getTotalQuantity(order),
    totalAmount: order.totalAmount,
    orderStatus: order.orderStatus,
    payStatus: normalizePayStatus(order),
    createdAt: toTimestamp(order.createdAt),
    updatedAt: toTimestamp(order.updatedAt),
    completedAt: toTimestamp(order.completedAt, false),
    cancelReason: typeof order.cancelReason === 'string' ? order.cancelReason : ''
  };
}

module.exports = {
  toTimestamp,
  toSubmitResult,
  toOrderSummary,
  toOrderDetail
};
