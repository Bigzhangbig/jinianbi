const testCases = [];
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function waitForBrowserCondition(predicate, timeoutMs = 1000) {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
        if (Date.now() >= deadline) throw new Error('测试等待超时');
        await new Promise(resolve => setTimeout(resolve, 10));
    }
}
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

function installVerificationFixture({ bank = 'ccb', branches = [{ name: '鼓楼甲', district: '鼓楼区', quota: 12 }], challenge = false } = {}) {
    if (bank === 'ccb') {
        installCcbFixture({ preferred: '鼓楼区', branches });
    } else {
        installIcbcFixture({ preferred: '鼓楼区', branches });
    }
    const fixture = document.querySelector('#fixture');
    if (bank === 'ccb') {
        const image = document.createElement('img');
        image.id = 'fujiama';
        image.src = 'data:image/png;base64,iVBORw0KGgo=';
        fixture.appendChild(image);
        const visualCode = document.createElement('input');
        visualCode.id = 'VERYCODE';
        fixture.appendChild(visualCode);
    }
    const smsButton = document.createElement('button');
    smsButton.id = bank === 'ccb' ? 'to_code' : 'sendSmsCode';
    const smsInput = document.createElement('input');
    smsInput.id = bank === 'ccb' ? 'MOBILE_CODE' : 'smsCode';
    const consent = document.createElement('input');
    consent.id = 'NOTICECHECK';
    consent.type = 'checkbox';
    const submit = document.createElement('button');
    submit.id = 'submitButton';
    const pageMobile = document.createElement('input');
    pageMobile.id = 'reservationMobile';
    fixture.appendChild(pageMobile);
    const counters = { sms: 0, submit: 0 };
    smsButton.addEventListener('click', () => { counters.sms += 1; });
    submit.addEventListener('click', () => { counters.submit += 1; });
    fixture.append(smsButton, smsInput, consent, submit);
    if (challenge) {
        const challengeElement = document.createElement('div');
        challengeElement.id = 'icbc-captcha-close';
        fixture.appendChild(challengeElement);
    }
    return { counters, challenge: fixture.querySelector('#icbc-captcha-close') };
}

function createTestCoordinator(bank, options = {}) {
    const { CcbReservationAdapter, IcbcReservationAdapter, ReservationCoordinator } = window.__JINIANBI_TEST__;
    const adapter = bank === 'ccb'
        ? new CcbReservationAdapter(document)
        : new IcbcReservationAdapter(document);
    return new ReservationCoordinator(adapter, {
        ...options,
        fillProfile: options.fillProfile || (async entry => {
            const input = document.querySelector('#reservationMobile');
            if (input) setNativeValue(input, entry.mobile);
        })
    });
}

function browserTest(name, run) {
    testCases.push({ name, run });
}

