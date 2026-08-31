# 任务 1 报告：预约核心逻辑

## 实现内容

- 增加 `ReservationCore` 纯逻辑 API：地区名规范化、网点选择、预约数量计算、运行门闩及预约记录规范化。
- 在用户脚本初始化 IIFE 开头增加 Node 环境短路，Node 加载时不访问 `document` 或 GM API。
- 导出核心 API，并将脚本版本从 2.2.11 提升至 2.2.12。

## 修改文件

- `script.user.js`
- `tests/reservation-core.test.cjs`

## TDD 证据

RED 命令：`node --test tests/reservation-core.test.cjs`

关键输出：加载脚本时 `ReferenceError: document is not defined`（原有初始化未做 Node 短路）。

GREEN 命令：`node --test tests/reservation-core.test.cjs && node --check script.user.js`

关键输出：`tests 5`、`pass 5`；语法检查退出码为 0。

## 测试结果

5 个核心测试全部通过，覆盖预设区县优先及额度/页面顺序、零额度回退、数量上限、运行内动作去重与失效，以及预约记录字段规范化。

## 自审

- 仅在 Node 环境增加导出与初始化短路，浏览器路径仍执行原有初始化。
- 网点选择不改变输入数组，空网点集合返回 `null`。
- 工作区存在其他并行变更时未还原或覆盖。

## 疑虑

- 任务简报给出的核心 API 代码未定义 `normalizeReservationEntry`，但文件清单明确要求导出该 API；本实现采用五个标准字段的非变异 trim 规范化，后续银行适配器如需保留额外字段需另行约定。

## 第 1 轮 Important 修复

### 修改文件

- `tests/reservation-core.test.cjs`：增加 `computeReservationAmount(30, 0) === 0` 回归用例。
- `script.user.js`：区分显式页面上限 `0` 与未提供、空字符串或非有限无效值；更新版本为 2.2.12（原已更新）。
- `release.md`：补充 v2.2.12 核心逻辑、Node 测试支持及零上限修复说明。

### RED/GREEN 与覆盖测试

RED 命令：`node --test tests/reservation-core.test.cjs`

关键输出：新增测试失败，`AssertionError: 20 !== 0`（5 通过、1 失败）。

GREEN 命令：`node --test tests/reservation-core.test.cjs && node --check script.user.js && git diff --check`

关键输出：`tests 6`、`pass 6`、`fail 0`；语法检查和 diff 检查均退出码为 0。

### 自审与疑虑

- 页面上限为 `0` 时计算结果为 `0`；未提供、空字符串或非有限值继续使用默认上限 20。
- 本轮仅处理 Important 发现，未处理 `normalizeReservationEntry` 范围意见；该意见留给任务 2 控制器。
