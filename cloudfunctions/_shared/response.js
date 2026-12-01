function ok(data = {}, message = '成功') {
  return {
    code: 'OK',
    message,
    data
  };
}

function fail(code, message, data = null) {
  return {
    code,
    message,
    data
  };
}

module.exports = {
  ok,
  fail
};

