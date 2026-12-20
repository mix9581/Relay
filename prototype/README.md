# 帮我办 · Say Go

到电子发票页，点一次「帮我办」。助手按当前账期补空，最后一步留给本人确认。

[访问官网](https://aicxa4ed-saygo.web.atomhouse.cn/) · [模拟开票与企业同屏](https://aicxa4ed-saygo.web.atomhouse.cn/demo.html#stage) · [转人工体验](https://aicxa4ed-saygo.web.atomhouse.cn/demo.html#support) · [企业看板](https://aicxa4ed-saygo.web.atomhouse.cn/insights.html)

## 本机打开

下载仓库并解压，保留整个 `prototype` 目录。双击 [public/index.html](public/index.html) 打开首页，或双击 [路演同屏.html](路演同屏.html) 进入营业厅。使用 Chrome 桌面版，窗口宽度建议至少 1280 像素。需要在两个标签页联动时，在仓库根目录启动同源静态服务。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory prototype/public
```

打开 [本机演示](http://127.0.0.1:8080/demo.html#stage)。静态网站无需安装插件，无需登录或 API 密钥。

## 现场怎么试

1. 进入「电子发票」，点进税号栏并停留 8 秒。右侧会提示可能遇到了困难。
2. 点击左侧「帮我办」，检查抬头、税号和邮箱。预填时看板显示待本人确认。
3. 点击「确认模拟开票」，对照操作轨迹与模拟回执。改看套餐余量，再放大助手并点「探索当前流程」，检查当前目标是否已切换。
4. 在「在线客服」试一键转人工，观察三次请求、转接链接、排队和接入。咨询草稿由本人确认发送。
5. 在企业看板点「导入数据」，选择「插件 · 企业分析」的示例，可以检查登录受阻、预填和核实查询等不同结果。

## 演示边界

晴海通信是虚构营业厅。静态版只做本地模拟，不接入真实账号，不发送短信、开票、下单或联系真人。请勿填写真实身份或账单资料。页面里的模型选项用于预览，不需要输入真实密钥。企业看板会区分模拟旅程、当次演示及主动导入的本机报告。

[公开插件 0.7.0](../releases/Relay-Chrome-0.7.0.zip) 仍沿用 Relay 的安装名和界面。网页里的新浮签及对话卡用于体验设计，不代表公开安装包具备相同功能。

## 文件位置

- [首页](public/index.html) 使用 [纸飞机动画](public/flight.js) 和 [助手交互](public/assistant.js)。
- [模拟营业厅](public/demo.html) 包含[业务操作](public/demo.js)、[浮签](public/rail.js)、[资料](public/profile.js)和[对话](public/talk.js)。
- [企业数据看板](public/insights.html) 是可独立打开的构建产物，通过[现场联动脚本](public/live.js)接收这次模拟的步骤事件。
- [品牌与原型](public/lab.html) 和 [第三方声明](public/notices.txt) 随静态版一起提供。

团队作品参加 BayHack 2026 大湾区黑客松 · 产业协作 · 软件赛道。

## 复测这次办理的范围

在发票页试「只填邮箱」。中途停止再继续也只补邮箱。「税号我来填」会暂停。选另一个月份，检查抬头、邮箱以及右侧 AI 步数都没有沿用上一张发票。去报销页试「汇总 10 月报销单」，只有 10 月会被勾选。

要运行[浏览器回归测试](test/live-flow.mjs)，请准备 Node.js 22.15 以上版本和桌面版 Google Chrome。在仓库根目录运行以下命令。测试使用临时浏览器、虚构信息和模拟模型请求，不使用日常浏览器资料。

```sh
cd prototype
npm ci --ignore-scripts
npm test
```
