# 建行与工行自动网点预约实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 在现有一键填充中，为建行和工行自动选择预设城市内额度最高的网点、填写最大数量、完成验证码等待、自动获取一次短信、勾选协议并单次提交。

**架构：** 在单文件 userscript 中增加可独立测试的 `ReservationCore`、银行适配器和单向预约状态机。纯逻辑通过 Node 内置测试验证；DOM 适配器通过本地浏览器场景页和 Patchright 验证，生产代码仍由 `script.user.js` 单文件发布。

**技术栈：** 原生 JavaScript、Tampermonkey GM API、DOM/MutationObserver、Node.js `node:test`、静态 HTML 场景页、Patchright CLI。

---

## 文件结构

- 修改：`script.user.js` — 核心选择逻辑、地区字段、状态机、验证码/短信协调器、建行与工行适配器及流程入口。
- 创建：`tests/reservation-core.test.cjs` — 地区规范化、网点排序、数量上限、数据兼容及一次性门闩测试。
- 创建：`tests/reservation-runner.html` — 无依赖浏览器测试入口，加载 userscript 和场景测试。
- 创建：`tests/reservation-browser.test.js` — 建行/工行 DOM、异步联动、验证码、短信和单次提交测试。
- 修改：`docs/test-pages/建设银行PC端.html` — 补齐可控地区、网点额度、验证码和短信场景。
- 修改：`docs/test-pages/建设银行移动端.html` — 补齐建行移动端等价场景。
- 修改：`docs/test-pages/工商银行PC端.html` — 补齐 Element UI 风格地区和额度场景。
- 修改：`docs/test-pages/工商银行移动端.html` — 补齐工行移动端等价场景。
- 修改：`test_data.json`、`test_data_full.json` — 增加地区字段样例并保留旧数据兼容样例。
- 修改：`README.md`、`release.md` — 记录新流程、人工验证码边界及发布说明。

## 统一验证命令

纯逻辑和语法：

```bash
node --test tests/reservation-core.test.cjs
node --check script.user.js
```

浏览器场景测试：先在一个终端运行 `python3 -m http.server 8000`，再运行：

```bash
uvx patchright-cli -s=reservation-tests open http://localhost:8000/tests/reservation-runner.html
echo 'JSON.stringify(window.__reservationTestResults)' | uvx patchright-cli -s=reservation-tests eval
uvx patchright-cli -s=reservation-tests close
```

预期结果包含 `"failed":0`，且每个场景的 `passed` 为 `true`。

### 任务 1：建立可测试的预约核心逻辑

**文件：**
- 修改：`script.user.js:72-180`
- 创建：`tests/reservation-core.test.cjs`

- [ ] **步骤 1：编写地区、网点、数量和门闩的失败测试**

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeRegionName,
    chooseBestBranch,
    computeReservationAmount,
    createRunGuard,
    normalizeReservationEntry
} = require('../script.user.js');

test('优先预设区县并按额度及页面顺序排序', () => {
    const branches = [
        { name: '乙网点', district: '鼓楼区', quota: 12, pageOrder: 1 },
        { name: '甲网点', district: '鼓楼区', quota: 12, pageOrder: 0 },
        { name: '跨区高额度', district: '仓山区', quota: 20, pageOrder: 2 }
    ];
    assert.equal(chooseBestBranch(branches, '鼓楼').name, '甲网点');
});

test('预设区县零额度时回退到同城最高额度', () => {
    const branches = [
        { name: '预设区', district: '鼓楼区', quota: 0, pageOrder: 0 },
        { name: '仓山一', district: '仓山区', quota: 8, pageOrder: 1 },
        { name: '晋安一', district: '晋安区', quota: 15, pageOrder: 2 }
    ];
    assert.equal(chooseBestBranch(branches, '鼓楼区').name, '晋安一');
});

test('数量受20、库存和页面上限共同限制', () => {
    assert.equal(computeReservationAmount(30, 10), 10);
    assert.equal(computeReservationAmount(12, 20), 12);
    assert.equal(computeReservationAmount(50, 50), 20);
});

