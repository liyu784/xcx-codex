const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const sourceDir = path.join(projectRoot, 'cloudfunctions', '_shared');
const targetDir = path.join(projectRoot, 'cloudfunctions', 'getBootstrap', 'shared');

fs.mkdirSync(targetDir, { recursive: true });
const files = fs.readdirSync(sourceDir)
  .filter((fileName) => fileName.endsWith('.js'))
  .sort();

for (const fileName of files) {
  fs.copyFileSync(path.join(sourceDir, fileName), path.join(targetDir, fileName));
}

console.log(`已同步 ${files.length} 个公共模块到 getBootstrap/shared`);

