# 启程学院 DSH bundle（0.2.1 离线发布）

本包安装到真实 DeepSeek Harness 的 profile。它不是 SDK 客户端，也不另造 Agent
循环。模型、工具和会话由匹配版本的官方 DSH 执行；公开的 PiAiAdapter 负责
模型协议、工具调用、流式结果和用量。本包在其前面校验本次 run/session/purpose。

## 构建和安装

发布版本固定为官方 `0.2.2-rc.5`，学员优先使用下载页的离线 ZIP，解压后运行对应
系统的安装入口。安装器只调用已安装客户端的官方 CLI，并启用学院 bundle，不修改
应用签名或写入全局模型 Key。目前完整实际验证仅覆盖 macOS ARM。Windows安装入口、
自定义目录发现、本机服务首次启动／重启和成果下载均已通过原生Windows回归，
不代表正式客户端GUI或课程全流程验收。Windows/Linux不标记为完整已验证平台。
需要已安装受支持的 Chrome、Edge 或 Chromium；包内不含浏览器。

从旧版升级：彻底退出Harness，解压0.2.1新包到新目录，运行对应安装入口后重新打开。
不要删除旧profile、学院设备身份、实战映射或作品；升级只替换学院模块及必要配置。
在客户端“设置 → 启程学院”确认连接已启动，再从原Web站点连接与续做。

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

精确网页来源默认仅`https://learn.weavcloud.com`及开发端口8800/8765/8769/8820的
`http://127.0.0.1`和`http://localhost`；没有通配符。维护者可用`allowedWebOrigins`
明确增加Origin。`localPort`默认8830，可显式配置测试端口；端口占用时设置页显示
错误，不探测、加入、停止或替换其它进程，也不悄悄换端口。公开HTTPS网页访问
loopback是否获浏览器允许，仍需实际浏览器验证，Node HTTP检查不能替代。

旧试点可明确设置`transport: remote`继续原地址/配对流程。默认local模式在
`stateRoot/local/identity`保存新设备身份，`stateRoot/local/server`保存本地任务与
归档，工作区使用原父目录下的`local/`。旧远程身份、run映射及作品不覆盖、不迁移。

## 凭据和自动归档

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
