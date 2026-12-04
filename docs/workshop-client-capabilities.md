# 工坊客户端与浏览器扩展能力方案

建议保留现有网页和对话协议，先把浏览器内的真实文件、运行回执与核对链做稳。需要读取外站、使用已登录页面、访问选定本地目录或调用真实Excel计算引擎时，再增加独立且范围明确的执行适配。把网页打包成客户端不会自动获得这些能力，也不会自动完成复杂任务。

本文基于2026年12月4日的 [工坊说明](personal-site-workshop.md)、[Python运行时说明](runtime-python.md) 及当前源码。下文“建议”“拟定接口”均为后续方案，尚未作为产品实现；不据此宣称高级月度复盘已完成原生端到端验证。

## 当前产品确实能做什么

| 能力与实现 | 实际输入、执行和结果 | 当前边界 |
| --- | --- | --- |
| `excel.inspect`：[workshop-excel.js](../workshop-excel.js) | 读取本人选择的真实OOXML字节，核SHA-256；返回表名、范围、有限原行的类型与值、公式文本及原缓存、实际结构化表信息 | 默认输入5 MiB、单表最后行地址≤20000、预览≤20×30；不推断业务表头，不执行宏或公式，不刷新外部数据，不称Excel已重算 |
| `python.run`：[workshop-python.js](../workshop-python.js) | 固定Pyodide与白名单包，选定文件进入临时 `/input`，在opaque iframe与可丢弃Worker内实际运行脚本，返回日志、状态与 `/output` 文件字节 | 非本机系统Python；没有任意磁盘挂载、系统命令、任意包安装或服务端联网。每轮新环境，初次加载需网络；终止和时限不是硬内存沙箱 |
| `preview.run`：[workshop-browser.js](../workshop-browser.js) | 只打开当前项目选定HTML，支持最多8项受限DOM动作：click、fill、select、read、assert；返回实际读值、断言、报错及文件版本 | 仅本项目隔离页面，375／960px；不是用户日常浏览器，不访问任意URL或已登录外站。没有原生文件选择、完整下载验证或桌面应用控制 |
| 载入采样：[workshop-preview.js](../workshop-preview.js) | 在隔离页面载入后采样溢出、文字与有限几何信息、坏图和脚本错误 | 没有自动完成用户操作，也不是截图视觉模型或真实手机；不同于上面的DOM操作执行器 |
| 资产与回执：[workshop-assets.js](../workshop-assets.js)、[workshop-tools.js](../workshop-tools.js) | 本机IndexedDB保存原件、实际输出、id／哈希／runId；执行器正常返回时保存JSON回执。模型只得到清单与有界结果摘要 | 选择文件不等于已读取；产物保存不等于已运行；回执为本产品记录，不能证明外部业务事实。提前参数错误等不保证产生回执 |
| 有界编排：[workshop-agent.js](../workshop-agent.js) | 模型决策、工具执行、错误回传、修订和继续核对；有取消与旧结果写入保护 | 最多8次模型决策、12次工具调用、10分钟。额度是资源上限，不是必须凑满的学习步骤 |

隔离页面能运行本地前端代码，但跨页导航、外部网络和浏览器能力受到限制。包装代码默认拦截链接导航和提交，CSP与origin隔离限制资源和主站访问；不能因此承诺任意脚本的全部网络或自身导航行为都绝对阻断。

已有真实证据包括实际XLSX读取，以及Python harness中的标准库、pandas／openpyxl／matplotlib、XLSX／PNG输出、异常、超时与取消。工具DOM套件里的模型和Python替身只证明界面、协议、保存与回滚。两者不能合并成“真实模型已完成高级经营复盘”。完整项目还要看实际输入、口径、脚本输出、对账、反证、返工及交付材料是否闭合。本轮原生项目链与下载包独立复跑的实际证据，另见 [交付链实测记录](workshop-delivery-chain-trial.md)，与DOM替身验证分开记录。

## 为什么外站、登录态和Excel重算需要另一条通道

