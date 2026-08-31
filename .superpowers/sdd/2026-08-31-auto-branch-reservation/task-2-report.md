# 任务 2：地区字段与旧数据兼容报告

## TDD 记录

### RED

执行命令：

```sh
node --test tests/reservation-core.test.cjs
```

关键输出：`旧预约人数据补齐空地区且保留原字段` 失败；实际值为 `{ province: undefined, city: undefined, district: undefined }`，期望值为三个空字符串。总计 7 项，其中 6 项通过、1 项失败。

### GREEN

同一命令在实现后输出：7 项通过、0 项失败。新增测试验证旧记录补齐 `province`、`city`、`district`，并保留未知字段 `customField`。

## 实现内容

- `ReservationCore.normalizeReservationEntry()` 现在保留未知字段，并补齐省、市、区县以及既有标准字段；保留任务 1 的字符串去首尾空白行为。
- 数据清洗、新建记录、旧存储加载、JSON 导入和导出均调用该规范化函数。
- 卡片展示姓名、身份证、手机号、省、市、区县六个字段。
- 仅在建设银行（`ccb.com`）与工商银行（`icbc.com`）页面要求省、市、区县，缺失时提示 `请完善省、市、区县信息！`；其他银行仍仅校验姓名、身份证、手机号。
- 用户脚本版本更新至 `2.2.13`，并补充发布说明；两份示例 JSON 增加合成的北京地区字段。

## 最终验证

```sh
node --test tests/reservation-core.test.cjs
python3 -m json.tool test_data.json >/dev/null
python3 -m json.tool test_data_full.json >/dev/null
node --check script.user.js
git diff --check
```

所有命令退出码均为 0；Node 测试结果为 7 通过、0 失败。

## 修改文件

- `script.user.js`
- `tests/reservation-core.test.cjs`
- `test_data.json`
- `test_data_full.json`
- `release.md`

## 自审与疑虑

- 已确认未知字段经规范化、清洗和导出均会保留；导出仍剔除内部 `index`。
- 未进行真实建行、工行、邮储或中行页面的浏览器手动验证；本任务范围内已完成语法与核心单元验证。
