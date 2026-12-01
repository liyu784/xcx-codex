# 微信点单小程序

基于微信原生小程序和微信云开发的单门店点单系统。当前交付范围为任务书的阶段 0 至阶段 3，不包含店员工作台、在线支付、订阅消息或云打印。

## 当前状态

- 已完成最小小程序骨架、云开发单一配置入口和数据库设计。
- 已完成云函数公共返回、异常处理、OPENID 获取、店员鉴权、金额及分页校验。
- `getBootstrap` 已部署，阶段 0/1 云端基础验证已由项目所有者确认通过。
- 已完成顾客菜单、分类、本地购物车、确认订单页及最新价格核对。
- 阶段 2 模拟器验收已由项目所有者确认通过。
- 已实现服务端计价、确定性 ID 与唯一索引双重幂等下单、顾客订单分页和详情 5 秒轮询。
- 已通过公共事件模块统一兼容平台注入的 `tcbContext` 和 `userInfo`，三个订单函数需重新部署后进行真实云端验证。
- 阶段 3 的 orders 集合/索引、三个新云函数部署及云端/页面验证仍待人工执行。

## 目录指南

```text
miniprogram/                 小程序页面、工具与云环境配置
cloudfunctions/_shared/      云函数公共模块的唯一维护源
cloudfunctions/getBootstrap/ 可独立上传的菜单初始化云函数
cloudfunctions/submitOrder/  服务端计价与幂等下单云函数
cloudfunctions/getMyOrders/  当前顾客订单分页云函数
cloudfunctions/getOrderDetail/ 订单归属校验与详情云函数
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
$tests = Get-ChildItem -LiteralPath 'work/tests' -Filter '*.test.js' | ForEach-Object { $_.FullName }
node --test $tests
```

首次导入和云端操作见 [部署说明](docs/部署说明.md)，阶段 3 集合、部署和验收见 [阶段3部署与验证](docs/阶段3部署与验证.md)，接口约定见 [接口清单](docs/接口清单.md)。