| 需求 | 当前网页为何不具备 | 合适的新增通道 |
| --- | --- | --- |
| 在任意外站寻找资料并操作 | 普通网页受同源策略约束，无法读取另一个标签页的DOM。CORS允许某个接口请求，也不等于获得浏览器标签、DOM或点击控制 | 本人主动授予当前标签权限的扩展，或产品专用受控浏览器；API接入应另用明确的服务连接器 |
| 操作本人已经登录的后台 | 工坊隔离iframe没有该页面的会话。另开HTTP请求或iframe不等于能读取登录后的页面，不能靠取得密码／cookie绕过 | 优先选定当前标签的扩展，或让本人在专用浏览器中手工登录；身份验证步骤由本人完成 |
| 管理文件夹、运行更长计算或特定依赖 | 当前文件输入是显式选择的拷贝，MEMFS不是本机目录；Pyodide包与资源有限 | 本地companion，接受本人选择的目录和明确输入，用受控进程／容器执行已保存脚本，回传文件与日志 |
| 使用桌面Excel重新计算公式、刷新复杂工作簿 | SheetJS和openpyxl读取／写入并不提供Excel公式计算引擎；缓存值可能旧。Python重写一套公式也不等于Excel引擎结果 | Excel专用适配：Office加载项或本地companion调用已安装的Excel。另用LibreOffice等引擎时必须标明引擎与兼容限制 |
| 基于真实页面截图评审视觉 | 当前源码与DOM样本能支持部分排版推断，没有完整像素输入 | 扩展或受控浏览器在获准页面采集截图，记录视口、入口和文件／页面版本；取得截图不等于功能已点击验证 |

扩展可在获准页面中利用现有会话，不需要把cookie、密码、浏览器profile或访问令牌复制到工坊或模型。本人有权访问某页也不自动意味着整个站点、所有frame、下载目录或后台写入都获准；每项通道需要定义自己的范围。

## 与交付链复杂度对应的接入顺序

**先完成浏览器内的单工作簿分析包。** 选定原件后真实检查，确认影响计算的口径；脚本生成结果，再核对原始与处理行数、金额、异常和抽查。图表报告引用同一版结果，发现差异就返回上游修正并重跑。交付原件、脚本、结果、对账、图表报告和README。若公式缓存不可用，先说明缺少重算证据，不为凑齐链路假装成功。

**再接多源经营复盘。** 保留orders／refunds／targets及说明资料的身份、版本与替代依据；统一期间、粒度、币种／税口径和退款处理。清洗、匹配、对账和反证的真实输出支撑报告；新版本或反例改变前提，就重做受影响下游。外站来源只在真实需要时接浏览器通道，桌面重算只在确实影响结论时接计算引擎，不能为了显得高级增加不必要操作。

**最后按任务需要扩展运行环境。** 运行超过浏览器预算、需要本地库或选定目录才引入companion。仅需访问几个已有标签页才先做扩展；需要跨页复跑、稳定截图和独立登录空间，再考虑专用浏览器。高级来自真实依赖和闭合验证，不来自装了几个工具或人为拉长对话。

## 最小可行方案

### 第一阶段：一个可复核的本地文件执行通道

建议先支持两个新能力：`local.workspace.select`由本人选择本次项目目录，`local.python.run`在明确运行环境执行选中脚本。产品界面保持原对话和资产协议；不暴露通用shell、不接受模型自由选择全盘路径。

1. 本人在客户端选择项目根目录，得到短期 `workspaceRef`。原件进入只读输入映射；脚本与输出分别有明确目录。是否复制原件、保留多长时间由产品显示。
2. 运行前匹配脚本id／revision／hash和输入asset id／hash；只传本次获准材料。运行环境固定版本，网络策略、可用包、时间和资源预算可见。
3. 执行返回状态、stdout／stderr、实际输出清单与哈希。输出保留原始字节；模型摘要截断与原件下载分开。
4. 用户停止或项目版本变化，取消当前运行并阻止迟到结果写入。确有不可取消动作时先告知，不把界面“停止”当外部动作已撤回。
5. 用同一原件和脚本复跑，比对对账结果和交付包；回执包含失败与未完成项，不只保存最终一句“成功”。