function installCcbFixture({ preferred, branches }) {
    const fixture = document.querySelector('#fixture');
    fixture.replaceChildren();
    fixture.dataset.preferred = preferred;

    const createSelect = id => {
        const select = document.createElement('select');
        select.id = id;
        select.appendChild(new Option('请选择', ''));
        fixture.appendChild(select);
        return select;
    };
    const province = createSelect('Prov_Cd');
    const city = createSelect('City_Cd');
    const district = createSelect('CntyAndDstc_Cd');
    const branchList = document.createElement('div');
    branchList.id = 'ccb-branch-list';
    fixture.appendChild(branchList);

    for (const id of ['ORG_CODE', 'xzwd']) {
        const input = document.createElement('input');
        input.id = id;
        fixture.appendChild(input);
    }
    const pageLimit = document.createElement('span');
    pageLimit.id = 'KYYSPAN';
    pageLimit.textContent = '20';
    fixture.appendChild(pageLimit);
    const amount = document.createElement('input');
    amount.id = 'BOOKING_NUM';
    fixture.appendChild(amount);

    const configureBranchTarget = (target, branch) => {
        target.dataset.quota = String(branch.quota);
        target.dataset.branchName = branch.name;
        if (branch.cityCode !== null) {
            target.dataset.cityCode = branch.cityCode || '3501';
        } else {
            delete target.dataset.cityCode;
        }
        target.textContent = `${branch.name} 可预约数量:${branch.quota}`;
    };
    const createBranchTarget = (branch, index, dormant = false) => {
        const target = document.createElement('a');
        target.href = '#ccb-branch-list';
        if (branch.preserveAcrossLoads) {
            target.dataset.preserveAcrossLoads = 'true';
            target.dataset.fixtureBranchIndex = String(index);
        }
        if (!dormant) configureBranchTarget(target, branch);
        else target.textContent = '陈旧网点占位';
        target.addEventListener('click', event => {
            event.preventDefault();
            setNativeValue(document.querySelector('#ORG_CODE'), `ORG-${index + 1}`);
            setNativeValue(
                document.querySelector('#xzwd'),
                target.dataset.branchName || branch.name
            );
            pageLimit.textContent = '20';
        });
        return target;
    };
    branches.forEach((branch, index) => {
        if (branch.preserveAcrossLoads && branch.preexistingDormant) {
            branchList.appendChild(createBranchTarget(branch, index, true));
        }
    });

    province.appendChild(new Option('福建省', '35'));
    province.addEventListener('change', () => setTimeout(() => {
        const cityOption = new Option('福州市', '3501');
        cityOption.dataset.cityCode = '3501';
        city.replaceChildren(new Option('请选择', ''), cityOption);
    }, 0));
    city.addEventListener('change', () => setTimeout(() => {
        const districts = [...new Set([
            preferred,
            ...branches.flatMap(branch => [branch.district, branch.reuseInDistrict?.district])
        ].filter(Boolean))];
        const districtOptions = districts.map((name, index) => {
            const branch = branches.find(candidate => candidate.district === name);
            const option = new Option(name, `35010${index + 1}`);
            option.dataset.cityCode = branch?.cityCode || '3501';
            return option;
        });
        district.replaceChildren(
            new Option('请选择', ''),
            ...districtOptions
        );
    }, 0));
    district.addEventListener('change', () => setTimeout(() => {
        const persistentTargets = [...branchList.querySelectorAll(
            '[data-preserve-across-loads="true"]'
        )];
        branchList.replaceChildren(...persistentTargets);
        persistentTargets.forEach(target => {
            const branch = branches[Number(target.dataset.fixtureBranchIndex)];
            const selectedDistrict = district.selectedOptions[0]?.textContent;
            if (branch?.reuseInDistrict?.district === selectedDistrict) {
                configureBranchTarget(target, branch.reuseInDistrict);
            } else if (branch?.district === selectedDistrict) {
                configureBranchTarget(target, branch);
            } else {
                delete target.dataset.quota;
                delete target.dataset.branchName;
                delete target.dataset.cityCode;
                target.textContent = '陈旧网点占位';
            }
        });
        branches.forEach((branch, index) => {
            const alreadyPresent = persistentTargets.some(target =>
                target.dataset.fixtureBranchIndex === String(index)
            );
            if (branch.preserveAcrossLoads && !alreadyPresent &&
                branch.district === district.selectedOptions[0]?.textContent) {
                branchList.appendChild(createBranchTarget(branch, index));
            }
        });
        branches
            .filter(branch => !branch.preserveAcrossLoads &&
                branch.district === district.selectedOptions[0]?.textContent)
            .forEach((branch, index) => {
                branchList.appendChild(createBranchTarget(branch, index));
            });
        branchList.dataset.loadedDistrict = district.selectedOptions[0]?.textContent || '';
    }, 0));
}

function installCcbMobileFixture({ branches }) {
    const fixture = document.querySelector('#fixture');
    fixture.replaceChildren();
    const contact = document.createElement('span');
    contact.id = 'show_contact';
    contact.textContent = '请选择';
    fixture.appendChild(contact);
    const branchDisplay = document.createElement('span');
    branchDisplay.id = 'show_changeNet';
    branchDisplay.textContent = '请选择网点';
    fixture.appendChild(branchDisplay);
    const regionOptions = document.createElement('div');
    regionOptions.id = 'ccb-mobile-region-options';
    fixture.appendChild(regionOptions);
    const branchList = document.createElement('div');
    branchList.id = 'ccb-mobile-branch-options';
    fixture.appendChild(branchList);
    const pageLimit = document.createElement('span');
    pageLimit.id = 'KYY_DIV';
    pageLimit.textContent = '20';
    fixture.appendChild(pageLimit);
    const amount = document.createElement('input');
    amount.id = 'BOOKING_NUM';
    fixture.appendChild(amount);
    let pendingDistrict = '';

    const renderBranches = district => setTimeout(() => {
        branchList.replaceChildren();
        branches.filter(branch => branch.district === district).forEach(branch => {
            const target = document.createElement('button');
            target.type = 'button';
            target.dataset.quota = String(branch.quota);
            target.dataset.branchName = branch.name;
            target.textContent = `${branch.name} 可预约数量:${branch.quota}`;
            target.addEventListener('click', () => {
                branchDisplay.textContent = branch.name;
            });
            branchList.appendChild(target);
        });
        branchList.dataset.loadedDistrict = district;
    }, 0);
    const appendDistrict = (name, cityCode) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.dataset.district = name;
        option.dataset.cityCode = cityCode;
        option.dataset.code = name;
        option.textContent = name;
        option.addEventListener('click', () => {
            contact.dataset.districtCode = name;
            contact.textContent = name;
            pendingDistrict = name;
        });
        regionOptions.appendChild(option);
    };
    const province = document.createElement('button');
    province.type = 'button';
    province.dataset.province = '福建省';
    province.dataset.code = '350000';
    province.textContent = '福建省';
    province.addEventListener('click', () => {
        contact.dataset.provinceCode = '350000';
        setTimeout(() => {
            const city = document.createElement('button');
            city.type = 'button';
            city.dataset.city = '福州市';
            city.dataset.code = '350100';
            city.textContent = '福州市';
            city.addEventListener('click', () => {
                contact.dataset.cityCode = '350100';
                setTimeout(() => {
                    appendDistrict('鼓楼区', '350100');
                    appendDistrict('仓山区', '350100');
                    appendDistrict('朝阳区', '110100');
                }, 0);
            });
            regionOptions.appendChild(city);
        }, 0);
    });
    regionOptions.appendChild(province);
    branchDisplay.addEventListener('click', () => renderBranches(pendingDistrict));
}

