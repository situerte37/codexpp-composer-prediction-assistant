# 来源和适用范围

输入框预测助手由 [situerte37](https://github.com/situerte37) 独立维护。它是供用户自行安装的社区扩展，与 OpenAI、Codex++ 项目及下列参考项目没有隶属、认证或背书关系

## 本版的实现与边界

- 2.0.0 重新实现编辑器及会话定位、启动与卸载、手动生成及取消、输入框状态读取、刷新图形和加密存储。随包提供可读的扩展源码，软件使用[非商业软件许可](LICENSE)
- [Codex++](https://github.com/BigPizzaV3/CodexPlusPlus) 由 BigPizzaV3 等维护，采用 [AGPL-3.0-only](https://github.com/BigPizzaV3/CodexPlusPlus/blob/v2.9.27/LICENSE)。本项目按照其[扩展接口文档](https://github.com/BigPizzaV3/CodexPlusPlus/blob/v2.9.27/EXTENSIONS.md)提供加载入口和开关适配。用户自行安装宿主。本包不分发宿主、其运行器或原生预测模块，也不修改其许可
- 后台适配本机 Codex++ 2.9.27 的设置文件格式，独立读出官方直登与预测开关状态，仅返回两个布尔值。设置结构和桌面应用均可能随版本变化
- 扩展依赖用户本机 Codex 的编辑器和会话接口。为兼容客户端而使用的接口名、选择器、事件名和模块标识不表示对上游软件、品牌或资源主张权利。浏览器提供 Web Crypto 与 IndexedDB，后台只使用 Node.js 内置模块
- [Prompt Optimizer](https://github.com/linshenkx/prompt-optimizer) 与 [LangGPT](https://github.com/langgptai/LangGPT) 提供了提示词组织思路。本包未附带它们的模板或程序。仅[独立演示文字](examples/prompt-examples.md)使用[示例许可](DATA-LICENSE)

## 历史版本

曾发布的 1.9.0 包含经改编的 Codex++ 组件，原署名包括 BigPizzaV3 和 [@Meteora1015](https://github.com/BigPizzaV3/CodexPlusPlus/pull/3987)。本版未附带该版本。旧版依其原有许可使用，当前条款不追溯适用
