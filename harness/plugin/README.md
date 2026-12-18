# 启程学院 DSH bundle（0.10.1）

0.10.1适配官方Harness 0.3.0-rc.4，升级Cordis、Schema与Pi AI依赖，并适配宿主上下文API。由旧版Harness升级后需手动安装完整包，旧插件可能无法加载。

0.10.0在创业会话中按需加载Easy的九项OPC原版技能，保留原文、参考文件、CC BY-NC-SA 4.0许可与固定提交摘要。通过官方skill注册表与工具加载，其他课程不获得此目录；原生加载与相对参考读取均记录真实SHA。探索期按当前判断维护画像、机会地图与深挖，不催全财务和注册。算术结果与商业依据分别呈现，条件方案不能替代案头研究。技能许可含非商业要求，学院已明确保持免费且不用于商业用途。


0.9.0新增“开一家公司：从方向到可执行方案”：真实调查、逐输入来源或假设、基准与压力复算、低成本验证方案、当地注册准备及30天行动。学院工具从固定实际文件检算式与引用，改版与归档时重算；它不证明需求、供应商或注册可受理。最终交付手机可读网页与结构化MD，止于可执行方案，不实际注册或交易。

0.8.0在Harness“设置 → 启程学院”提供独立检查和安装更新，不依赖网页、课程连接或本机桥启动成功。更新要求重启时，Mac可确认一次后正常退出并自动重开同一客户端，新进程核验版本后确认完成；不强杀任务。Windows关闭窗口会退入托盘且官方未暴露正常退出接口，本版明确保留手动退出重开提示，不宣称支持自动重启。

0.7.0新增独立于课程连接的更新通道：网页“检查更新 → 立即更新”由客户端从学院域名下载、校验并调用官方插件管理器安装。课程版本不兼容也可更新。运行中任务或归档会阻止安装；0.5／0.6需要先手动安装一次本版，后续无需手动下载解压。若官方管理器返回需要重启，页面明确等待退出并重开Harness，重启后核对新版生效，不把局部模块重载当作完整成功。

当前模型行为：在学院网页统一维护1至8个模型并设一个主模型。网页课程固定使用主模型；客户端在Harness原生模型下拉中直接选择本次实战已授权的实际模型名称。新实战从主模型开始，选择保持到本人再次切换，工具返回和历史压缩均不自动换模型。每个模型的思考与预算沿用网页配置，思考默认高；本轮思考使用Harness原生入口调整。

旧双模型配置只读迁移为列表，Auto和“带教／操作”分工已移除。输入框附近不再另放自建“本次模型”控件，也不把实际模型隐藏在“学院实战”逻辑入口后。切换继续原课程、对话与文件，实际请求仍按当前run/session及该次列表逐项授权；普通会话不能借用Key。修改网页列表后对已有实战更新授权，移除的模型不再接受新请求。Key不写入普通Harness配置。

