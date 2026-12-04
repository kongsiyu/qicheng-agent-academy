# 浏览器 Python 执行组件

`workshop-python.js` 导出 `AcademyWorkshopPython`。它运行调用者提供的脚本与本次选中的文件，不调用模型、不使用 Codex 的本机 Python，也不自行决定何时执行。

```js
const result = await AcademyWorkshopPython.run({
  code: "from pathlib import Path\nPath('/output/result.md').write_text('# 实际输出')",
  inputs: [{id: 'source', name: 'orders.csv', bytes: fileArrayBuffer}],
  packages: ['pandas'],
  outputPaths: ['result.md']
}, {
  signal: controller.signal,
  timeoutMs: 30000,
  onEvent(event) { /* 显示 phase、resource 或 logs */ }
});
```

`inputs`、`packages` 和 `outputPaths` 可省略，缺省为空数组。脚本在 `/input` 目录开始，选中文件写到 `/input/文件名`，应将成果写入 `/output`。没有 `outputPaths` 时收集该目录中的普通文件；指定时只返回列出的相对路径。

每次执行的新命名空间显式设置 `__name__='__main__'` 与 `__file__='/input/__workshop__.py'`，支持标准 `if __name__ == '__main__': main()` 入口。这个执行文件名用于回溯及相对路径定位，不表示主站磁盘文件。指定输出不存在时，错误包含实际相对路径与 `/output` 路径，不把 Emscripten 错误对象显示成 `[object Object]`。

项目执行器会把选定的历史顶层产物按其原始 `generatedPath` 放入 `/input`，例如存储名 `reconciliation-v2.json` 仍可作为 `/input/reconciliation.json` 使用。回执同时保留实际资产名、ID、哈希和运行路径。不能同时选择同一路径的两个版本；嵌套产物仍按清单中实际 `runtimeName` 使用。上传原件的名称不变。目录参数需要脚本自行实现，不能把 ZIP 中的 `results/` 前缀误用为运行器输出根目录。

结果为 `{status, runId, runtimeVersion, stdout, stderr, files, durationMs, inputSummary}`。`status` 为 `ok`、`error`、`cancelled` 或 `timeout`，`files` 每项为 `{name, mime, bytes:ArrayBuffer}`。参数非法、浏览器缺少必要功能时抛出受控错误。Python 异常保留 traceback，失败不返回看似成功的部分输出。运行成功表示脚本执行与文件生成完成，不证明业务事实、公式口径或图表结论正确。

加载时限固定为 120 秒；执行默认 30 秒、调用者最多可指定 60 秒。停止或执行超时向隔离桥发送 `stop`，桥调用 `Worker.terminate()`，随后移除 iframe。每次运行使用新 Worker 和新 MEMFS，不沿用上一轮变量与文件；下载和项目保存由调用方负责。用户在聊天中授权分析已选文件后，执行器可直接调用，不额外要求固定的“点击运行”学习门槛。

输入最多 8 份，单份 8 MiB、合计 24 MiB；文件名不能重复或带目录。输出最多 8 份，单份 8 MiB、合计 24 MiB，不返回符号链接。stdout/stderr 在 Worker 内共享 64 KiB 字节预算，日志按短批次传回；这不是内存沙箱限额。运行参数的代码与输出路径均有长度和路径校验。

## 固定依赖与隔离

运行时固定为 Pyodide **314.0.8 / Python 3.14.2 / ABI 2026_0**。主页面只预取源码内固定 URL：Pyodide 核心资源及锁文件从 jsDelivr 获取，openpyxl 3.1.5 与 et_xmlfile 2.0.0 的纯 Python wheel 从固定 files.pythonhosted.org URL 获取。所有字节均通过固定 SHA-256 检查后才进入内存缓存；包依赖来自已经校验的锁文件。

允许的顶层包只有 `pandas`、`openpyxl` 和 `matplotlib`；依赖闭包去重加载。核心未压缩资源约 13.5 MB，数据与绘图包另加载，不加入整站首次离线预缓存。已验证字节只在本页内存缓存，刷新后可使用浏览器正常的固定 URL HTTP 缓存。组件加载阶段的网络请求不使用任何选中文件内容或文件名来构造 URL，也不读取主站模型配置。

