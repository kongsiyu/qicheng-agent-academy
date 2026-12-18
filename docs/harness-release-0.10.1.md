# 学院插件 0.10.1：适配 Harness 0.3.0-rc.4

官方在2026-12-17发布了 [Harness 0.3.0-rc.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.4)。旧学院插件及离线安装器精确要求0.2.2-rc.5，因此会在新版客户端中提示不适配。

0.10.1将插件、宿主依赖、离线构建、安装器、更新入口及下载清单统一到0.3.0-rc.4。Cordis使用~4.2.1，Schemastery使用~3.20.1，私有Pi AI依赖固定为1.9.0。宿主根上下文改用官方`Context.root`符号访问，避免新版Cordis将`ctx.root`当作未注入服务而阻止启动。官方preset/group和浏览器provider配置已核对，继续使用现有格式。

安装器仍检查精确版本、SHA256与离线包身份；没有跳过官方兼容检查。旧0.2.2-rc.5、其他RC和未验证的0.3.0正式版均不会被当作本包适用版本。下载脚本、课程更新链接和主界面资源版本一并更新，避免缓存中的旧脚本拒绝新清单。

## 安装

彻底退出Harness，完整解压0.10.1离线ZIP，在Mac运行`Install.command`，Windows运行`Install.cmd`，成功后重新打开Harness。由0.2.2-rc.5升级官方客户端后需要手动安装一次完整包：旧插件可能已经无法加载，不能依靠它自动更新。设备身份、学习记录和作品沿用原目录。

## 验证范围

2026-12-18在macOS ARM的隔离环境使用官方0.3.0-rc.4 CLI/web Host验证，未使用个人`.dsh`数据或真实付费模型：

- 空Home、缓存与Store，禁止注册表联网，实际安装离线包并核对全部安装文件。
- 真实宿主、文件工具、独立Chrome和截图；合成本地模型收到实际图像，两次成果归档和同Session续授权成功。
- 官方原生技能注册表、原版OPC技能及引用加载、其他课程Session隔离。
- 原生客户端更新通道在课程桥端口冲突时仍可工作；无Cookie或不匹配版本的安装请求被拒绝。
- 实际官方PiAiAdapter发出思考参数；四图超过预算时在HTTP前触发图像卸载恢复，保留单图1MiB预算。
- 全量单元检查508项通过、28项环境相关检查跳过；17组页面DOM流程通过，下载页另覆盖26个HTTP/DOM场景。最终包的12项宿主、技能与适配器检查全部通过，本站发布暂存的大小和SHA256校验通过。

这些检查没有覆盖新版正式Desktop GUI、Windows完整客户端流程或真实模型带教质量；历史Windows安装器和本机连接回归不替代本次新版验收。

## 制品

| 文件 | 字节 | SHA256 |
| --- | ---: | --- |
| `qicheng-harness-academy-0.10.1-dsh-0.3.0-rc.4-offline.zip` | 4536767 | `0b2005adf2bfdab259bd23e655dd9a26cd8f23f7e68e0080018f6e2c624495ee` |
| `qicheng-dsh-academy-0.10.1-dsh-0.3.0-rc.4-offline-b93a6d926eea.tgz` | 4500612 | `b93a6d926eea854d15b8f0f70c1ea019f4b9cd410777442d53b63b10dd5b7678` |

本版从官网当前主线构建，仅发布Harness RC4适配。制品和下载清单已完成大小与SHA256校验；发布顺序为先提供GitHub Release中的精确ZIP，再部署本站。
