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