请使用[学院下载页](https://learn.weavcloud.com/downloads/#update)与对应0.10.1完整安装包，适配官方Harness0.3.0-rc.4。以下记录包含早期版本背景；涉及Auto、双角色、32K默认或旧版未发布状态的段落属于历史，不代表当前行为。

本包安装到真实 DeepSeek Harness 的 profile。它不是 SDK 客户端，也不另造 Agent
循环。模型、工具和会话由匹配版本的官方 DSH 执行；公开的 PiAiAdapter 负责
模型协议、工具调用、流式结果和用量。本包在其前面校验本次 run/session/purpose。

## 构建和安装

发布版本固定为官方 `0.3.0-rc.4`，学员优先使用下载页的离线 ZIP，解压后运行对应
系统的安装入口。安装器只调用已安装客户端的官方 CLI，并启用学院 bundle，不修改
应用签名或写入全局模型 Key。历史完整实际验证覆盖 macOS ARM 上的0.2.2-rc.5；0.3.0-rc.4的本次验证范围见[发布记录](../../docs/harness-release-0.10.1.md)。Windows安装入口、
自定义目录发现、本机服务首次启动／重启和成果下载均已通过原生Windows回归，
不代表正式客户端GUI或课程全流程验收。Windows/Linux不标记为完整已验证平台。
需要已安装受支持的 Chrome、Edge 或 Chromium；包内不含浏览器。

从旧版升级：彻底退出Harness，解压对应0.10.1完整新包到新目录，运行对应安装入口后重新打开。
不要删除旧profile、学院设备身份、实战映射或作品；升级只替换学院模块及必要配置。
在客户端“设置 → 启程学院”确认连接已启动和插件版本，再从原Web站点连接并更新已有实战授权。模型与思考都从Harness原生入口使用；无需在客户端再次填写接口或Key。

原生Windows已复现旧版问题：Node将设备状态文件权限报告为0666，重启时被误当作
不符合POSIX 0600要求而拒绝载入，因此8830端口未启动。0.2.1将该权限校验限定到
支持POSIX权限的系统，Windows沿用用户目录权限；符号链接与非普通文件仍拒绝。
归档根目录同时改用原生路径解析，与成果读取保持一致，兼容Windows短目录名与大小写。

维护者在仓库用 `scripts/build-offline.mjs` 构建依赖齐全的离线 tgz：

```sh
node harness/plugin/scripts/build-offline.mjs \
  --output=/absolute/artifact/output \
  --deps-root=/absolute/audited/node_modules \
  --build-tools=/absolute/build-tools/node_modules
```

构建工具使用 esbuild 0.27.3；审计的依赖版本、源文件修改说明、实际 LICENSE/NOTICE、
文件摘要和二进制审计随包提供。学院适配器和浏览器 provider 的私有依赖打包在内，
官方 MCP/Playwright 运行资源完整保留；共享 Host 服务仍由官方客户端提供。发布
manifest 没有网络依赖，不需要种子缓存。WASM 图像编解码器是可移植资源，发行包
不含 .node、EXE、DLL、ELF 或 Mach-O。tgz 文件名含内容 SHA256，旁附 release-manifest。

`package-for-runtime.mjs` 仅用于开发期的联网薄包，不能当作离线发布包。

在官方 Harness 配套的终端中运行
`node harness/plugin/scripts/install.mjs /absolute/artifact/package-with-hash.tgz desktop`，
按官方提示重新启动。脚本调用官方plugin add，并明确启用profile内的学院bundle；
某些发布载体只安装本地tgz而不会自动启用，不能把安装成功等同于设置页已出现。
Web/CLI runtime验证把最后一个参数换成`web`。若终端命令不是`dsh`，用
`QICHENG_DSH_COMMAND`指定已安装的官方命令。

不要反复覆盖同版本、同路径的tgz：pnpm可能复用旧file包，即使传`--force`。
安装更新后应在插件详情核对实际resolved安装位置，并对`index.mjs`、
`cordis.patch.yml`、`official-adapter.mjs`与打包内容做SHA256核对。Host进程已加载
旧代码时还要按官方提示重启；旧Agent也可能保留旧preset revision。制品只保存在
仓库外artifact目录，不提交仓库。

不把 alpha 版本当作学员默认版本；任何其它客户端版本必须单独打包和实际验证。
学院不会自动更新或重新打包官方应用。

默认是本机直连。插件随Harness Host启动内置协调器，仅监听`127.0.0.1:8830`。
学员不需要填服务器地址、配对码或核对指纹。在学院Web点击连接这台电脑，按浏览器
需要允许访问本机网络，然后开始或续做。Host领取自己本机服务中的密文任务并进入
专用带教会话，Client用公开`uiWorkspace.openSession()`打开对应对话。

Web关闭后，本地仍会继续当前有效授权的任务并归档；再次打开学院Web可以取回
这台电脑保存的成果。退出Harness后本机接口停止；启动后从Web重新授权原run，
不会从旧密文静默恢复Key。模型原Key不经过云端学院任务服务，只有本机内存解密。

精确网页来源默认仅`https://learn.weavcloud.com`及开发端口8800/8765/8769/8820/8840的
`http://127.0.0.1`和`http://localhost`；没有通配符。维护者可用`allowedWebOrigins`
明确增加Origin。`localPort`默认8830，可显式配置测试端口；端口占用时设置页显示
错误，不探测、加入、停止或替换其它进程，也不悄悄换端口。公开HTTPS网页访问
loopback是否获浏览器允许，仍需实际浏览器验证，Node HTTP检查不能替代。

旧试点可明确设置`transport: remote`继续原地址/配对流程。默认local模式在
`stateRoot/local/identity`保存新设备身份，`stateRoot/local/server`保存本地任务与
归档，工作区使用原父目录下的`local/`。旧远程身份、run映射及作品不覆盖、不迁移。

## 凭据和自动归档

家庭回忆册课程独立声明图片 inputPolicy：最多12张JPEG/PNG/WebP，每张1MiB、
图片合计8MiB；Web先校正方向、缩小并移除EXIF，传入明确选定的JPEG副本。客户端
逐项验证安全相对路径、标准base64、MIME/扩展名/签名、SHA256，再以wx写到materials/，
不读取原照片目录，也不覆盖已有素材。photo-index.json保留原文件名及原/转换哈希与
本人确认的说明。旧网站课仍只接受文字资料，不因此自动开启图片输入。

本课的 academy_export_album{} 只把当前project/index.html导出到固定的
outputs/memory-album.pdf：独立Chrome/Edge使用临时全新profile，通过只提供这一份
HTML的loopback快照渲染。CSP禁止脚本、远程图片/字体、文件引用与请求，只允许内嵌
图片、样式及字体；浏览器代理只放行该临时端口。HTML可自由排版，导出不强制模板。
输出验证实际PDF签名、容量、HTML来源哈希；源文件导出期间改变则拒绝替换旧PDF。
PDF归档保留原bytes/hash；模型检查声明仍not_run，不能代替分页观察、手机分享与
本人验收。修改HTML后需要重新导出，旧归档版本仍可回看。

本课另有 academy_render_album({pages:[1],dpi:120})：固定读取当前运行的
outputs/memory-album.pdf，复用官方Host已有officeKit与attachments，把真正PDF页
渲染为模型收到的图像，并返回PDF哈希、pageCount、选中页和缺失字体。默认第1页，
每次最多3页，dpi72—144；单图4MP/最长边2400/2MiB、总图像6MiB，再取Host更严限制。
检查期间PDF改变则拒绝旧页图；超限可少选几页或用96dpi。引擎不可用时保留PDF并
如实说明，不安装新引擎、不新增Office整组工具，不把HTML打印布局截图冒充PDF页。
返回图像后仍由导师指出实际所见，手机与本人验收不由这个工具赋值。

照片、截图和PDF页在会话历史中累计超过路由的3幅图像/8MiB预算时，适配器保留
官方结构化IMAGE_OFFLOAD_REQUIRED及offloadImages计数，由Host现成的恢复器记录
image/offload并重试，较早图像变为带文件信息的占位；原文件、附件和历史不删除。
最新PDF页继续作为图像进入模型，需复看旧图时重新读取。执行记录保留真实offload
事件，不能把历史占位当成重新看过图片，也不通过取消视觉步骤掩盖容量问题。

租房课的 academy_annotate_room 只读本run的materials/或project/内JPEG、PNG、WebP，
验证真实签名及8MiB/16MP/长边6000限制，复用Host图像服务校正方向与去元数据，原件
不变。导师先read_image看图，再给1—8个0—1归一化标记与短图例；现有、建议、待量
明确区分。现有Chrome/Edge在独立临时profile离线渲染原实拍加标号，另存固定的
outputs/room-annotated.png、project/room-plan.html、evidence/room-annotations.json，
并经Host附件回传实际image。PNG最多4MiB，截图宽1200且高不超过2400；图片、标记与
哈希绑定，失败/取消时保留上一版成功文件。不联网取源图、不重绘或修改结构，不从
照片推算尺寸，不表示真实安装或按比例布置。商品URL只是本人可选的来源链接，工具
渲染不会访问它；具体尺寸、价格、数量与来源仍由导师和学员核对。

同一标记可选加 `productOverlay:{path,x,y,width,height,rotation}`，将当前工作区的实际
商品图拼贴到房间照片上。path仍限materials/或project/图片，需同标记productUrl关联
来源；最多4张，每张4MiB、商品原字节合计12MiB。x/y为房间图左上归一化坐标，宽高
0.01—1且初始框在图内，rotation默认0且限±30度；商品图按原比例contain显示，PNG
透明背景保留，旋转边缘裁在房间图内，标号在商品图上层。输出文件和实际图像返回方式
不变；证据增加各商品asset路径、真实MIME、原/渲染哈希和几何，提交前复查源图及商品
图均未变化。图上标“商品图拼贴 · 位置与比例为示意，尺寸待实测”，不推定实物能放下。
未提供productOverlay时仍生成原有编号图；任一商品图失败不覆盖上次成功输出。

设备 RSA3072 私钥、设备 token 与 run/session 映射保存在独立目录：POSIX系统要求
0700目录、0600文件，Windows沿用当前用户目录权限。上游模型配置仅在 Host 内存中。
它不进入普通 Models/Credentials、提示词、
日志或作品。共享 provider ID 可能在列表中可见；未授权会话、未知 purpose、其它
模型及缺少本课真实 instruction/hash 的请求仍会被实际拒绝。

会话 idle 只触发文件同步，不表示验收通过。只有 project/outputs/evidence 的课程
白名单普通文件可上传；符号链接、上级路径、敏感文件和已知原始模型 Key 被拒绝。
模型写的 checks.json 是声明，没有独立程序证据时统一为 not_run；Web 显示待验收。
该机制不依赖模型主动调用 MCP，`academy_sync` 仅提供即时归档入口。

默认课程使用原生文件/命令工具和实验 Playwright MCP browser provider。插件自动
查找本机已安装的Chrome、Edge或Chromium程序，再交给官方provider以isolated模式
启动独立浏览器；不读取或附着用户正在使用的浏览器登录态，也不修改全局环境。
找不到支持的浏览器时准确提示先安装支持浏览器或由维护者使用官方安装方法，
保留文件，浏览器检查仍未执行。维护者仍可用`QICHENG_BROWSER_EXECUTABLE`明确指定
程序；学员正常使用不需要手填该变量。

学院preset为保守32k上下文显式配置官方自动压缩：headroom4096、保留4096、摘要
上限2048、阈值0.7，并启用官方长工具结果pruner。默认65536headroom不适合32k
route；配置合法不等于已压缩，验证要看到真实compaction事件和后续请求继续。
课程原始instruction/hash作为system段保留，学员目标作为明确资料每次恢复重注入。

## 当前验证边界

核心测试真实运行 HTTPS/loopback HTTP、RSA/AES、磁盘权限和文件字节；其中
launchSession 回调明确是协议 fixture。另需真实官方 DSH runtime、Client 导航和
浏览器工具验证；不能把 fake context 测试称为端到端通过。

可提交的核心检查为 `node --test tests/harness-plugin-core.test.mjs tests/harness-plugin-local.test.mjs`。另一个可选
检查 `tests/harness-plugin-runtime.test.mjs` 会真正安装本bundle、启动官方DSH Host、
调用官方文件工具及Playwright浏览器、把截图图像发送到本地合成模型HTTP端点，
默认测试内置本机服务，无独立外部协调器，验证同grant同session第二版自动归档、
Host退出后本地端口关闭、重启后Web取回旧成果、新grant恢复原会话，并确认普通
会话不能借用本次Key。模型决策明确为SSE fixture，
不把它称为真实模型教学质量；不运行对外部署。示例（所有路径由调用者提供）：

```sh
QICHENG_DSH_RUNTIME=/absolute/official-npm-runtime \
QICHENG_DSH_NODE=/absolute/standard-node \
QICHENG_DSH_PACKAGE=/absolute/offline-package-with-hash.tgz \
QICHENG_DSH_COLD_INSTALL=1 \
QICHENG_DSH_INSTALL_CLI=/absolute/installed-app-official-dsh \
  /absolute/standard-node --test tests/harness-plugin-runtime.test.mjs
```

`QICHENG_DSH_RUNTIME` 是已安装官方`@deepseek-ai/dsh`的独立目录。上述冷安装模式
使用新建空 DSH_HOME、空 pnpm store/cache，并把 registry 指向不可达本机端口9，
强制 offline/ignore-scripts/不自动安装 peers。安装后逐一核对实际文件 SHA256，才
启动官方 Host 做文件、浏览器截图/点击、图像请求、两版归档、重启和授权隔离验证。
不指定 `QICHENG_DSH_PACKAGE` 时仅运行开发薄包测试，不是离线闭包证据。所有临时
目录在结束后清理，不会用热缓存冒充离线安装。
不设置浏览器环境变量时，检查会使用同一自动发现路径；需要指定测试浏览器时可
明确传入`QICHENG_BROWSER_EXECUTABLE`。路径发现的Windows/Linux fixture不替代这些
平台上的完整原生运行验证。
不要用带额外库校验限制的应用内嵌Node冒充标准Node；2026-12-05实际验证中
ChatGPT.app内嵌Node因macOS不同Team ID拒载官方DSH native addon，标准官方Node
24.22.3可运行。检查依赖由外部提供，不把整套runtime下载到仓库。

Stock Desktop 无全局 Key 时仍需在 Welcome 点 Add API Key → Set up later，
不必再填第二份模型 Key。发布包不包含源码欢迎页补丁，不宣称免点击或浏览器
deep-link 已验证。模型速度、
费用及用户真实交付效果也不从协议或合成模型测试推断。
# 闲鱼实战开发候选

0.4.0新增`xianyu-idle-listing`与`qicheng-academy-visible`组合。仅此课启动官方隔离可见浏览器，让本人扫码后在同一活跃会话继续AI上传、填写和刊登；不导入原浏览器cookies，重启可能需重新登录。原三课继续使用原无界面组合和原课程定义。Web模型授权仍锁定本run/session/指令；换组合不能借用其它会话Key。模拟商品不会发到真实闲鱼，运行证据范围见`docs/harness-xianyu-listing.md`。当前候选未上线。

2026-12-09更新：租房`2026-12-09.2`也使用可见隔离组合，先由AI关闭普通遮挡，必要登录/验证码才ask等待同窗口协助。模型默认262144上下文、8192输出，可共用同一Web接口/Key配置Luna带教与Terra浏览/看图步骤；compaction回带教模型。实际远端派发记录在执行器生成的modelRequests，逻辑会话仍显示带教模型。配置不会自动证明服务商完整长窗能力，短请求和模拟Host验证范围单列；真实平台登录后续查仍待协助。详见仓库`docs/harness-models.md`。0.4.0尚未上线。
