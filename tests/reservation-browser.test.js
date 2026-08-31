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

browserTest('失败终态不能转换回 idle', async () => {
    const { ReservationStateMachine } = window.__JINIANBI_TEST__;
    const machine = new ReservationStateMachine();
    machine.fail('地区未找到');
    let error;
    try {
        machine.transition('idle');
    } catch (caught) {
        error = caught;
    }
    if (!error || !error.message.includes('预约流程已结束')) {
        throw new Error('失败状态允许继续转换');
    }
});

browserTest('完成终态拒绝转换和失败', async () => {
    const { ReservationStateMachine } = window.__JINIANBI_TEST__;
    const machine = new ReservationStateMachine();
    for (const state of [
        'filling-profile', 'selecting-region', 'searching-branch',
        'filling-amount', 'visual-verification', 'requesting-sms',
        'waiting-sms', 'consenting', 'submitting', 'completed'
    ]) {
        machine.transition(state);
    }
    for (const action of [
        () => machine.transition('idle'),
        () => machine.fail('重复失败')
    ]) {
        let error;
        try {
            action();
        } catch (caught) {
            error = caught;
        }
        if (!error || !error.message.includes('预约流程已结束')) {
            throw new Error('完成状态允许继续转换');
        }
    }
});

browserTest('非法状态跳转会明确报错', async () => {
    const { ReservationStateMachine } = window.__JINIANBI_TEST__;
    const machine = new ReservationStateMachine();
    let error;
    try {
        machine.transition('selecting-region');
    } catch (caught) {
        error = caught;
    }
    if (!error || !error.message.includes('非法状态跳转')) {
        throw new Error('非法状态跳转未明确报错');
    }
});

browserTest('失败状态不能再次转入失败', async () => {
    const { ReservationStateMachine } = window.__JINIANBI_TEST__;
    const machine = new ReservationStateMachine();
    machine.fail('地区未找到');
    let error;
    try {
        machine.fail('重复失败');
    } catch (caught) {
        error = caught;
    }
    if (!error || !error.message.includes('预约流程已结束')) {
        throw new Error('终止后的状态变更未明确报错');
    }
});

browserTest('waitForMutation 在页面联动完成后结束等待', async () => {
    const { waitForMutation } = window.__JINIANBI_TEST__;
    const root = document.createElement('div');
    document.querySelector('#fixture').appendChild(root);
    const wait = waitForMutation(root, () => root.dataset.ready === 'true', 100);
    root.dataset.ready = 'true';
    await wait;
});

browserTest('waitForMutation 超时后断开 observer', async () => {
    const { waitForMutation } = window.__JINIANBI_TEST__;
    const root = document.createElement('div');
    document.querySelector('#fixture').appendChild(root);
    let predicateCalls = 0;
    let error;
    try {
        await waitForMutation(root, () => {
            predicateCalls += 1;
            return false;
        }, 10);
    } catch (caught) {
        error = caught;
    }
    if (!error || error.message !== '页面联动超时') {
        throw new Error('超时未返回预期错误');
    }
    root.dataset.changedAfterTimeout = 'true';
    await tick();
    if (predicateCalls !== 1) {
        throw new Error('超时后 observer 仍在监听变化');
    }
});

browserTest('测试结果在完成前保持 running 并暴露完成 Promise', async () => {
    if (window.__reservationTestResults?.status !== 'running') {
        throw new Error('测试开始前未标记为 running');
    }
    if (!window.__reservationTestsDone ||
        typeof window.__reservationTestsDone.then !== 'function') {
        throw new Error('未暴露测试完成 Promise');
    }
});

window.__reservationTestResults = { status: 'running' };
window.__reservationTestsDone = new Promise(resolve => queueMicrotask(async () => {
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
        status: 'completed',
        passed: results.filter(result => result.passed).length,
        failed: results.filter(result => !result.passed).length,
        results
    };
    resolve(window.__reservationTestResults);
}));
