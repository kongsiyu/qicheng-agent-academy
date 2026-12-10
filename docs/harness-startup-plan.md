# 创业可执行方案客户端实战

课程编号 `company-launch-plan`，版本 `2026-12-10.1`，标题“开一家公司：从方向到可执行方案”。使用可见独立浏览器，在 Harness 对话中带做；“高级”指调查、测算、反证、取舍和修订之间有多轮依赖，不以题目听起来专业或生成步骤数划分。

目标是让本人拿到能执行的方案，先明确“做什么、卖给谁、如何交付、值不值得小规模试、最差会损失什么”，再准备所在地区的公司登记资料。不会真实注册、开店、刊登、联系客户或供应商、购买域名或付款。低投入与可逆优先，但不承诺低风险、盈利、核名或审批成功。

## 带教链路

已有方向直接验证；没有方向，导师只追问会改变当前判断的一两项，例如预算和每周时间，再用可见的比较推进。地区、资源、偏好与不能承担的事逐步补齐，不新增长表单。

| 当前决定 | AI实际推进 | 保留的边界与下一步 |
| --- | --- | --- |
| 哪个方向值得继续 | 比较客户问题、获客路径、交付能力、资金与退出难度；保留不做的选项 | 方向由本人选，不把热度当需求 |
| 有没有依据 | 打开真实竞品、公开需求信号、供给或交付条件，留下原文、URL与时间 | 挂牌不等于成交，单条评论不代表市场 |
| 这笔账能不能撑住 | 逐项成本、基准与压力情形、月盈亏平衡、启动和周转资金 | 不把未知当零，不把时间估值后的经营结果冒称银行现金流 |
| 如何便宜地验证 | 执行可做的公开核对或本地样例；设计有预算、判据、停止线的后续试验 | 未访谈/未试卖就保持计划状态，不伪造执行 |
| 继续、调整还是暂停 | 针对反证修订方向、报价、供货或获客假设，复算同一版 | 搁置也是有效结论，不强迫得到赚钱项目 |
| 公司与网站如何准备 | 查当地官方入口、实体类型、材料类别、名称/域名候选与待核 | 名称/域名未取得不称可用，网站不是普遍登记必备材料 |
| 接下来怎么开始 | 可读商业计划、30天行动、负责人/依赖/预算/判据/停止线 | 方案可执行与市场已验证、公司已设立分别呈现 |

网店分支会落到明确产品规格、同口径竞品价、供应来源、报价阶梯与MOQ、样品/运费/交期、代发/退换条件、权利与资质。服务或数字产品改为交付样例、工时、产能、售后、工具成本及许可，不强加实体供应商。

遇真实登录或验证码，导师在同一可见窗口请求本人协助，明确完成后由AI继续读业务页面；公开入口失败时AI还应尝试可行替代来源，说明证据损失，不把全部搜集工作退给新手。

## 交付文件

| 文件 | 用途 |
| --- | --- |
| `project/index.html` | 自包含手机可读决策页：方向、建议、预算/时间、证据强弱、关键缺口、对比、测算、注册与行动 |
| `outputs/business-plan.md` | 用结构化MD突出结论、依据、产品/服务、获客交付、财务与触发动作 |
| `outputs/venture-plan.json` | 固定复核契约，含状态、本人约束、方向、注册准备与行动依赖 |
| `outputs/registration-pack.md` | 所在地的实体选择、候选名称、经营内容、地址/资本/角色/许可、官方路径、材料类别、持续税务记账和待核 |
| `outputs/action-plan.csv` | 30天可执行动作、负责人、先决条件、预算、完成判据、停止线 |
| `outputs/mentor-review.md` | 内容与视觉的直接评审：优先问题、依据、影响、改法、已改/未改及复测 |
| `outputs/project-notes.md` | 本人约束、取舍、版本、已做/未做和下一动作 |
| `outputs/delivery.md` | 打开方式、更新输入/来源/计算的方法、已做与未做 |
| `evidence/sources.json` | 实际来源、范围、原文和限制 |
| `evidence/assumptions.json` | 未验证、获有限支持或被反证的假设及后续检验 |
| `evidence/financials.json` | 逐输入依据的基准/压力测算输入 |
| `evidence/validation.json` | 试验计划与真实执行状态，未做保持planned/blocked |
| `evidence/startup-review.json` | `academy_review_startup_plan`实际生成的固定结构/算式/引用复核 |
| `evidence/checks.json` | 本课检查声明，工具、本人报告与来源分开 |

归档仅 `project/outputs/evidence`，最多32文件、单文件8MiB、合计24MiB。原材料留在 `materials/`。不索要或归档身份证件、银行卡、签名或真实登记表。CSV外部文本以公式字符开头时转义为文本。

## JSON契约

`outputs/venture-plan.json` 的顶层字段：

```js
{
  schemaVersion: 1,
  version: 'v1',
  status: 'conditional', // ready | conditional | blocked
  businessType: 'commerce', // commerce | service | digital
  decision: 'revise', // proceed | revise | stop
  goal: {region: '本人经营地区', budgetCny: null, hoursPerWeek: null},
  selectedDirection: {
    name: '', customer: '', problem: '', offer: '',
    revenueModel: '', channel: '', rationale: '',
    alternatives: [{name: '', reason: ''}]
  },
  registration: {
    jurisdiction: '', entityType: '',
    names: [{name: '', status: 'candidate', sourceRefs: []}],
    domains: [{domain: '', status: 'candidate', sourceRefs: []}],
    officialSourceRefs: [], pending: []
  },
  nextActions: [{action: '', owner: '', dependsOn: '', budgetCny: null, doneWhen: '', stopWhen: ''}],
  blockingUnknowns: []
}
```