function installIcbcFixture({
    preferred,
    branches,
    pageLimit = 20,
    staleBranches = [],
    cascadeDelayMs = 0,
    withoutAria = false
}) {
    const fixture = document.querySelector('#fixture');
    fixture.replaceChildren();
    fixture.dataset.preferred = preferred;

    const form = document.createElement('section');
    form.className = 'icbc-reservation-form';
    fixture.appendChild(form);
    const placeholders = ['请选择省份', '请选择城市', '请选择区县', '请选择网点'];
    const inputs = new Map();
    const dropdowns = new Map();

    placeholders.forEach((placeholder, index) => {
        const field = document.createElement('div');
        field.className = `icbc-field icbc-field-${index + 1}`;
        const input = document.createElement('input');
        input.className = 'el-input__inner';
        input.placeholder = placeholder;
        const dropdown = document.createElement('div');
        dropdown.id = `icbc-dropdown-${index + 1}`;
        dropdown.className = 'el-select-dropdown';
        dropdown.hidden = true;
        if (!withoutAria) input.setAttribute('aria-controls', dropdown.id);
        field.appendChild(input);
        form.appendChild(field);
        fixture.appendChild(dropdown);
        inputs.set(placeholder, input);
        dropdowns.set(placeholder, dropdown);
    });

    const amount = document.createElement('input');
    amount.placeholder = '请输入预约数量';
    amount.className = 'el-input__inner';
    form.appendChild(amount);
    const limit = document.createElement('p');
    limit.textContent = `预约数量上限为${pageLimit}枚`;
    form.appendChild(limit);

    const defaultCity = '福州市';
    const branchCity = branch => branch.city === undefined ? defaultCity : branch.city;
    let selectedCity = '';
    let selectedDistrict = '';

    const setInputValue = (input, value) => {
        setNativeValue(input, value);
        input.setAttribute('value', value);
    };
    const hideDropdowns = () => {
        dropdowns.forEach(dropdown => { dropdown.hidden = true; });
    };
    const createOption = ({ text, disabled = false, city, onClick = () => {} }) => {
        const option = document.createElement('div');
        option.className = 'el-select-dropdown__item';
        if (disabled) option.classList.add('is-disabled');
        if (city) option.dataset.cityName = city;
        option.textContent = text;
        option.addEventListener('click', () => {
            if (disabled || !option.isConnected) return;
            onClick(option);
            hideDropdowns();
        });
        return option;
    };
    const staleBranchOptions = staleBranches.map(branch => createOption({
        text: `额度为${branch.quota} ${branch.name}`,
        disabled: branch.quota === 0,
        city: branchCity(branch)
    }));
    dropdowns.get('请选择网点').replaceChildren(...staleBranchOptions);
    const showOptions = (placeholder, options, delay = cascadeDelayMs) => {
        const dropdown = dropdowns.get(placeholder);
        hideDropdowns();
        const render = () => {
            const visibleOptions = placeholder === '请选择网点'
                ? [...staleBranchOptions, ...options]
                : options;
            dropdown.replaceChildren(...visibleOptions);
            dropdown.hidden = false;
        };
        if (delay > 0) setTimeout(render, delay);
        else render();
    };
    const scheduleOptions = (placeholder, options) => {
        if (cascadeDelayMs > 0) {
            setTimeout(() => showOptions(placeholder, options, 0), cascadeDelayMs);
        }
        else showOptions(placeholder, options);
    };
    const cityOptions = () => [
        createOption({
            text: '福州市',
            city: '福州市',
            onClick: () => {
                selectedCity = '福州市';
                setInputValue(inputs.get('请选择城市'), selectedCity);
                setInputValue(inputs.get('请选择区县'), '');
                setInputValue(inputs.get('请选择网点'), '');
                scheduleOptions('请选择区县', districtOptions());
            }
        }),
        createOption({
            text: '北京市',
            city: '北京市',
            onClick: () => {
                selectedCity = '北京市';
                setInputValue(inputs.get('请选择城市'), selectedCity);
                setInputValue(inputs.get('请选择区县'), '');
                setInputValue(inputs.get('请选择网点'), '');
                scheduleOptions('请选择区县', districtOptions());
            }
        })
    ];
    const allBranches = [...branches, ...staleBranches];
    const districtOptions = () => {
        const districts = [...new Set(allBranches.map(branch => branch.district))];
        return districts.map(district => {
            const city = branchCity(allBranches.find(branch => branch.district === district));
            return createOption({
                text: district,
                city,
                onClick: () => {
                    selectedDistrict = district;
                    setInputValue(inputs.get('请选择区县'), district);
                    setInputValue(inputs.get('请选择网点'), '');
                    scheduleOptions('请选择网点', branchOptions());
                }
            });
        });
    };
    const branchOptions = () => branches
        .filter(branch => branch.district === selectedDistrict)
        .map(branch => createOption({
            text: `额度为${branch.quota} ${branch.name}`,
            disabled: branch.quota === 0,
            city: branchCity(branch),
            onClick: () => {
                setInputValue(inputs.get('请选择网点'), branch.name);
                fixture.dataset.selectedBranch = branch.name;
                fixture.dataset.selectedCity = selectedCity;
            }
        }));

    inputs.get('请选择省份').addEventListener('click', () => {
        showOptions('请选择省份', [createOption({
            text: '福建省',
            onClick: () => {
                setInputValue(inputs.get('请选择省份'), '福建省');
                setInputValue(inputs.get('请选择城市'), '');
                setInputValue(inputs.get('请选择区县'), '');
                setInputValue(inputs.get('请选择网点'), '');
                scheduleOptions('请选择城市', cityOptions());
            }
        })]);
    });
    inputs.get('请选择城市').addEventListener('click', () => showOptions('请选择城市', cityOptions()));
    inputs.get('请选择区县').addEventListener('click', () => {
        showOptions('请选择区县', districtOptions());
    });
    inputs.get('请选择网点').addEventListener('click', () => showOptions('请选择网点', branchOptions()));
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

browserTest('建行优先预设区县并填写最高可用额度', async () => {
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
    if (document.querySelector('#BOOKING_NUM').value !== '16') {
        throw new Error('数量未填16');
    }
});

browserTest('建行预设区县零库存时回退同城最高额度', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼甲', district: '鼓楼区', quota: 0 },
            { name: '仓山甲', district: '仓山区', quota: 9 },
            { name: '晋安甲', district: '晋安区', quota: 18 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '晋安甲') throw new Error(`误选 ${selected.name}`);
    if (document.querySelector('#BOOKING_NUM').value !== '18') {
        throw new Error('数量未填18');
    }
});

