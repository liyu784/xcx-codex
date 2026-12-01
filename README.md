# 微信点单小程序

基于微信原生小程序和微信云开发的单门店点单系统。当前交付范围严格限定为任务书的阶段 0、阶段 1，不包含下单、支付、订单或店员页面。

## 当前状态

- 已完成最小小程序骨架、云开发单一配置入口和数据库设计。
- 已完成云函数公共返回、异常处理、OPENID 获取、店员鉴权、金额及分页校验。
- 已完成 `getBootstrap` 云函数及本地模拟测试。
- 正式 AppID、云环境、数据库、部署、开发者工具和真机验证待项目所有者执行。

## 目录指南

```text
miniprogram/                 小程序代码与云环境配置
cloudfunctions/_shared/      云函数公共模块的唯一维护源
cloudfunctions/getBootstrap/ 可独立上传的菜单初始化云函数
docs/                       数据库、接口、部署和测试文档
work/seed/                  云数据库逐行 JSON 测试数据
work/tests/                 Node.js 内置测试运行器用例
work/sync-shared.js         将公共模块同步到函数目录
TASKS.md                    阶段状态登记
WORK_LOG.md                 工作记录
```

修改 `cloudfunctions/_shared/` 后，必须执行：

```powershell
node work/sync-shared.js
```

`cloudfunctions/_shared/` 是公共源码目录，不是需要单独部署的云函数。`getBootstrap/shared/` 是上传时使用的自包含副本，不应脱离同步流程单独修改。

## 本地自测

需要 Node.js 18 或更高版本，无需安装第三方测试框架：

```powershell
node --test work/tests/shared.test.js work/tests/bootstrap.test.js work/tests/project.test.js
```

首次导入和云端操作见 [部署说明](docs/部署说明.md)，接口约定见 [接口清单](docs/接口清单.md)。