test('短信与提交动作每次运行只能领取一次', () => {
    const guard = createRunGuard('run-1');
    assert.equal(guard.claim('sms'), true);
    assert.equal(guard.claim('sms'), false);
    assert.equal(guard.claim('submit'), true);
    guard.invalidate();
    assert.equal(guard.claim('consent'), false);
});
```

- [ ] **步骤 2：运行测试并确认因导出不存在而失败**

运行：`node --test tests/reservation-core.test.cjs`

预期：FAIL，错误包含 `normalizeRegionName is not a function` 或缺少导出。

- [ ] **步骤 3：实现最小核心 API 和 Node 环境短路**

在现有 IIFE 前定义并导出以下 API；浏览器继续进入原有初始化，Node 环境不访问 `document` 或 GM API。

```js
const ReservationCore = (() => {
    const normalizeRegionName = (value = '') => value
        .trim()
        .replace(/\s+/g, '')
        .replace(/(特别行政区|自治区|自治州|省|市|区|县)$/u, '');

    function chooseBestBranch(branches, preferredDistrict) {
        const available = branches.filter(branch => Number(branch.quota) > 0);
        const preferred = normalizeRegionName(preferredDistrict);
        const local = available.filter(branch =>
            normalizeRegionName(branch.district) === preferred
        );
        const pool = local.length ? local : available;
        return [...pool].sort((left, right) =>
            Number(right.quota) - Number(left.quota) ||
            Number(left.pageOrder) - Number(right.pageOrder)
        )[0] || null;
    }

    const computeReservationAmount = (quota, pageLimit) =>
        Math.max(0, Math.min(20, Number(quota) || 0, Number(pageLimit) || 20));

    function createRunGuard(id) {
        let active = true;
        const claimed = new Set();
        return {
            id,
            isActive: () => active,
            invalidate: () => { active = false; },
            claim(action) {
                if (!active || claimed.has(action)) return false;
                claimed.add(action);
                return true;
            }
        };
    }

    return { normalizeRegionName, chooseBestBranch, computeReservationAmount, createRunGuard };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = ReservationCore;
}
```

在 IIFE 开头添加 `if (typeof document === 'undefined') return;`。

- [ ] **步骤 4：运行核心测试与语法检查**

运行：`node --test tests/reservation-core.test.cjs && node --check script.user.js`

预期：4 个测试通过，语法检查退出码为 0。

- [ ] **步骤 5：提交核心逻辑**

```bash
git add script.user.js tests/reservation-core.test.cjs
git commit -m "Test: add reservation selection core"
```

### 任务 2：增加地区字段及旧数据兼容

**文件：**
- 修改：`script.user.js:338-460, 622-839, 1614-1765, 1977-2024`
- 修改：`tests/reservation-core.test.cjs`
- 修改：`test_data.json`
- 修改：`test_data_full.json`

- [ ] **步骤 1：编写旧数据规范化失败测试**

```js
test('旧预约人数据补齐空地区且保留原字段', () => {
    const entry = normalizeReservationEntry({
        name: '测试用户', idCard: '110101199001011234', mobile: '13800138000'
    });
    assert.deepEqual(
        { province: entry.province, city: entry.city, district: entry.district },
        { province: '', city: '', district: '' }
    );
    assert.equal(entry.name, '测试用户');
});
```

- [ ] **步骤 2：运行测试并确认缺少 `normalizeReservationEntry`**

运行：`node --test tests/reservation-core.test.cjs`

预期：FAIL，错误包含 `normalizeReservationEntry is not a function`。

- [ ] **步骤 3：实现数据默认值、UI 和导入导出**

在 `ReservationCore` 中增加并导出：

```js
function normalizeReservationEntry(entry = {}) {
    return {
        ...entry,
        name: entry.name || '',
        idCard: entry.idCard || '',
        mobile: entry.mobile || '',
        province: entry.province || '',
        city: entry.city || '',
        district: entry.district || '',
        branch: entry.branch || '',
        amount: entry.amount || ''
    };
}
```

将卡片字段改为：

```js
const fields = ['name', 'idCard', 'mobile', 'province', 'city', 'district'];
const labels = ['姓名', '身份证', '手机号', '省', '市', '区县'];
```

`DataManager.clean()`、创建新记录、加载旧存储、JSON 导入和导出全部调用 `normalizeReservationEntry()`。地区字段为空时姓名按钮校验提示 `请完善省、市、区县信息！`。示例 JSON 使用合成身份数据，并加入 `province`、`city`、`district`。

- [ ] **步骤 4：运行兼容性测试、JSON 和语法检查**

运行：

```bash
node --test tests/reservation-core.test.cjs
python3 -m json.tool test_data.json >/dev/null
python3 -m json.tool test_data_full.json >/dev/null
node --check script.user.js
```

预期：全部退出码为 0；旧数据测试和任务 1 测试全部通过。

- [ ] **步骤 5：提交地区数据与 UI**

```bash
git add script.user.js tests/reservation-core.test.cjs test_data.json test_data_full.json
git commit -m "Feat: store reservation region preferences"
```

### 任务 3：建立浏览器测试入口、异步等待和状态机

**文件：**
- 修改：`script.user.js:173-430, 1287-1375`
- 创建：`tests/reservation-runner.html`
- 创建：`tests/reservation-browser.test.js`

- [ ] **步骤 1：创建会失败的浏览器状态机测试**

`tests/reservation-runner.html`：

```html
<!doctype html>
<html lang="zh-CN" data-jinianbi-test="true">
<head><meta charset="utf-8"><title>预约流程测试</title></head>
<body>
  <div id="fixture"></div>
  <script>
    window.GM_getValue = (_key, fallback) => fallback;
    window.GM_setValue = () => {};
    window.GM_deleteValue = () => {};
  </script>
  <script src="../script.user.js"></script>
  <script src="reservation-browser.test.js"></script>
</body>
</html>
```

测试脚本先断言：

```js
const testCases = [];
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const validEntry = {
    name: '测试用户',
    idCard: '110101199001011234',
    mobile: '13800138000',
    province: '福建省',
    city: '福州市',
    district: '鼓楼区'
};

function setNativeValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
    ).set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
}

