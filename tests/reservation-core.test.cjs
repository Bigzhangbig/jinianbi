const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeRegionName,
    chooseBestBranch,
    computeReservationAmount,
    createRunGuard,
    normalizeReservationEntry,
    requiresRegionForHost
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

test('页面明确给出零上限时预约数量为零', () => {
    assert.equal(computeReservationAmount(30, 0), 0);
});

test('短信与提交动作每次运行只能领取一次', () => {
    const guard = createRunGuard('run-1');
    assert.equal(guard.claim('sms'), true);
    assert.equal(guard.claim('sms'), false);
    assert.equal(guard.claim('submit'), true);
    guard.invalidate();
    assert.equal(guard.claim('consent'), false);
});

test('预约记录字段可去除首尾空白并保留标准字段', () => {
    assert.deepEqual(normalizeReservationEntry({
        name: ' 张三 ', idCard: ' 123 ', mobile: ' 138 ', branch: ' 网点 ', amount: '12'
    }), {
        name: '张三', idCard: '123', mobile: '138', province: '', city: '', district: '', branch: '网点', amount: '12'
    });
});

test('旧预约人数据补齐空地区且保留原字段', () => {
    const entry = normalizeReservationEntry({
        name: '测试用户',
        idCard: '110101199001011234',
        mobile: '13800138000',
        customField: '保留未知字段'
    });
    assert.deepEqual(
        { province: entry.province, city: entry.city, district: entry.district },
        { province: '', city: '', district: '' }
    );
    assert.equal(entry.name, '测试用户');
    assert.equal(entry.customField, '保留未知字段');
});

test('仅建行和工行主机要求地区信息', () => {
    assert.equal(requiresRegionForHost('m2.ccb.com'), true);
    assert.equal(requiresRegionForHost('static.jnb.icbc.com.cn'), true);
    assert.equal(requiresRegionForHost('wap.psbc.com'), false);
    assert.equal(requiresRegionForHost('www.boc.cn'), false);
});

assert.equal(normalizeRegionName(' 福州市 '), '福州');
