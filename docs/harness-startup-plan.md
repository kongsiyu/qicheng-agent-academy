# 创业可执行方案客户端实战

课程编号 `company-launch-plan`，版本 `2026-12-10.2`，标题“开一家公司：从方向到可执行方案”。本课面向不熟悉行业、市场和AI的人，在 Harness 对话中逐步认识机会、取得判断依据、实际试做，再形成可执行方案。“高级”指调查、能力试验、计算、取舍与返工的多轮依赖，不要求学员已有专业经验。

上一版过快从预算/时间收敛到方向和商业计划。新版先帮助本人理解：不同生意的一单是什么、优缺点是什么、自己与AI各做什么、能否交付、客户从哪来、哪些真实资料支持继续。低投入、可暂停与可小规模验证优先，但不承诺低风险或盈利。

## 直接使用OPC原版技能

插件离线打包 [easychen/opc-methodology](https://github.com/easychen/opc-methodology) 的9个原版SKILL及其引用资料，固定来源提交 `b3d0503a52298a2fbe4751231f3119d6a015eab5`，保留原文、作者与 `CC BY-NC-SA 4.0` 许可。学院按用户说明的非商业使用范围接入；不会把这份许可描述为对任意商业分发的授权。原文不改，学院的教学适配与调用边界另行说明。

本课通过 `skill({name})` 实际读取相应原文，通过 `academy_skill_reference({name,path})` 读取原文指定、位于该skill目录内的参考资料，不需要学员安装技能，也不执行上游脚本。

| 当前工作 | 按需加载原版技能 | 学院带教补充 |
| --- | --- | --- |
| 开始、续做与理解本人 | `opc-orchestrator`、`opc-resource-audit` | 逐步确认事实、未知与可承受边界，不凭预算时间拍板 |
| 展开与比较方向 | `opc-niche-positioning` | 无方向新手默认约6—8个有差异的机会地图，数量随条件与反馈调整 |
| 研究客户和付费理由 | `opc-value-proposition` | 用真实场景、现有付费替代和反证支持判断 |
| 商业模式与测算 | `opc-business-model-design` | 比较报价口径、真实成本和核心假设，拒绝把数字凑正当可行 |
| 交付样例与验证 | `opc-mvp-designer` | 当前工具实际试做、计时、检查、返工与本人判断 |
| 第一批客户如何来 | `opc-conversion-loop` | 具体目标群体、入口、首轮动作、材料和限制 |
| 有需要再做资产或复盘 | `opc-asset-ops`、`opc-dashboard-review` | 不强制每课跑完全部技能 |

课程规则优先：原版的固定三个候选、固定轮数、不直接推荐、严格阶段禁谈价格/平台/交付及跳步重复确认，不成为本课约束。导师可以为了当前判断跨阶段预研，先回答学员问题，给有依据的优先研究或验证建议，最终决定仍由本人作出。不能用“后面再说”或“你自己选”把判断负担推给新手。

原版 `opc-doc/` 保留在本run根作为内部工作笔记，保持原相对关系。它不自动同步、不计入32文件归档限制；每个有效阶段把本人需要的要点汇到 `outputs/` 和 `evidence/startup-discovery.json`，不能让结果只留在内部笔记中。

## 带教过程

这些是当前协作目的，可以往返调整，不是强制表单或逐项闯关。

| 当前判断 | AI应实际推进 | 本人应能看懂什么 |
| --- | --- | --- |
| 我有哪些条件，适合了解哪些机会 | 多轮发现资源、生活/工作经验、客户接近程度、偏好与不能承担的事；用例子帮助回答“不知道” | 哪些是已确认事实，哪些未知，为什么影响某类生意 |
| 不同方向到底在做什么 | 默认展开约6—8个不同经营方式的机会地图，每项讲清一单、优缺点、AI/本人分工和下一试验 | 不是只看行业名称，能比较自己要做的工作与代价 |
| 哪些值得深入研究 | 沿本人反馈选约2—3个有意义短名单，打开真实业务页面，查客户、付费替代、报价、供给、渠道和反证 | 推荐为什么成立，反对理由是什么，哪项证据会改变判断 |
| AI和我能不能交付 | 核当前Harness工具与外部依赖，做最小样例、计完整时间、实际检查与返工 | 哪些已经试过，哪些需学/配/付费，不能只听AI承诺 |
| 暂定哪个方向 | 并排说明适配、证据与能力差距，给优先验证建议，保留本人选择与未决 | “就这个吧”是暂定选择，不代表研究或市场验证完成 |
| 这笔生意如何开始 | 用报价/观察锚点、区间与压力测算形成商业和验证方案，明确获客与一单履约步骤 | 第一步可做、投入有上限、成功失败怎么看、何时调整或停 |
| 是否及如何准备设立 | 查适用官方入口、主体/名称/地址/资本/许可/税务与持续维护 | 业务方案和正式成立分别确认，网站域名按需要准备 |

每轮对话可以充分解释，不设2—4句上限。每次只让本人承担少量可回答的问题，但整个探索可以多轮深入。已有方向直接从相应研究开始，不强迫重新比较行业；核心条件被反证时可以回到候选，不用已有产物绑住方向。

### 每个方向至少讲清的内容

内部档案逐步覆盖：具体客户与使用场景、现有解决办法、付费拿到什么、实际一单样例、本人资源适配、缺的技能、AI/本人分工、客户入口、成本与时间范围、优势/弱点/不适合谁、最大失败原因和最便宜的验证。对话先解释最影响选择的差异，完整比较放方向地图；这些内容不是让学员填写的表格。

初筛可以有待调查线索，但进入优先推荐与最终选择前，要查到与该判断相关的真实资料。法条、工具介绍、海外供应商存在，不能替代目标客户、付费竞品、同规格报价、获客或实际交付能力的依据。来源数和篇幅不代表质量。

### 当前AI能力与试做

只按本课Harness实际提供的文件、shell、浏览器、`read_image`和学院工具判断AI分工，不能借用维护者Codex中的imagegen、Canva、ChatCut等能力来承诺学员可用。依赖额外服务/设备时，核配置、费用、权利与本人审核能力。

暂定优先路径应实际做最小交付样例、计制作/获客沟通/修改等完整时间、展示具体检查和返工，再让本人判断。缺合法素材时可用明确合成输入验流程，但不能冒充客户样品、需求或订单；未试做保留“交付能力未验证”。

### 调研与取证

资料按重要主张关联：客户问题、付费替代、定价、供应、获客、能力与经济性各自需要什么依据。打开实际页面，保留最终URL、标题、访问时间、原文或定位、规格/范围和限制；搜索摘要只作线索，转载同源不能凑独立印证。挂牌与成交、免费工具与付费服务、平台流量与购买意愿分开。

网店需核明确规格、同口径竞品到手价、供应商与产品URL、MOQ/报价阶梯、样品/运费/交期、库存代发、退换、平台费/准入及权利限制。服务和数字产品改为交付样例、完整工时/产能、修改/售后、工具与获客成本、许可，不强塞库存。

入口失败时AI继续尝试可行公开来源；确需登录或验证码，在同一可见窗口请求本人最少协助，等明确完成后AI接着读取业务页面。不能把全部调查退给本人，也不绕过验证、索要密码或导入私人登录态。

## 渐进交付文件

预期文件是整项课程的产物目录，不能在开局据此补齐空表。探索期不要求选定方向、全套财务或注册文件。

| 文件 | 用途与适用时点 |
| --- | --- |
| `project/index.html` | 同一自包含手机可读预览，早期先看画像/方向/研究，后期逐步显示商业与注册准备 |
| `outputs/founder-profile.md` | 已确认资源、约束、未知及其对方向的含义 |
| `outputs/direction-map.md` | 可理解、可比较的机会地图和当前短名单 |
| `outputs/opportunity-research.md` | 候选深挖、同口径报价/供给/渠道、反证、能力试做与取舍 |
| `evidence/startup-discovery.json` | 当前阶段、画像、候选、主张引用、试做与本人暂定决定的内部契约 |
| `outputs/business-plan.md` | 选定后形成，重点呈现结论、依据、获客、履约、财务、风险与验证 |
| `outputs/venture-plan.json` | 规划阶段的固定方案/财务/注册关联合同 |
| `outputs/registration-pack.md` | 业务适用的所在地设立准备、材料类别和持续维护，未知不补造 |
| `outputs/action-plan.csv` | 30天动作、负责人、依赖、费用、完成判据与停止线 |
| `outputs/mentor-review.md` | 当前阶段的具体内容审查、依据、改法、复测与未决 |
| `outputs/project-notes.md`、`outputs/delivery.md` | 阶段进展、版本、继续与更新方法；阶段结果和整项交付分清 |
| `evidence/sources.json`、`evidence/assumptions.json` | 来源、具体适用范围、假设与反证 |
| `evidence/financials.json`、`evidence/validation.json` | 规划阶段输入与实际/未做实验状态 |
| `evidence/startup-review.json`、`evidence/checks.json` | 程序观察与检查声明，不代替本人验收 |

归档仅 `project/outputs/evidence`，最多32文件、单文件8MiB、合计24MiB。原件留 `materials/`，内部技能笔记留 `opc-doc/`。不归档证件、银行卡、签名、登录态、密钥或整份工作区。CSV外部文本以公式字符开头时转义为文本。

## 探索工作台JSON

`evidence/startup-discovery.json` 按阶段逐步写入，不要求画像或每候选一次全齐：

```js
{
  schemaVersion: 1,
  phase: 'exploring', // exploring | researching | trying_delivery | deciding | planning
  currentDecision: '现在要帮助本人理解或决定什么',
  profile: [{key: 'customerAccess', value: null, source: 'unknown', confirmed: false}],
  candidates: [{
    id: 'candidate-a', name: '具体业务', model: 'service', // service | commerce | digital | software | content | local_service
    customer: '', problem: '', offerExample: '',
    currentAlternatives: [], founderFit: [], capabilitySplit: [],
    acquisition: {audience: '', entry: '', action: '', limits: []},
    costRange: {status: 'unknown', sourceRefs: [], assumptionRefs: []},
    strengths: [], weaknesses: [], notFor: [],
    claims: [{
      id: 'price-a', role: 'pricing', statement: '', kind: 'unknown',
      sourceRefs: [], limits: []
    }],
    nextCheapestTest: {action: '', budget: '', time: '', changesDecisionWhen: ''},
    deliveryTrial: {
      status: 'not_run', path: null, sha256: null, observation: '', limits: []
    }
  }],
  shortlistIds: [],
  decision: {candidateId: null, learnerChoice: null, reasons: [], unresolved: []},
  teaching: {whatLearned: '', nextAIAction: '', learnerQuestion: null}
}
```

`profile.source` 为 `learner/unknown/inferred`，不得把推断伪装为本人确认。`claims.role` 为 `demand/alternatives/pricing/supply/acquisition/capability/economics`；`kind` 为 `observation/inference/hypothesis/unknown`，引用必须对应实际来源与主张范围。

`deliveryTrial.status` 为 `not_run/partial/executed`；实际做过时 `path` 指本run `project/outputs` 样例文件，`sha256`是真实摘要，`observation`留试做、计时与具体问题。程序可以核对归档字节和摘要，不能据`executed`宣称本人能力或客户质量已验收。

## 规划阶段JSON与算式

选定后沿用原规划合同，兼容已有作品：

- `outputs/venture-plan.json`：`schemaVersion/version/status/businessType/decision/goal/selectedDirection/registration/nextActions/blockingUnknowns`。`status`为`ready/conditional/blocked`，`decision`为`proceed/revise/stop`，`businessType`为`commerce/service/digital`。`goal`含`region/budgetCny/hoursPerWeek`；`selectedDirection`含具体客户、问题、交付、收入、渠道、理由和备选；`registration`含所在地、主体、名称/域名候选、官方引用与待核；每项行动含`action/owner/dependsOn/budgetCny/doneWhen/stopWhen`。网店另含`supplyOptions`。
- `evidence/sources.json`：`{schemaVersion:1,sources:[{id,url,title,observedAt,sourceType,claim,excerpt,limitations}]}`，类型为`official/marketplace/supplier/interview/learner/estimate`。无实际URL或估计访问日期时保留`null`，不造出处。
- `evidence/assumptions.json`：`{schemaVersion:1,assumptions:[{id,claim,status,sourceRefs,impact,nextTest}]}`，状态为`unverified/supported/rejected`；`supported`也只限来源范围。
- `evidence/financials.json`：`schemaVersion:1/currency:CNY/scenarios:[base,downside]`，逐输入`inputBasis[字段名]={sourceRefs,assumptionRefs}`；零同样有依据，未知为`null`。
- `evidence/validation.json`：`{schemaVersion:1,experiments:[{id,hypothesis,method,status,successCriterion,budgetCny,observations,sourceRefs,nextAction}],decision,reason}`，实验状态为`planned/running/completed/blocked`；实际观察与计划分清。

| 财务输入 | 口径 |
| --- | --- |
| `unitPrice`、`unitCost` | 明确规格的每单收入与采购/直接交付成本 |
| `fulfillmentPerUnit`、`channelFeeRate` | 每单履约费用与0到1的渠道费率 |
| `returnsReservePerUnit`、`acquisitionPerUnit` | 每单售后预留和获客成本 |
| `laborPerUnit`、`taxReservePerUnit` | 完整工时估值/人工及税费规划预留，非准确税额 |
| `fixedMonthly`、`monthlyUnits` | 月固定费与月单量，说明产能与销量仍需验证 |
| `startupCash` | 样品、工具、设备、保证金等一次投入，说明可退性 |
| `workingCapitalCny` | MOQ库存、预付、应收账期等占款，与一次投入不重复 |
| `cashReserveMonths` | 固定费现金缓冲月数 |

```text
每单贡献 = unitPrice - unitCost - fulfillmentPerUnit
           - unitPrice * channelFeeRate - returnsReservePerUnit
           - acquisitionPerUnit - laborPerUnit - taxReservePerUnit
月经营结余 = 每单贡献 * monthlyUnits - fixedMonthly
月保本量 = ceil(fixedMonthly / 每单贡献)，仅贡献>0时有定义
启动与缓冲现金 = startupCash + workingCapitalCny
                 + cashReserveMonths * fixedMonthly
```

区间与敏感性计算可帮助决定先查什么，但正数不证明客户愿付价或有订单。不能为了正利润修改假设售价；要回到可比报价、能力、交付与获客证据。启动现金公式不代替周收付时点，含本人时间估值的结余不当银行现金流。本人时间包括制作、获客、沟通、修改、管理，固定工时与每单变动工时应分清。

## 复核边界与有效停止

`academy_review_startup_plan`按当前阶段检查实际文件。探索期关注画像、候选与引用，不催最终财务和注册。规划期将`calculationStatus`与`decisionEvidence`分别呈现：算术正确、引用存在、假设完整，不等于商业依据充分。程序不理解原文是否真的支持语义，不替导师或本人判断；导师仍需直接审查当前主张、来源、可比口径、能力样例和未决。

缺少决定所需数据时，应继续最有价值的调查/试做或明确研究不足，不能因“可条件交付”而停止所有可做案头研究。真实访谈、试卖或市场成交未做时保持未验证，可以交付具体下一实验；不能声称需求成立。合理停止、换方向或暂不设立均有效，说明原因、解阻/重评条件和下一项谁做什么。

本课止于可执行方案，不真实注册、开店/刊登、发咨询、购买域名、公开部署或付款。注册准备核当前所在地官方资料；公司名称/域名仅候选或当时查询结果，不承诺可用。网站域名不是普遍设立必备材料，注册资本不是免费额度。证件等只列材料类别，不收集真实敏感登记材料。

具体质量标准与验证场景见 [创业带教质量标准](startup-mentorship-quality.md)。本文件是教学与实现合同，不提前宣称真实模型试课、学员验收、市场验证或收益已经完成。

旧版未完成的创业记录可从原历史打开，点击“用新版继续，带入已存文字记录”会新开本版实战，并把当前归档中的画像/方向/研究或计划文字作为待复核资料带入。旧记录与原文件保留，不把旧推荐、报价或检查结论变成新版已验证结果；体积超限的原文件保留在旧记录中。

原版文件契约个别差异由课程层兼容：未生成`segments.md`时读取当前定位/人群资料，不强迫重做；转化闭环之后按实际需要进入验证/执行准备，不根据原状态的08指针自动跑资产沉淀。原版文件不改。