function browserTest(name, run) {
    testCases.push({ name, run });
}

browserTest('状态按定义顺序推进且旧运行失效', async () => {
    const { ReservationStateMachine } = window.__JINIANBI_TEST__;
    const machine = new ReservationStateMachine();
    machine.transition('filling-profile');
    machine.transition('selecting-region');
    machine.fail('地区未找到');
    if (machine.state !== 'failed') throw new Error('状态未进入 failed');
    if (machine.guard.isActive()) throw new Error('失败运行仍处于 active');
});

queueMicrotask(async () => {
    const results = [];
    for (const testCase of testCases) {
        try {
            await testCase.run();
            results.push({ name: testCase.name, passed: true });
        } catch (error) {
            results.push({ name: testCase.name, passed: false, error: error.message });
        }
    }
    window.__reservationTestResults = {
        passed: results.filter(result => result.passed).length,
        failed: results.filter(result => !result.passed).length,
        results
    };
});
```

- [ ] **步骤 2：运行本地场景并确认失败**

按“统一验证命令”启动服务器并读取 `window.__reservationTestResults`。

预期：至少 1 个失败，错误说明 `ReservationStateMachine` 不存在。

- [ ] **步骤 3：实现状态机、`waitForMutation` 和测试导出**

状态只能沿设计顺序前进；`fail(reason)` 记录原因并使门闩失效。异步工具签名固定为：

```js
function waitForMutation(root, predicate, timeoutMs = 5000) {
    if (predicate()) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const observer = new MutationObserver(() => {
            if (!predicate()) return;
            observer.disconnect();
            clearTimeout(timer);
            resolve();
        });
        const timer = setTimeout(() => {
            observer.disconnect();
            reject(new Error('页面联动超时'));
        }, timeoutMs);
        observer.observe(root, { childList: true, subtree: true, attributes: true });
    });
}
```

测试页面通过 `data-jinianbi-test="true"` 阻止生产初始化，并暴露：

```js
window.__JINIANBI_TEST__ = {
    ReservationStateMachine,
    waitForMutation,
    ReservationCore
};
```

- [ ] **步骤 4：运行浏览器测试和核心测试**

运行统一验证命令。

预期：浏览器结果 `failed: 0`，Node 测试全部通过。

- [ ] **步骤 5：提交异步基础设施**

```bash
git add script.user.js tests/reservation-runner.html tests/reservation-browser.test.js
git commit -m "Feat: add reservation workflow state machine"
```

### 任务 4：实现建设银行地区与网点适配器

**文件：**
- 修改：`script.user.js:77-170, 1287-1612`
- 修改：`tests/reservation-browser.test.js`
- 修改：`docs/test-pages/建设银行PC端.html`
- 修改：`docs/test-pages/建设银行移动端.html`

- [ ] **步骤 1：添加建行最高额度与跨区县回退失败场景**

在浏览器测试中构造 `#Prov_Cd`、`#City_Cd`、`#CntyAndDstc_Cd`、`#ORG_CODE`、`#xzwd`、`#KYYSPAN`、`#BOOKING_NUM`，并让区县 `change` 事件异步渲染候选：

