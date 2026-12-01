const crypto = require('crypto');

function generateOrderNo(now = new Date()) {
  const chinaTime = new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString();
  const timestamp = chinaTime.slice(0, 19).replace(/\D/g, '');
  const milliseconds = chinaTime.slice(20, 23);
  const randomPart = String(crypto.randomInt(0, 1000)).padStart(3, '0');
  return `${timestamp}${milliseconds}${randomPart}`;
}

module.exports = {
  generateOrderNo
};
