const PLATFORM_EVENT_FIELDS = ['tcbContext', 'userInfo'];

// 仅剥离明确识别的平台附加字段，其他未知字段继续交由原业务校验拒绝。
function getBusinessEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return event;
  }
  const businessEvent = { ...event };
  PLATFORM_EVENT_FIELDS.forEach((field) => {
    delete businessEvent[field];
  });
  return businessEvent;
}

module.exports = {
  PLATFORM_EVENT_FIELDS,
  getBusinessEvent
};