browserTest('建行全市零库存时明确报错', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼甲', district: '鼓楼区', quota: 0 },
            { name: '仓山甲', district: '仓山区', quota: 0 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    let error;
    try {
        await adapter.findAndSelectBestBranch({
            province: '福建省', city: '福州市', district: '鼓楼区'
        });
    } catch (caught) {
        error = caught;
    }
    if (!error || error.message !== '全市暂无可预约网点') {
        throw new Error(`未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('建行预设区县无候选时仍回退同城可用网点', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [{ name: '仓山甲', district: '仓山区', quota: 9 }]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山甲') throw new Error(`误选 ${selected.name}`);
});

browserTest('建行PC回退排除前一城市陈旧高库存网点', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼甲', district: '鼓楼区', quota: 0, cityCode: '3501' },
            { name: '仓山甲', district: '仓山区', quota: 9, cityCode: '3501' },
            { name: '北京陈旧网点', district: '仓山区', quota: 20, cityCode: '1101' },
            { name: '北京朝阳甲', district: '朝阳区', quota: 30, cityCode: '1101' }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山甲') throw new Error(`跨市误选 ${selected.name}`);
    if (document.querySelector('#BOOKING_NUM').value !== '9') {
        throw new Error('数量未按同城网点库存填写');
    }
});

browserTest('建行PC回退排除无法确认归属的复用陈旧网点', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼甲', district: '鼓楼区', quota: 0 },
            { name: '仓山甲', district: '仓山区', quota: 9 },
            {
                name: '归属不明陈旧网点',
                district: '仓山区',
                quota: 20,
                cityCode: null,
                preserveAcrossLoads: true,
                preexistingDormant: true
            }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山甲') {
        throw new Error(`误选归属不明网点 ${selected.name}`);
    }
});

browserTest('建行PC切换区县后失效前一渲染代次的复用网点', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [
            {
                name: '鼓楼复用源网点',
                district: '鼓楼区',
                quota: 0,
                cityCode: null,
                preserveAcrossLoads: true,
                reuseInDistrict: {
                    name: '归属不明跨代次网点',
                    district: '仓山区',
                    quota: 20,
                    cityCode: null
                }
            },
            { name: '仓山甲', district: '仓山区', quota: 9 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山甲') {
        throw new Error(`误复用前一代次网点 ${selected.name}`);
    }
});

browserTest('建行地区入口拒绝 null 配置并返回中文 Error', async () => {
    installCcbFixture({ preferred: '鼓楼区', branches: [] });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    let error;
    try {
        await adapter.selectRegion(null);
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '地区配置不完整') {
        throw new Error(`null 地区未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('建行网点入口拒绝缺少城市的配置', async () => {
    installCcbFixture({
        preferred: '鼓楼区',
        branches: [{ name: '鼓楼甲', district: '鼓楼区', quota: 8 }]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    let error;
    try {
        await adapter.findAndSelectBestBranch({
            province: '福建省', city: '', district: '鼓楼区'
        });
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '地区配置不完整') {
        throw new Error(`缺少城市未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('建行网点列表入口拒绝无效 document 并返回中文 Error', async () => {
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(null);
    let error;
    try {
        await adapter.listBranchesForDistrict('鼓楼区');
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '建行页面结构不受支持') {
        throw new Error(`无效 document 未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('建行移动端等待逐级地区并只回退当前城市', async () => {
    installCcbMobileFixture({
        branches: [
            { name: '鼓楼甲', district: '鼓楼区', quota: 0 },
            { name: '仓山甲', district: '仓山区', quota: 18 },
            { name: '北京朝阳甲', district: '朝阳区', quota: 20 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山甲') throw new Error(`误选 ${selected.name}`);
    if (document.querySelector('#BOOKING_NUM').value !== '18') {
        throw new Error('移动端数量未填18');
    }
});

browserTest('建行识别并填写真实图片验证码控件', async () => {
    const fixture = document.querySelector('#fixture');
    fixture.replaceChildren();
    const image = document.createElement('img');
    image.id = 'fujiama';
    image.src = 'data:image/png;base64,iVBORw0KGgo=';
    fixture.appendChild(image);
    const input = document.createElement('input');
    input.id = 'VERYCODE';
    fixture.appendChild(input);
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    if (adapter.detectVisualCaptcha() !== 'image') throw new Error('未识别图片验证码');
    if (!adapter.fillVisualCaptcha('A1B2C')) throw new Error('未填写图片验证码');
    if (input.value !== 'A1B2C' || !adapter.isVisualCaptchaReady()) {
        throw new Error('图片验证码未进入就绪状态');
    }
});

browserTest('建行禁用提交不消费单次运行门闩', async () => {
    const fixture = document.querySelector('#fixture');
    fixture.replaceChildren();
    const button = document.createElement('button');
    button.id = 'submitButton';
    button.className = 'unable';
    fixture.appendChild(button);
    let clicks = 0;
    button.addEventListener('click', () => { clicks += 1; });
    const { CcbReservationAdapter, ReservationCore } = window.__JINIANBI_TEST__;
    const adapter = new CcbReservationAdapter(document);
    const guard = ReservationCore.createRunGuard('disabled-submit');
    if (adapter.submitOnce(guard)) throw new Error('禁用提交被错误触发');
    button.classList.remove('unable');
    if (!adapter.submitOnce(guard) || clicks !== 1) {
        throw new Error('禁用提交消费了单次运行门闩');
    }
});

browserTest('工行优先预设区县并按页面上限填写数量', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        pageLimit: 12,
        branches: [
            { name: '鼓楼甲支行', district: '鼓楼区', quota: 8 },
            { name: '鼓楼乙支行', district: '鼓楼区', quota: 18 },
            { name: '仓山高额支行', district: '仓山区', quota: 20 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '鼓楼乙支行') throw new Error(`误选 ${selected.name}`);
    if (document.querySelector('#fixture').dataset.selectedBranch !== '鼓楼乙支行') {
        throw new Error('未通过真实网点点击完成选择');
    }
    if (document.querySelector('[placeholder="请输入预约数量"]').value !== '12') {
        throw new Error('数量未按页面上限填写');
    }
});

browserTest('工行跳过零额度并选择同城最高额度网点', async () => {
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
    if (document.querySelector('#fixture').dataset.selectedBranch !== '晋安支行') {
        throw new Error('未触发晋安支行真实点击');
    }
});

browserTest('工行回退严格排除跨市和归属不明网点', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        staleBranches: [
            { name: '归属不明支行', district: '仓山区', quota: 40, city: null }
        ],
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '仓山同城支行', district: '仓山区', quota: 9 },
            { name: '北京陈旧支行', district: '仓山区', quota: 30, city: '北京市' }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山同城支行') throw new Error(`跨市或未知误选 ${selected.name}`);
});

browserTest('工行同额网点按页面顺序选择', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '仓山先出现支行', district: '仓山区', quota: 18 },
            { name: '晋安后出现支行', district: '晋安区', quota: 18 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山先出现支行') throw new Error(`同额误选 ${selected.name}`);
});

browserTest('工行回退必须点击当前渲染的网点节点', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '仓山回退支行', district: '仓山区', quota: 16 },
            { name: '晋安较低支行', district: '晋安区', quota: 8 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '仓山回退支行') throw new Error(`误选 ${selected.name}`);
    if (document.querySelector('#fixture').dataset.selectedBranch !== '仓山回退支行') {
        throw new Error('未点击当前渲染的回退网点');
    }
});

browserTest('工行全部 unknown 时只接受当前联动新渲染的网点', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        staleBranches: [
            { name: '陈旧未知高额支行', district: '仓山区', quota: 40, city: null }
        ],
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '同城未知低额支行', district: '仓山区', quota: 9, city: null }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '同城未知低额支行') throw new Error(`误放行陈旧 unknown：${selected.name}`);
});

browserTest('工行仅有陈旧 unknown 网点时报告全市无额度', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        staleBranches: [
            { name: '陈旧未知高额支行', district: '仓山区', quota: 40, city: null }
        ],
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    let error;
    try {
        await adapter.findAndSelectBestBranch({
            province: '福建省', city: '福州市', district: '鼓楼区'
        });
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '全市暂无可预约网点') {
        throw new Error(`陈旧 unknown 未被排除：${error?.message || '未报错'}`);
    }
});

browserTest('工行无 ARIA 且可见下拉含陈旧与新渲染 unknown 时只选新节点', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        withoutAria: true,
        staleBranches: [
            { name: '无 ARIA 陈旧高额支行', district: '仓山区', quota: 40, city: null }
        ],
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '无 ARIA 新渲染低额支行', district: '仓山区', quota: 9, city: null }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const selected = await adapter.findAndSelectBestBranch({
        province: '福建省', city: '福州市', district: '鼓楼区'
    });
    if (selected.name !== '无 ARIA 新渲染低额支行') {
        throw new Error(`无 ARIA 误放行陈旧 unknown：${selected.name}`);
    }
});

browserTest('工行无 ARIA 且只有陈旧 unknown 时报告全市无额度', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        withoutAria: true,
        staleBranches: [
            { name: '无 ARIA 陈旧高额支行', district: '仓山区', quota: 40, city: null }
        ],
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    let error;
    try {
        await adapter.findAndSelectBestBranch({
            province: '福建省', city: '福州市', district: '鼓楼区'
        });
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '全市暂无可预约网点') {
        throw new Error(`无 ARIA 陈旧 unknown 未被排除：${error?.message || '未报错'}`);
    }
});

browserTest('工行选择地区后等待延迟渲染的下一级选项', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        cascadeDelayMs: 25,
        branches: [
            { name: '鼓楼支行', district: '鼓楼区', quota: 8 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    const startedAt = performance.now();
    await adapter.selectElementOption('请选择省份', '福建省');
    await adapter.selectElementOption('请选择城市', '福州市');
    await adapter.selectElementOption('请选择区县', '鼓楼区');
    if (performance.now() - startedAt < 75) throw new Error('下一级延迟选项尚未渲染就继续执行');
});

browserTest('工行省份选择完成后才解析城市下拉', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        cascadeDelayMs: 25,
        branches: [{ name: '鼓楼支行', district: '鼓楼区', quota: 8 }]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    await adapter.selectElementOption('请选择省份', '福建省');
    const cityOptions = document.querySelectorAll(
        '#icbc-dropdown-2 .el-select-dropdown__item'
    );
    if (!cityOptions.length) throw new Error('省份完成时城市选项尚未加载');
});

browserTest('工行全市零额度时明确报错', async () => {
    installIcbcFixture({
        preferred: '鼓楼区',
        branches: [
            { name: '鼓楼零额度', district: '鼓楼区', quota: 0 },
            { name: '仓山零额度', district: '仓山区', quota: 0 }
        ]
    });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    let error;
    try {
        await adapter.findAndSelectBestBranch({
            province: '福建省', city: '福州市', district: '鼓楼区'
        });
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '全市暂无可预约网点') {
        throw new Error(`未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('工行网点入口拒绝缺少城市的配置', async () => {
    installIcbcFixture({ preferred: '鼓楼区', branches: [] });
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(document);
    let error;
    try {
        await adapter.findAndSelectBestBranch({
            province: '福建省', city: '', district: '鼓楼区'
        });
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '地区配置不完整') {
        throw new Error(`缺少城市未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('工行网点列表入口拒绝无效 document 并返回中文 Error', async () => {
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(null);
    let error;
    try {
        await adapter.listBranchesForDistrict('鼓楼区');
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '工行页面结构不受支持') {
        throw new Error(`无效 document 未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('工行选项入口拒绝无效 document 并返回中文 Error', async () => {
    const adapter = new window.__JINIANBI_TEST__.IcbcReservationAdapter(null);
    let error;
    try {
        await adapter.selectElementOption('请选择省份', '福建省');
    } catch (caught) {
        error = caught;
    }
    if (!(error instanceof Error) || error.message !== '工行页面结构不受支持') {
        throw new Error(`无效 document 未返回预期错误：${error?.message || '未报错'}`);
    }
});

browserTest('验证码就绪后只发送一次短信并只提交一次', async () => {
    const { counters } = installVerificationFixture();
    const coordinator = createTestCoordinator('ccb');
    const run = coordinator.start(validEntry);
    await tick();
    if (counters.sms !== 0) throw new Error('验证码前发送了短信');
    setNativeValue(document.querySelector('#VERYCODE'), 'A1B2C');
    await waitForBrowserCondition(() => counters.sms === 1);
    if (counters.sms !== 1) throw new Error(`短信发送次数 ${counters.sms}`);
    setNativeValue(document.querySelector('#MOBILE_CODE'), '123456');
    await run;
    await coordinator.start(validEntry);
    if (counters.submit !== 1) throw new Error(`提交次数 ${counters.submit}`);
});

browserTest('重复启动正在运行的预约不会重复发送短信或提交', async () => {
    const { counters } = installVerificationFixture();
    const coordinator = createTestCoordinator('ccb');
    const first = coordinator.start(validEntry);
    await tick();
    const second = coordinator.start(validEntry);
    await waitForBrowserCondition(() => coordinator.machine?.state === 'visual-verification');
    setNativeValue(document.querySelector('#VERYCODE'), 'A1B2C');
    await waitForBrowserCondition(() => counters.sms === 1);
    setNativeValue(document.querySelector('#MOBILE_CODE'), '123456');
    await Promise.all([first, second]);
    if (counters.sms !== 1 || counters.submit !== 1) {
        throw new Error(`外部动作次数异常：短信 ${counters.sms}，提交 ${counters.submit}`);
    }
});

browserTest('新预约记录启动时会使旧运行门闩失效', async () => {
    const { counters } = installVerificationFixture();
    const coordinator = createTestCoordinator('ccb');
    const first = coordinator.start(validEntry);
    await waitForBrowserCondition(() => coordinator.machine?.state === 'visual-verification');
    const firstMachine = coordinator.machine;
    const nextEntry = { ...validEntry, name: '测试用户二', mobile: '13900139000' };
    const second = coordinator.start(nextEntry);
    if (firstMachine.guard.isActive()) throw new Error('新运行未使旧门闩失效');
    await waitForBrowserCondition(() => coordinator.machine?.state === 'visual-verification');
    setNativeValue(document.querySelector('#VERYCODE'), 'A1B2C');
    await waitForBrowserCondition(() => counters.sms === 1);
    setNativeValue(document.querySelector('#MOBILE_CODE'), '123456');
    await Promise.all([first, second]);
    if (counters.sms !== 1 || counters.submit !== 1) {
        throw new Error(`新运行外部动作次数异常：短信 ${counters.sms}，提交 ${counters.submit}`);
    }
});

browserTest('工行点选验证码出现时暂停，挑战消失后继续', async () => {
    const { counters, challenge } = installVerificationFixture({ bank: 'icbc', challenge: true });
    const coordinator = createTestCoordinator('icbc');
    const run = coordinator.start(validEntry);
    await waitForBrowserCondition(() => coordinator.machine?.state === 'visual-verification');
    if (coordinator.machine?.state !== 'visual-verification') {
        throw new Error(`挑战出现时状态为 ${coordinator.machine?.state || 'unknown'}`);
    }
    challenge.remove();
    await waitForBrowserCondition(() => counters.sms === 1);
    if (counters.sms !== 1) throw new Error('挑战消失后未发送短信');
    setNativeValue(document.querySelector('#smsCode'), '123456');
    await run;
    if (counters.submit !== 1) throw new Error('工行未完成单次提交');
});

browserTest('全市无库存时不发送短信也不提交', async () => {
    const { counters } = installVerificationFixture({ branches: [{ name: '鼓楼零', district: '鼓楼区', quota: 0 }] });
    const coordinator = createTestCoordinator('ccb');
    await coordinator.start(validEntry);
    if (counters.sms !== 0 || counters.submit !== 0) {
        throw new Error(`零库存触发了外部动作：短信 ${counters.sms}，提交 ${counters.submit}`);
    }
});

browserTest('ManualCaptchaProvider 暴露 capture、refresh、fill 和就绪接口', async () => {
    installVerificationFixture();
    const { CcbReservationAdapter, ManualCaptchaProvider } = window.__JINIANBI_TEST__;
    const provider = new ManualCaptchaProvider(new CcbReservationAdapter(document));
    for (const method of ['detect', 'capture', 'refresh', 'fill', 'isReady']) {
        if (typeof provider[method] !== 'function') throw new Error(`缺少验证码接口 ${method}`);
    }
    if (provider.detect() !== 'image' || !provider.capture()?.src) {
        throw new Error('验证码 capture/detect 未识别图片');
    }
    if (!provider.fill('A1B2C') || !provider.isReady()) throw new Error('验证码 fill 未进入就绪');
});

browserTest('页面手机号缺失或与预约记录不一致时不发送短信', async () => {
    const missing = installVerificationFixture();
    document.querySelector('#reservationMobile').remove();
    await createTestCoordinator('ccb').start(validEntry);
    if (missing.counters.sms !== 0) throw new Error('缺少手机号控件仍发送短信');

    const mismatch = installVerificationFixture();
    await createTestCoordinator('ccb', {
        fillProfile: async () => setNativeValue(document.querySelector('#reservationMobile'), '13900000000')
    }).start(validEntry);
    if (mismatch.counters.sms !== 0) throw new Error('页面手机号不一致仍发送短信');
});

browserTest('隐藏或禁用短信按钮不消费短信门闩', async () => {
    installVerificationFixture();
    const adapter = new window.__JINIANBI_TEST__.CcbReservationAdapter(document);
    const guard = window.__JINIANBI_TEST__.ReservationCore.createRunGuard('hidden-sms');
    const button = document.querySelector('#to_code');
    button.hidden = true;
    if (adapter.requestSmsOnce(guard)) throw new Error('隐藏短信按钮被点击');
    if (!guard.claim('sms')) throw new Error('隐藏短信按钮消费了门闩');

    const nextGuard = window.__JINIANBI_TEST__.ReservationCore.createRunGuard('disabled-sms');
    button.hidden = false;
    button.disabled = true;
    if (adapter.requestSmsOnce(nextGuard)) throw new Error('禁用短信按钮被点击');
    if (!nextGuard.claim('sms')) throw new Error('禁用短信按钮消费了门闩');
});

browserTest('短信后再次出现验证码时协议只在挑战消失后勾选', async () => {
    const { counters } = installVerificationFixture({ bank: 'icbc' });
    const coordinator = createTestCoordinator('icbc');
    const run = coordinator.start(validEntry);
    await waitForBrowserCondition(() => counters.sms === 1);
    setNativeValue(document.querySelector('#smsCode'), '123456');
    const challenge = document.createElement('div');
    challenge.id = 'icbc-captcha-close';
    document.querySelector('#fixture').appendChild(challenge);
    await tick();
    if (document.querySelector('#NOTICECHECK').checked) throw new Error('验证码挑战期间提前勾选协议');
    challenge.remove();
    await run;
    if (!document.querySelector('#NOTICECHECK').checked || counters.submit !== 1) {
        throw new Error('验证码消失后未完成协议与提交');
    }
});

browserTest('工行真实 PC 与移动 fixture 使用页面手机号控件并只执行协议提交一次', async () => {
    const parser = new DOMParser();
    const [pcResponse, mobileResponse] = await Promise.all([
        fetch('../docs/test-pages/工商银行PC端.html'),
        fetch('../docs/test-pages/工商银行移动端.html')
    ]);
    if (!pcResponse.ok || !mobileResponse.ok) throw new Error('工行真实 fixture 加载失败');
    const [pcHtml, mobileHtml] = await Promise.all([pcResponse.text(), mobileResponse.text()]);
    const pcDocument = parser.parseFromString(pcHtml, 'text/html');
    const mobileDocument = parser.parseFromString(mobileHtml, 'text/html');
    const { IcbcReservationAdapter, ReservationCoordinator, ReservationCore } = window.__JINIANBI_TEST__;
    const pcMobile = pcDocument.querySelector(
        'input[type="tel"][placeholder="请输入正确的手机号码"]'
    );
    if (!pcMobile || !pcMobile.id || !pcMobile.name) {
        throw new Error('PC fixture 未找到随机 id/name 手机号控件');
    }
    pcMobile.value = validEntry.mobile;
    const pcAdapter = new IcbcReservationAdapter(pcDocument);
    new ReservationCoordinator(pcAdapter).validateProfileMobile({ entry: validEntry });
    const consent = pcDocument.querySelector('.el-checkbox__original');
    const submit = pcDocument.querySelector('.mybutton');
    if (!consent || !submit) throw new Error('PC fixture 缺少真实协议或提交控件');
    let consentClicks = 0;
    let submitClicks = 0;
    consent.addEventListener('click', () => { consentClicks += 1; });
    submit.addEventListener('click', () => { submitClicks += 1; });
    if (!pcAdapter.fillConsent()) throw new Error('真实协议未勾选');
    const guard = ReservationCore.createRunGuard('real-icbc-fixture');
    const firstSubmit = pcAdapter.submitOnce(guard);
    const secondSubmit = pcAdapter.submitOnce(guard);
    if (!firstSubmit || secondSubmit || submitClicks !== 1) {
        throw new Error('真实提交控件未正确执行一次');
    }
    if (consentClicks !== 1 || submitClicks !== 1) {
        throw new Error(`真实控件动作次数异常：协议 ${consentClicks}，提交 ${submitClicks}`);
    }

    const mobile = mobileDocument.querySelector(
        '#telInput[placeholder="请输入正确的手机号码"]'
    );
    if (!mobile) throw new Error('移动 fixture 未找到 telInput 手机号控件');
    mobile.textContent = validEntry.mobile;
    new ReservationCoordinator(new IcbcReservationAdapter(mobileDocument))
        .validateProfileMobile({ entry: validEntry });
});

browserTest('短信验证码或验证码挑战永不就绪时在短超时后中文失败', async () => {
    const { waitForReservationCondition, ReservationCore } = window.__JINIANBI_TEST__;
    const guard = ReservationCore.createRunGuard('timeout-condition');
    let error;
    try {
        await waitForReservationCondition(() => false, guard, '验证码等待超时', 20);
    } catch (caught) {
        error = caught;
    }
    if (!error || error.message !== '验证码等待超时') {
        throw new Error(`未返回验证码中文超时：${error?.message || '未报错'}`);
    }

    const { counters } = installVerificationFixture();
    const coordinator = createTestCoordinator('ccb', { timeoutMs: 20 });
    const run = coordinator.start(validEntry);
    setNativeValue(document.querySelector('#VERYCODE'), 'A1B2C');
    await run;
    if (coordinator.machine?.state !== 'failed' || counters.sms !== 1 || counters.submit !== 0) {
        throw new Error('短信验证码不就绪时未在超时后终止');
    }
    if (!/短信验证码/.test(coordinator.machine?.reason || '')) {
        throw new Error(`短信超时提示不明确：${coordinator.machine?.reason || '无提示'}`);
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
