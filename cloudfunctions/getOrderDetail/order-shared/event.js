// 仅剥离平台注入字段，其他未知字段继续交由原业务校验拒绝。
function getBusinessEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return event;
  }
  const businessEvent = { ...event };
  delete businessEvent.tcbContext;
  return businessEvent;
}

module.exports = {
  getBusinessEvent
};