```js
await browserTest('建行优先预设区县并填写最高可用额度', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼甲', district: '鼓楼区', quota: 8 },
            { name: '鼓楼乙', district: '鼓楼区', quota: 16 },
            { name: '仓山甲', district: '仓山区', quota: 20 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '鼓楼乙') throw new Error(`误选 ${selected.name}`);
    if (document.querySelector('#BOOKING_NUM').value !== '16') throw new Error('数量未填16');
});
```

另加预设区县全部为 0、同城其他区县分别为 9 和 18 的场景，预期选择 18；全市为 0 时预期抛出 `全市暂无可预约网点`。

- [ ] **步骤 2：运行浏览器测试并确认缺少建行适配器**

运行浏览器场景测试。

预期：建行场景失败，错误说明 `CcbReservationAdapter` 不存在。

- [ ] **步骤 3：实现建行 PC/移动端适配器**

实现统一方法：

固定类名和方法签名如下，所有 Promise 拒绝值都使用带中文用户消息的 `Error`：

```text
CcbReservationAdapter(document)
  matches(): boolean
  selectRegion(region): Promise<void>
  listBranchesForDistrict(district): Promise<BranchCandidate[]>
  findAndSelectBestBranch(region): Promise<BranchCandidate>
  getPageLimit(): number
  fillAmount(amount): void
  detectVisualCaptcha(): "none" | "image" | "interactive"
  captureVisualCaptcha(): { element, src } | null
  refreshVisualCaptcha(): boolean
  fillVisualCaptcha(code): boolean
  isVisualCaptchaReady(): boolean
  isSmsCodeReady(): boolean
  requestSmsOnce(guard): boolean
  fillConsent(): boolean
  submitOnce(guard): boolean
```

PC 使用原生 select 及候选网点文本“可预约数量:N”；移动端兼容 `#show_contact`、`#show_changeNet` 和弹层选项。每次选项变化都触发 `input`、`change`，再由 `waitForMutation` 等待下一级。候选对象必须包含 `district`、数值化 `quota`、稳定 `pageOrder` 和可点击 `target`。只在预设区县无正额度时遍历同一城市其他区县。

在测试文件中定义 `installCcbFixture({ preferred, branches })`：清空 `#fixture`，创建上述建行控件；省选择后异步添加“福州市”，市选择后添加所有唯一 `district`，区县选择后将该区县的 `branches` 渲染为带 `data-quota` 的候选链接。点击候选时更新 `#ORG_CODE`、`#xzwd` 和 `#KYYSPAN`，从而让测试验证真实事件链而非直接调用内部选择函数。

- [ ] **步骤 4：更新两份建行测试页并运行验证**

将真实页面的大型无关静态内容保留不动，只在现有地区/网点区域加入确定性测试数据和联动脚本。运行浏览器测试、Node 测试和 `node --check script.user.js`。

预期：建行三个库存场景通过，其他测试无回归。

- [ ] **步骤 5：提交建行适配器**

```bash
git add script.user.js tests/reservation-browser.test.js docs/test-pages/建设银行PC端.html docs/test-pages/建设银行移动端.html
git commit -m "Feat: automate CCB branch selection"
```

### 任务 5：实现工商银行地区与网点适配器

**文件：**
- 修改：`script.user.js:77-170, 1287-1612`
- 修改：`tests/reservation-browser.test.js`
- 修改：`docs/test-pages/工商银行PC端.html`
- 修改：`docs/test-pages/工商银行移动端.html`

- [ ] **步骤 1：添加工行 Element UI 额度失败场景**

构造四个 placeholder 分别为“请选择省份/城市/区县/网点”的 `.el-input__inner`，点击后渲染 `.el-select-dropdown__item`。网点文本使用 `额度为18 福州鼓楼支行`，禁用项使用 `.is-disabled`。

```js
await browserTest('工行跳过零额度并选择同城最高额度网点', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '仓山支行', district: '仓山区', quota: 11 },
            { name: '晋安支行', district: '晋安区', quota: 18 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '晋安支行') throw new Error(`误选 ${selected.name}`);
});
```

- [ ] **步骤 2：运行浏览器测试并确认缺少工行适配器**

运行浏览器场景测试。