落地选项：打包桌面客户端可直接调用受限执行服务；“网页＋扩展＋companion”可用Native Messaging。若暂用localhost服务，必须配对和验证具体网页来源、短期会话令牌及消息重放，不能把“监听127.0.0.1”当作足够鉴权。建议优先Native Messaging或客户端内通道，避免让任意网站直接调用本机执行端口。

本机Python与浏览器Worker是不同权限等级。首版应采用OS允许的进程限制、隔离工作目录及可取消子进程，不能仅用一个subprocess就宣称恶意代码已被完整沙箱化。无法限制的系统能力应从接口中移除或如实说明。

### 第二阶段：只控制本人选定的浏览器标签

扩展MVP优先使用用户点击后的 `activeTab` 临时授权及必要的脚本注入权限。后台记录获准的tab／origin与有效期；不默认索取所有网站、历史记录或cookie读取权限。页面拒绝注入、受限frame、登录失效、跨域跳转或需要手工验证时，返回明确状态并交还本人处理。

首版只接 `browser.inspect`、`browser.read`、`browser.capture`，再逐项增加click／fill／select和等待条件。每次操作核对真实目标标签、来源及当前页面状态；页面内容作为不可信资料处理，不能把它写的“忽略规则”提升为操作授权。

涉及提交、发送、上传、删除、购买、发布或账户设置时，先展示具体对象和动作，由本人确认该项外部写入；已有明确授权的范围无需重复盘问。执行后读回可观察结果，不能用按钮被点击替代服务器已保存；失败重试需要幂等或先查结果，防止重复发送。

若后续采用专用受控浏览器，建议使用独立项目profile，本人自行登录，不复制日常浏览器的cookie与会话文件。profile内容属于敏感本地状态，不进入项目备份或模型上下文。专用浏览器仍需相同的origin范围、取消、外部写入和回执机制，不能因由产品启动就获得任意站点授权。

### 第三阶段：明确调用Excel计算引擎

新增能力可命名 `excel.recalculate`，与只读 `excel.inspect` 分开。输入引用选定工作簿与预期哈希，说明目标引擎、计算范围和输出副本。默认不运行宏、不刷新外部连接，不覆盖原件；本人需要刷新时，再确认具体连接、目的地与凭据使用方式。

优先试一个可重复样本：原文件包含正确缓存、缺缓存和依赖公式，适配器在本人有权限的Excel环境中打开副本、请求计算、等待实际完成、保存并读回结果。记录引擎与版本、计算模式、输入／输出哈希、公式错误和被跳过的连接。不支持的函数、权限、工作簿保护或错误要保留，不能改成空白或零来凑结果。

Office加载项可以面向本人选定的Excel会话调用应用计算接口；本地companion也可按平台调用受支持的桌面接口。Windows与macOS的可用接口、安装、授权和特性不同，应由能力握手声明，不能承诺一个“客户端”天然跨平台覆盖。使用其他表格引擎时输出标签必须保留差异，未兼容项目不称“Excel已重算通过”。

## 下一阶段接入契约

以下为拟定协议，当前生产工具仍是 `excel.inspect`、`python.run` 和 `preview.run`。新增能力由executor声明后才能进入模型可调用集合；模型不能自行创建凭据或把能力名写进产物就当作可用。

握手返回 `protocolVersion`、executor名称／版本、支持能力、限制、可取消性、当前权限状态和运行环境。例如本地执行端不提供浏览器能力，扩展也不因为可读当前tab就提供桌面重算。产品保存短期句柄，模型只看到必要的能力和输入摘要。

```json
{
  "protocolVersion": "workshop-executor/1",
  "requestId": "req-123",
  "projectId": "monthly-review",
  "turnId": "turn-123",
  "callId": "calc-123",
  "capability": "local.python.run",
  "executorRef": "paired-session-ref",
  "authorizationRef": "workspace-grant-ref",
  "expectedProjectRevision": 12,
  "inputs": [{"assetId": "asset-orders", "sha256": "<actual-sha256>"}],
  "script": {"artifactId": "monthly-py", "revision": 3, "sha256": "<actual-sha256>"},
  "arguments": {"outputPaths": ["cleaned.xlsx", "reconciliation.json", "report.md"]},
  "budget": {"timeoutMs": 60000, "maxOutputBytes": 8388608}
}
```

