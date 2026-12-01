const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const sourceDir = path.join(projectRoot, 'cloudfunctions', '_shared');
const orderSourceDir = path.join(projectRoot, 'cloudfunctions', '_order_shared');
const targetNames = ['getBootstrap', 'submitOrder', 'getMyOrders', 'getOrderDetail'];

const files = fs.readdirSync(sourceDir)
  .filter((fileName) => fileName.endsWith('.js'))
  .sort();
const orderFiles = fs.readdirSync(orderSourceDir)
  .filter((fileName) => fileName.endsWith('.js'))
  .sort();

for (const targetName of targetNames) {
  const targetDir = path.join(projectRoot, 'cloudfunctions', targetName, 'shared');
  fs.mkdirSync(targetDir, { recursive: true });
  for (const fileName of files) {
    fs.copyFileSync(path.join(sourceDir, fileName), path.join(targetDir, fileName));
  }

  if (targetName !== 'getBootstrap') {
    const orderTargetDir = path.join(projectRoot, 'cloudfunctions', targetName, 'order-shared');
    fs.mkdirSync(orderTargetDir, { recursive: true });
    for (const fileName of orderFiles) {
      fs.copyFileSync(path.join(orderSourceDir, fileName), path.join(orderTargetDir, fileName));
    }
  }
}

console.log(`已同步 ${files.length} 个公共模块到 ${targetNames.length} 个云函数，订单模块同步到 3 个云函数`);