预期：工行场景失败，错误说明 `IcbcReservationAdapter` 不存在。

- [ ] **步骤 3：实现工行 PC/移动端适配器**

固定类名和方法签名如下：

```text
IcbcReservationAdapter(document)
  matches(): boolean
  selectElementOption(inputPlaceholder, text): Promise<void>
  listBranchesForDistrict(district): Promise<BranchCandidate[]>
  findAndSelectBestBranch(region): Promise<BranchCandidate>
  getPageLimit(): number
  fillAmount(amount): void
  detectVisualCaptcha(): "none" | "image" | "interactive"
  captureVisualCaptcha(): { element, src } | null
  refreshVisualCaptcha(): boolean
  fillVisualCaptcha(code): boolean
  isVisualCaptchaReady(): boolean
  isSmsCodeReady(): boolean
  requestSmsOnce(guard): boolean
  fillConsent(): boolean
  submitOnce(guard): boolean
```

选择 Element UI 选项时以可见文本规范化匹配，排除 `.is-disabled` 和额度为 0 的项；点击后等待下一级输入框值变化。解析 `额度为N`，数量输入使用 placeholder“请输入预约数量”，页面上限从“预约数量上限为N枚”读取。不得读取或依赖混淆后的接口字段名。

在测试文件中定义 `installIcbcFixture({ preferred, branches })`：创建四个带对应 placeholder 的 `.el-input__inner`；每次点击输入框时渲染 `.el-select-dropdown__item`。省、市、区县选择分别更新下一级选项；网点项文本为 `额度为${quota} ${name}`，额度为 0 时附加 `.is-disabled`。选中网点后记录 `data-selected-branch`，以便断言适配器触发了真实点击。

- [ ] **步骤 4：更新工行测试页并运行全部验证**

PC 与移动端场景都提供相同语义、不同容器结构。运行浏览器测试、Node 测试和语法检查。

预期：工行预设区县、跨区县回退、全市零额度场景全部通过；建行测试保持通过。

- [ ] **步骤 5：提交工行适配器**

```bash
git add script.user.js tests/reservation-browser.test.js docs/test-pages/工商银行PC端.html docs/test-pages/工商银行移动端.html
git commit -m "Feat: automate ICBC branch selection"
```

### 任务 6：编排验证码、自动短信、协议与单次提交

**文件：**
- 修改：`script.user.js:513-616, 1287-1375`
- 修改：`tests/reservation-browser.test.js`

- [ ] **步骤 1：添加验证码暂停、短信一次及提交一次失败测试**

测试建行 fixture 含 `#VERYCODE`、`#fujiama`、`#to_code`、`#MOBILE_CODE`、`#NOTICECHECK` 和 `#submitButton`，为点击计数：

```js
await browserTest('图形验证码就绪后只发一次短信并只提交一次', async () => {
    const counters = installVerificationFixture();
    const coordinator = createTestCoordinator('ccb');
    const run = coordinator.start(validEntry);
    await tick();
    if (counters.sms !== 0) throw new Error('验证码前发送了短信');
    setNativeValue(document.querySelector('#VERYCODE'), 'A1B2C');
    await tick();
    if (counters.sms !== 1) throw new Error(`短信发送次数 ${counters.sms}`);
    setNativeValue(document.querySelector('#MOBILE_CODE'), '123456');
    await run;
    await coordinator.start(validEntry);
    if (counters.submit !== 1) throw new Error(`提交次数 ${counters.submit}`);
});
```

再添加工行点选/滑块容器出现时状态停在 `visual-verification`、挑战消失后继续，以及全市零库存时短信和提交计数均为 0 的测试。

- [ ] **步骤 2：运行测试并确认协调器不存在**

运行浏览器场景测试。

预期：验证流程场景失败，错误说明 `VerificationCoordinator` 或 `ReservationCoordinator` 不存在。

- [ ] **步骤 3：实现验证接口和一次性外部动作**

接口保持稳定：

```js
class ManualCaptchaProvider {
    constructor(adapter) { this.adapter = adapter; }
    detect() { return this.adapter.detectVisualCaptcha(); }
    capture() { return this.adapter.captureVisualCaptcha(); }
    refresh() { return this.adapter.refreshVisualCaptcha(); }
    fill(code) { return this.adapter.fillVisualCaptcha(code); }
    isReady() { return this.adapter.isVisualCaptchaReady(); }
}

class SmsProvider {
    constructor(adapter, guard) { this.adapter = adapter; this.guard = guard; }
    requestOnce() {
        return this.adapter.requestSmsOnce(this.guard);
    }
    isCodeReady() { return this.adapter.isSmsCodeReady(); }
}
```