运行框架为 `sandbox="allow-scripts"` 的 opaque iframe 与 Blob Worker，不开放 `allow-same-origin`。Worker 的 `fetch` 只从预取的内存资源映射返回 Response，iframe/Worker 的 CSP 拒绝网络连接；Pyodide 的 `js` 模块设置为空对象。没有浏览器磁盘挂载、同源存储访问或任意包安装接口。

这里依靠浏览器的 origin、Worker 与 CSP 边界，不宣称对任意恶意 Python 或浏览器漏洞提供绝对沙盒保证。正常 `from js import self` 不会从这个空的 `js` 命名空间取得 Worker global；即使其它互操作路径触达 Worker 能力，也没有主页面 DOM、`localStorage` 或模型配置消息。`XMLHttpRequest` 等不同网络入口不能仅靠覆盖 `fetch` 防护，仍须由隔离环境继承的 `connect-src 'none'` 拒绝连接。代码会使用真实计算资源，执行时限与终止不是独立进程的硬内存限额。

Pyodide 当前官方示例使用 module Worker。原生测试中，opaque iframe 的 module Blob Worker 在入口处报错，classic Worker 内动态导入 Blob 模块也未完成。因此本组件使用 classic Blob bootstrap，将已校验哈希的固定 loader/asm 源码做有次数断言的轻量适配：loader 的唯一导出改为返回 API，asm 三处 `import.meta.url` 改为固定虚拟地址，唯一默认导出改为返回工厂，再由隔离 Worker 内的 `Function` 编译。这个适配只处理固定可信运行时，绝不用于模型或用户提供的 JavaScript，不使用 CDN `importScripts()` 或动态模块网络加载。

加载适配明确传 `indexURL`、`stdLibURL`、`lockFileContents` 及源码中支持的 `createPyodideModule` 工厂；最后一项没有列在当前公开 Config API 表中。因此升级运行时必须同时复测该适配、替换次数与所有固定哈希，不能直接把版本号替换为 `stable`。Emscripten 需要的 `unsafe-eval` 仅限这个不含主站配置的隔离上下文。加载会发回 `worker-start`、`bootstrap`、`loader`、`wasm`、`ready` 诊断阶段，便于区分下载、Worker入口和WebAssembly初始化。

此组件不提供本机系统命令、桌面 Excel 控制、任意网页浏览器自动化或服务端联网。openpyxl 可读写 XLSX，但不计算 Excel 公式；pandas 的类型与空值处理应由可见脚本明确指定。图表脚本应选择 `matplotlib.use('Agg')` 并把 PNG 保存到 `/output`。

## 验证入口

运行 `node --test tests/workshop-python.test.cjs` 检查固定资源来源、完整性拒绝、依赖闭包、选中文件传递、输出校验、取消、加载与执行时限、迟到结果隔离。该套使用受控浏览器桥与加载 fixture，不能证明真实 WebAssembly 已运行。

原生浏览器打开 `tests/integration/python-runtime-harness.html` 才会实际加载固定 Pyodide，并运行标准库 CSV/Decimal、pandas/openpyxl/PNG、异常与无限循环用例。harness 将可见脚本、真实日志、结果文件大小与下载链接显示在页面上；没有把本机 Python 的回核结果冒充产品运行结果。

2026-12-04 原生验证已实际跑通：标准库保留首编号 `0001`、金额 `0.30` 和一条未知，生成CSV及Markdown；三包执行生成4919字节XLSX与8084字节PNG，并实际下载；异常返回 `ValueError` traceback；无限循环在一秒执行预算后超时，也能手动取消。上述证明这些合成用例的运行与输出，不代表所有脚本、工作簿、浏览器或业务结论均已验证。

同日补测标准 main 入口，实际生成59字节 `main-entry.md`；故意请求不存在的 `reports/missing.csv`，得到带 `/output/reports/missing.csv` 与 errno 44 的明确失败，未返回成功文件。

官方资料：

- [Worker 启动](https://pyodide.org/en/stable/usage/webworker.html)
- [MEMFS 与文件读写](https://pyodide.org/en/stable/usage/file-system.html)
- [包加载](https://pyodide.org/en/stable/usage/loading-packages.html)
- [中断与 SharedArrayBuffer 的服务器要求](https://pyodide.org/en/stable/usage/keyboard-interrupts.html)
