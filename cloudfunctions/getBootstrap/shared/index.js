const { ok, fail } = require('./response');
const { BusinessError, handleError } = require('./errors');
const { getOpenId } = require('./context');
const { requireStaff } = require('./staff');
const validate = require('./validate');
const money = require('./money');

module.exports = {
  ok,
  fail,
  BusinessError,
  handleError,
  getOpenId,
  requireStaff,
  validate,
  money
};