建行图片验证码映射 `#VERYCODE`/`#fujiama`，短信映射 `#to_code`/`#MOBILE_CODE`；工行无验证码时立即 ready，出现 `#icbc-captcha-close` 或点选/滑块容器时等待容器关闭。短信按钮只有可见、未禁用、手机号有效且前置验证码 ready 时点击一次。`requestSmsOnce(guard)` 内先调用 `guard.claim('sms')`，`submitOnce(guard)` 内先调用 `guard.claim('submit')`；门闩失败时不得点击。

在测试文件中定义 `installVerificationFixture()`：创建验证码、短信、协议和提交控件，为 `#to_code` 与 `#submitButton` 的 click 事件分别递增 `counters.sms` 和 `counters.submit`，并返回该 counters。`createTestCoordinator(bank)` 使用测试页中的 adapter 和 `ReservationCoordinator`；建行 adapter 指向 fixture，工行 adapter 指向对应 Element UI fixture。

- [ ] **步骤 4：将姓名按钮接入完整预约状态机**

`fillForm(entry)` 改为返回 Promise，由 `ReservationCoordinator.start(entry)` 依次执行：个人信息 → 地区 → 候选网点 → 数量 → 图形验证 → 短信请求 → 短信输入 → 协议 → 最终提交。开始新运行前使旧 guard 失效；所有 catch 分支调用 `machine.fail(error.message)` 并通过 `Message.error` 显示原因。

敏感日志改为只输出字段名和状态，不输出姓名、身份证号、手机号、图形验证码或短信验证码。

- [ ] **步骤 5：运行全部验证并提交编排逻辑**

运行 Node、浏览器和语法验证；确认短信和提交计数在每个运行中最多为 1。

```bash
git add script.user.js tests/reservation-browser.test.js
git commit -m "Feat: automate verified reservation submission"
```

### 任务 7：完成发布资料与最终回归

**文件：**
- 修改：`script.user.js:1-27`
- 修改：`README.md`
- 修改：`release.md`

- [ ] **步骤 1：更新版本与用户文档**

将 `@version` 从 `2.2.11` 更新为 `2.3.0`。README 说明：

- 支持建行和工行 PC/移动端。
- 搜索范围为预设区县优先、同城回退、不跨市。
- 数量取 20、实时库存和页面上限的最小值。
- 图形/点选/滑块验证码当前需人工完成；自动识别接口已预留。
- 短信自动获取一次，填写验证码后自动同意并单次提交。

`release.md` 使用相同事实，明确“不会绕过验证码，不会重复发送短信或重复提交”。

- [ ] **步骤 2：运行完整回归**

运行：

```bash
node --test tests/reservation-core.test.cjs
node --check script.user.js
python3 -m json.tool test_data.json >/dev/null
python3 -m json.tool test_data_full.json >/dev/null
git diff --check
```

随后运行浏览器场景测试。预期所有命令退出码为 0，浏览器结果 `failed: 0`。

- [ ] **步骤 3：在真实页面进行非提交式结构检查**

使用 Patchright 打开建行与工行当前公开预约页，只验证银行识别、地区控件、库存文本、数量字段、验证码类型、短信按钮和协议/提交按钮定位。使用空白或合成数据，不触发短信，不勾选协议，不点击最终提交。

- [ ] **步骤 4：检查提交范围和敏感信息**

运行：

```bash
git diff --name-only 82e3c71..HEAD
git diff --check
rg -n "console\.(log|info).*?(entry|name|idCard|mobile|VERYCODE|MOBILE_CODE|验证码|身份证|手机号)" script.user.js
```

预期：变更文件均属于计划范围，生产脚本中不存在输出预约人对象、身份字段或验证码值的日志。

- [ ] **步骤 5：提交发布资料**

```bash
git add script.user.js README.md release.md
git commit -m "Docs: release automatic branch reservation"
```

- [ ] **步骤 6：最终审查**

逐项对照设计规格：两个银行、PC/移动端、同城回退、最高额度、数量上限、验证码接口、自动短信一次、协议、提交一次、错误停止、旧数据兼容均有通过证据。保留测试输出摘要供审查，不推送远端。
