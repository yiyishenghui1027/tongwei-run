# 佟巍跳跳龙

用照片中的笑脸制作的浏览器跑酷小游戏。纯 HTML、CSS 和 JavaScript，无需安装依赖。

## 游玩

- 空格 / ↑：开始、跳跃。按住跳得更高。
- ↓：按住下蹲，在空中可以快速落地。
- P：暂停 / 继续。
- 手机：点击场景或跳跃按钮，按住下蹲按钮躲避。
- 避开仙人掌和飞鸟，奔跑会逐渐加速，最高分保存在当前浏览器。
- 点击开始后循环播放《念佟师（2x）》。音乐会在结算和重试之间连续播放，在游戏暂停或页面切到后台时暂停。右上角可静音，游戏会记住你的选择。

## 本地运行

可以直接打开 `dist/index.html`，或启动静态服务器：

```sh
python3 -m http.server 4173 --directory dist
```

然后访问 http://localhost:4173 。页面使用系统字体，头像以小尺寸透明 PNG 内嵌在页面中，不依赖额外的图片网络请求。角色准备完成后才可开始，失败海报会在开局后延迟加载。

## GitHub Pages

仓库根目录包含 GitHub Actions 发布配置，推送至 `main` 后发布 `dist/`。在仓库 Settings → Pages 中将 Source 设为 GitHub Actions。

## 验证

```sh
node tests/physics.cjs
node tests/runtime.cjs
node --check dist/game.js
```

## 角色素材

`dist/assets/tongwei-head.png` 使用内置 imagegen 工具，根据用户提供的照片生成透明头部素材。素材用于本游戏；人物身体、障碍和场景由 Canvas 绘制。

素材提示词记录在 `ASSET-PROMPT.txt`。