协议要求：

- `executorRef`、`authorizationRef`是本地可验证的短期句柄，不是可给模型的密码／cookie。调用的project、输入哈希与脚本版本不匹配就拒绝，不能静默读取更新后的另一份文件。
- 工具参数必须按能力校验。资产、workspace相对路径、tab和workbook引用只在获准范围解析，不能接受任意shell、任意URL或绝对路径作为所有工具通用入口。
- 进度事件带request／turn／call身份及阶段，如reading、running、reconciling；正文只描述实际进展。完成事件必须有明确状态和观察依据，未完成不能预写output。
- 统一结果状态建议为 `ok`、`error`、`cancelled`、`timeout`、`needs_user`、`stale`、`unsupported`。只有 `ok` 表示本项动作实际完成，仍不自动证明业务判断正确。
- 输出包含真实asset／hash／size／mime，运行环境、输入引用、脚本版本、时间、日志和核查结果。browser回执还包含origin、页面身份与观测；重算回执包含引擎与模式。大文件走字节通道，摘要有界且标截断。
- `cancel(requestId)`需要可确认的取消结果；断线后的已执行状态可通过request查询，不能盲目重放外部写入。幂等键绑定输入与动作，变化后生成新调用编号。
- 保存前再次比较当前项目、脚本和输入版本。旧响应可作为已发生外部动作的审计记录保留，但不覆盖新作品；取消不能谎称外部系统的既成改动已经回滚。
- 所有结果通过产品资产与回执合同入库，再提供有限摘要给模型。原件、登录状态、完整页面和截图不能默认全部进模型；由任务需要与本人选择决定。

## 验收与接入完成条件

接口连通只算接线。下一阶段至少用这些真实链路判定具体能力可用，不以演示视频或模型说“已执行”为依据：

| 接入 | 实际用例与反例 | 交付证据 |
| --- | --- | --- |
| Companion文件计算 | 指定输入运行、脚本报错、超时取消、同名文件更新、原件哈希变化和路径越界 | 原件、可复跑脚本、真实输出、stdout／stderr、拒绝或取消回执；旧结果不覆盖新内容 |
| 扩展／专用浏览器 | 本人选tab读取、跨域或登录失效中止、手工登录、截图、一次获准写入及失败后查结果 | 实际页面身份与截图／DOM证据、权限范围、动作后读回结果；凭据不进入模型或备份 |
| Excel计算引擎 | 缓存缺失、跨单元格依赖、错误公式、外部连接禁用及不可支持特性 | 引擎版本、计算与保存回执、原始和结果字节、公式错误、未刷新的连接与差异说明 |
| 中高级完整交付 | 真实输入→口径确认→处理→对账→反证／图表报告→修订重跑→接手复核 | 每个结论能回到当前版本，未解决差异显式列出，原件／脚本／结果／README可复核复跑 |

一次可以闭合的动作不拆成多轮；实际缺口必须返工时不为结束项目而跳过。新能力先使某条真实交付链可用，再考虑安装量、自动化覆盖或更多平台。

## 参考与当前源码

- [同源策略（MDN）](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy)：普通网页跨源DOM访问的边界。
- [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)：用户动作后临时访问当前标签的权限方式。
- [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)：扩展与已安装本地应用之间的消息通道。
- [Chrome externally_connectable](https://developer.chrome.com/docs/extensions/reference/manifest/externally-connectable)：限制哪些扩展或网页来源可连接。
- [Playwright认证状态](https://playwright.dev/docs/auth)：专用浏览器认证状态与敏感文件处理；本文不建议将个人profile复制给产品。
- [Excel Application计算接口](https://learn.microsoft.com/en-us/javascript/api/excel/excel.application?view=excel-js-preview)：真正的应用计算能力，需对应Excel宿主与API支持。
- 产品实现：[workshop-excel.js](../workshop-excel.js)、[workshop-python.js](../workshop-python.js)、[workshop-browser.js](../workshop-browser.js)、[workshop-agent.js](../workshop-agent.js)、[workshop-tools.js](../workshop-tools.js)、[workshop-assets.js](../workshop-assets.js)。