名称/域名状态仅 `candidate/checked/unavailable`；`checked`表示某范围某时间做过查询，不承诺可注册或无商标冲突。不需要网站可明确暂不做，域名数组为空。`commerce`另加 `supplyOptions`，留供应商/产品URL、MOQ、报价与履约退换条件、来源、待核；服务和数字产品在计划中说明交付资源。

`evidence/sources.json`：`{schemaVersion:1,sources:[{id,url,title,observedAt,sourceType,claim,excerpt,limitations}]}`。`sourceType` 为 `official/marketplace/supplier/interview/learner/estimate`。没有实际URL的本人信息或估计可保留 `null`，不假造访问时间；声明必须收窄到原文实际支持的范围。

`evidence/assumptions.json`：`{schemaVersion:1,assumptions:[{id,claim,status,sourceRefs,impact,nextTest}]}`。`status` 为 `unverified/supported/rejected`；反证保留，获支持也只限相应范围。

`evidence/financials.json`：`{schemaVersion:1,currency:'CNY',scenarios:[...]}`。每项 `id` 为 `base` 或 `downside`，输入为：

| 输入 | 口径 |
| --- | --- |
| `unitPrice` | 每单收入，明确规格及含税/运费口径 |
| `unitCost` | 每单采购或直接交付成本 |
| `fulfillmentPerUnit` | 每单履约成本 |
| `channelFeeRate` | 渠道费率，小数0到1 |
| `returnsReservePerUnit` | 每单退换/售后预留 |
| `acquisitionPerUnit` | 每单获客成本 |
| `laborPerUnit` | 每单人工成本或本人时间估值，明确口径 |
| `taxReservePerUnit` | 每单税费预留，不冒称准确税额 |
| `fixedMonthly` | 每月固定费用 |
| `startupCash` | 样品/设备/工具/保证金等一次性投入，区分可退与不可退 |
| `workingCapitalCny` | MOQ库存、预付款、备货/应收账期等占款，不与启动投入重复 |
| `monthlyUnits` | 月订单/交付量假设 |
| `cashReserveMonths` | 固定费用现金缓冲月数 |

每个输入即使为0，都在 `inputBasis[字段名]` 提供 `{sourceRefs:[],assumptionRefs:[]}`。未知为 `null`，不自动补零。来源/假设引用必须存在；基准和压力变动说明原因，不固定套同一比例。

计算口径：

```text
每单贡献 = unitPrice - unitCost - fulfillmentPerUnit
           - unitPrice * channelFeeRate - returnsReservePerUnit
           - acquisitionPerUnit - laborPerUnit - taxReservePerUnit
月经营结余 = 每单贡献 * monthlyUnits - fixedMonthly
月盈亏平衡单量 = ceil(fixedMonthly / 每单贡献)，仅贡献>0时可达
启动与缓冲现金 = startupCash + workingCapitalCny
                 + cashReserveMonths * fixedMonthly
```

最后一项只是简化需求，不能代替采购/销售/退货/回款时点的周收付表复核；个人时间估值不当银行流出。单次验证预算与全部创业预算分别判断。

`evidence/validation.json`：`{schemaVersion:1,experiments:[{id,hypothesis,method,status,successCriterion,budgetCny,observations,sourceRefs,nextAction}],decision,reason}`。`status` 为 `planned/running/completed/blocked`；完成必须有实际观察与来源。

## 复核与交付状态

无参数 `academy_review_startup_plan` 读取上述五个固定JSON文件，实际检查字段、引用与财务输入，输出 `evidence/startup-review.json`，包括 `reviewedFiles` 的实际SHA、`computedScenarios`、具体 `findings`、`status`、`nextAction` 与 `limitations`。模型不得手写该工具回执或篡改输出凑通过。

工具只证明它实际检查的结构、计算和引用关系，不证明来源真实完整、需求成立、供应商可靠或注册可受理。导师还要直接审业务内容与视觉，打开当前本地HTTP页面检查390px阅读，修正具体问题后复测，确保网页、MD、JSON与预算引用同一版本。

- `ready`：在明确范围内方案可照着执行；不等于已盈利、已验证市场或公司已设立。
- `conditional`：下一步可执行，但某些关键假设/供货/登记条件须在投入前核清。
- `blocked`：关键依赖使下一步尚不能执行，交代具体解阻动作。

`decision:stop` 可以是有用的交付，说明依据与重新评估条件。无需为了结课把所有假设变成 `supported`、制造第二版或强行标成 `ready`。学院同步仍是“待本人核对”，不替本人接受方案。

## 注册参考范围

导师先确认实际地区，再查当地官方入口。全国一般规则可从[现行公司法公布页面](https://www.gov.cn/yaowen/liebiao/202312/content_6923395.htm)核对，包括住所、登记事项、许可经营、章程、新设有限责任公司认缴期限与不能清偿到期债务时的出资责任；当前规则、行业及地方适用仍分别核实。网站和域名不是普遍的设立法定必备材料，注册资本也不是越大越好的免费额度。

本文件描述课程合同，不把实现测试当作真实创业有效性或收益证明。实际验证记录由本轮维护者补充，未执行的访谈、试卖、注册与支付不得填为完成。
