# 学院插件 0.2.1：Windows 重启连接与成果下载修复

适配官方 DeepSeek Harness `0.2.2-rc.5`。学院插件从0.2.0升级到0.2.1，官网仍使用同一Origin与浏览器学习存储。

## 问题与修复

Windows首次连接可能成功并创建实战工作区，随后重启或重载插件时，设置页显示“设备状态文件必须是0600普通文件”，Web请求8830端口得到ERR_CONNECTION_REFUSED。Windows Node把可写文件的权限报告为0666，旧版把它当成POSIX权限错误，在监听端口之前拒绝载入原身份。

0.2.1仅在支持POSIX权限的系统执行0600权限位校验。Windows仍检查普通文件、符号链接与身份完整性，不删除或重建身份、会话映射、学习记录或作品。它不要求修改用户的默认模型或cordis.patch.yml。

原生Windows验证随后发现成果下载使用的两种路径解析实现可能分别返回短目录名与完整目录名。归档根目录统一使用原生解析，与下载时的解析一致；保留目录范围、精确路径与符号链接拒绝检查。

Web无法从浏览器不透明的fetch异常精确判断连接拒绝或权限拒绝，因此提示先查看客户端“设置 → 启程学院”的真实启动状态，再按需处理浏览器本地网络权限。连接失败不清空输入、模型配置或原学习记录。

## 升级

从[官网原下载页](https://learn.weavcloud.com/downloads/)下载0.2.1完整ZIP，完全退出Harness（Windows包括托盘），解压到新文件夹并运行Install.cmd。重新打开后确认“设置 → 启程学院”显示连接已启动，再回原Web课程连接与续做。无需卸载Harness、删除配置或重新创建实战工作区。

## 固定制品

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `qicheng-harness-academy-0.2.1-dsh-0.2.2-rc.5-offline.zip` | 4377615 | `91ddd5b2dd74d3548d42c21b89f57c304c9b9bd4a01a62b8042cb0442a1baea7` |
| `qicheng-dsh-academy-0.2.1-dsh-0.2.2-rc.5-offline-b5fb004c65cd.tgz` | 4345694 | `b5fb004c65cde8def1e402920a0203c4888840959476b5f09c8c31ff7ef1943f` |

归档Release为`harness-academy-v0.2.1`。Pages从该Release取得同一ZIP，按大小和SHA-256核验后发布到本站/downloads/，学员下载不依赖GitHub连通性。插件包含完整依赖，无需安装Node或联网补包。

## 实际验证与边界

- [旧代码原生Windows复现](https://github.com/kongsiyu/qicheng-agent-academy/actions/runs/47615307441)：首次启动成功，重启读取身份时被0600检查拒绝，实际报告权限0666。
- [修复后原生Windows验证](https://github.com/kongsiyu/qicheng-agent-academy/actions/runs/47615753948)：CMD入口4项、自定义安装目录9项、本地桥6项通过；1项仅适用于POSIX的检查明确跳过。本地桥真实监听、bootstrap、关闭重启、原设备/桥ID、身份文件原字节、会话映射、归档下载原字节及junction拒绝均经过实际检查。日志同时确认旧/原生根目录拼写不同。
- 本地常规测试350项通过、13项需要专用环境的检查跳过；10组DOM/IndexedDB流程全部通过。
- 最终0.2.1离线TGZ通过macOS官方客户端CLI的空home、空store、空cache、不可达registry安装，238个实际安装文件逐一校验。真实Host执行文件工具、浏览器打开/截图/点击、图像输入、两版归档、重启读取与同会话重新授权均通过；模型是明确标记的本地合成SSE fixture，不能当作真实模型教学质量验收。
- 本次额外的双击安装器隔离演练被正在运行的官方客户端正常拦下，未改变用户profile；不将其记为本次通过。安装器逻辑未变，包内清单与启动器字节检查通过。

Windows验证使用GitHub托管的原生Windows runner，不能当作Win10/Win11官方GUI及完整课程逐台验收。完整桌面与浏览器验证平台仍为macOS Apple Silicon，Linux不作已验证承诺。

## 安装修订2：中文输出与明确升级

插件TGZ继续使用上表的b5fb版本，仅替换公开安装入口、安装逻辑与说明。新ZIP为`qicheng-harness-academy-0.2.1-dsh-0.2.2-rc.5-offline-r2.zip`，4381029字节，SHA-256为`be22fdd48dca37406576db99e8ee2394fdf624e16c194fc1a65023e31650357a`，发布在`harness-academy-v0.2.1-r2`。下载页使用新的ZIP路径和脚本版本，避免旧缓存。

Windows安装到自定义目录时，PowerShell5.1会把安装器的UTF-8输出按控制台的GBK解码，产生中文乱码。调用官方运行时前明确使用UTF-8，调用结束后在finally中恢复原编码；保持入口ASCII/CRLF，不修改系统区域设置或执行策略。用户贴出的乱码其实是安装成功和配置备份路径，不能仅凭乱码判定安装失败。

安装器现在读取已有学院模块的版本，区分首次安装、升级、同版本重新安装和缺失模块修复。成功信息与事务记录包含旧→新版本及安装工具修订2。已安装更高版本时，旧包在备份／解包前拒绝降级。升级继续采用离线暂存、仅提升学院模块、配置备份和提交失败恢复，不清理模型配置、设备身份、实战文件或其他插件。

[原生Windows旧版编码复现](https://github.com/kongsiyu/qicheng-agent-academy/actions/runs/47617114312)中，默认目录入口通过，自定义目录的PowerShell调用损坏中文输出。[修复后原生Windows检查](https://github.com/kongsiyu/qicheng-agent-academy/actions/runs/47617228927)全部通过：默认与注册表发现入口各检查中文、Unicode备份路径、原参数与退出码；测试明确强制GBK初始编码，并捕获进入输出界面的真实Unicode文本，防止错误编码往返后原始字节看似正确。

同一原生检查还执行5项真实安装器文件事务测试：0.2.0→0.2.1升级、重复安装、缺失模块修复、较新版本保护、暂存失败及提交回滚重试；按原字节核对旧模块备份、设备身份、成果索引、作品、模型配置、cordis patch、其他插件与锁文件。这里仅官方CLI的解包步骤是明确的测试替身，不能声称Windows官方客户端GUI已完成升级验收。当前插件原生重启与成果下载回归仍通过。

额外尝试用独立npm版官方CLI做desktop升级，被官方“desktop profile由Electron管理”的边界正常拒绝，未更改用户配置，不计为通过。
