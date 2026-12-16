# dsh-wallpaper-player 中文使用说明

[English](README.md) | 简体中文

`dsh-wallpaper-player` 是一个 DeepSeek Harness（DSH）插件：它读取本机 Wallpaper Engine
的壁纸库，在 DSH 的设置页里提供播放列表和播放器，用浏览器原生 `<video>` 播放视频壁纸。
场景、网页和图片壁纸只显示预览图，不启动 Wallpaper Engine。

## 功能

- 自动发现 Wallpaper Engine（Steam App ID `431960`）：包括程序自带项目、「我的项目」以及已订阅的创意工坊内容。
- 在「设置 → 壁纸播放器」中显示壁纸库、16:9 播放器和播放列表。
- 播放器支持播放/暂停、上一张/下一张、点击或拖动进度条、音量、静音、倍速、循环、随机和全屏。
- 按标题搜索，并按「全部 / 视频 / 场景 / 网页 / 图片」筛选。
- 在本机保存上次播放的壁纸以及音量、静音、循环、随机、倍速偏好。
- 支持键盘快捷键，并跟随 DSH 的深浅主题。

## 环境要求

- Windows 上的 DeepSeek Harness。
- 本机通过 Steam 安装了 Wallpaper Engine，并至少有一个带 `project.json` 的壁纸项目或创意工坊订阅。
- 视频能否播放取决于 DSH 内置 Chromium 的解码能力；常见的 H.264 MP4 通常可以直接播放，VP9/WebM 等格式取决于运行环境。

## 安装

1. 打开 DSH 的插件市场，搜索 `dsh-wallpaper-player` 并安装。
2. 或者在 DSH 的插件管理界面中，把本仓库作为本地插件包安装：
   <https://github.com/yangyangxia2-lab/dsh-wallpaper-player>
3. 安装完成后打开 **设置 → 壁纸播放器**。如果刚替换过插件文件，请重启 DSH。

## 使用方法

1. **打开页面**：进入 DSH 设置，在左侧选择「壁纸播放器」。首次打开会自动扫描本机壁纸库。
2. **查找壁纸**：在顶部搜索框输入标题关键词，或点击「全部 / 视频 / 场景 / 网页 / 图片」筛选。
3. **开始播放**：点击播放列表或卡片中的视频壁纸即可播放。场景、网页和图片壁纸会显示内置预览图。
4. **定位进度**：点击底部进度条可直接跳转；按住圆点左右拖动可连续定位，松手后从该位置继续播放。
5. **其他控制**：底部控制条提供上一张、下一张、播放/暂停、循环、随机、倍速、音量、静音和全屏。
   - 倍速按钮会在 `0.5× / 0.75× / 1× / 1.25× / 1.5× / 2×` 之间循环切换。
   - 双击正在播放的视频也可以进入或退出全屏。
6. **刷新壁纸库**：在 Steam 新订阅壁纸或新增本地项目后，点击右上角「刷新」重新扫描。

### 键盘快捷键

焦点不在搜索框、滑块等输入控件中时，可以使用：

| 按键 | 作用 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 后退 / 前进 5 秒 |
| `↑` / `↓` | 音量加 / 减 5% |
| `M` | 静音 / 取消静音 |
| `F` | 进入 / 退出全屏 |
| `N` / `P` | 下一张 / 上一张 |

## 壁纸没有显示或显示不全

- 点击右上角「刷新」重新扫描。
- 确认 Wallpaper Engine 已通过 Steam 安装；插件会尝试从 Windows 注册表、常见 Steam 安装目录以及 `libraryfolders.vdf` 中查找 Steam 库。
- 创意工坊壁纸通常位于：
  `<Steam 库>\steamapps\workshop\content\431960\<创意工坊 ID>`
- 确认项目目录中有 `project.json`，并且视频文件确实存在。
- 若 Steam / Wallpaper Engine 安装在非标准位置，可以使用下面的配置覆盖。

## 配置（可选）

插件 host 端接受以下配置，用于指定非标准安装位置：

```yaml
- id: wallpaper-player
  name: dsh-wallpaper-player
  config:
    installDir: 'D:\Steam\steamapps\common\wallpaper_engine'
    libraryDirs: ['D:\OtherLibrary\steamapps\workshop\content\431960']
```

也可通过环境变量提供线索：`DSH_WALLPAPER_ENGINE_DIR`、`WALLPAPER_ENGINE_DIR` 或
`STEAM_PATH`。环境变量可指向 Steam 目录、Wallpaper Engine 安装目录、创意工坊的
`431960` 目录，或一个带 `project.json` 的壁纸项目目录。

## 数据与隐私

- 插件只读取本机 Wallpaper Engine / Steam 的壁纸项目，并显示在 DSH 内；不会上传壁纸或个人信息。
- 播放偏好保存在当前 DSH Web 客户端所在环境的 `localStorage` 中，键名为 `dsh.wallpaper-player.prefs`。
- 壁纸列表、预览图与媒体路由向 DSH Web 注册时声明 `auth: 'required'`，并且只允许经 DSH 认证的 owner 访问；匿名请求、普通连接和非 owner Peer 都会在读取壁纸库或文件之前被拒绝。
- 访问检查兼容新旧 DSH 宿主：新版使用 WebServer 传入的已认证 `Peer`；旧版使用 `Connection.requestRejection`，或者在具备 `Connection.admit` 时核验其返回的 Peer。缺少可用的身份核验能力时按失败关闭处理（返回 503），不会退化为公开访问。
- 为了让视频进度条在 DSH 桌面端可真正跳转，首次通过认证加载壁纸库后，插件会启动一个仅监听 `127.0.0.1` 随机端口的私有媒体流。地址带每次启用时随机生成的令牌，只提供目录中已知 id 的 `GET` / `HEAD` 媒体请求并保留 `Content-Length` 与 `Range` 语义；插件卸载时关闭，不暴露壁纸列表、预览路由或任意文件路径。无法启动时回退到同源媒体路由。
- 本插件不会启动 Wallpaper Engine 进程，也不会修改 Windows 桌面壁纸。

## 限制

- 场景（scene）与网页（web）壁纸依赖 Wallpaper Engine 的实时渲染，本插件只显示预览图，无法播放其动态效果。
- 浏览器无法解码的视频格式会显示不支持提示；可以尝试先在壁纸项目中准备 H.264 MP4 版本。

## HTTP 接口（开发者）

壁纸列表和预览接口为同源、只读，并要求已认证的 DSH owner 身份；未认证时返回 `401`、非 owner 时返回 `403`、无法完成身份核验时返回 `503`：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/wallpaper-player/library` | 壁纸列表 JSON；`?refresh=1` 强制重扫，`?q=` / `?kind=` 过滤 |
| GET / HEAD | `/wallpaper-player/preview/:id` | 项目预览图（ETag / 304） |
| GET / HEAD | `/wallpaper-player/media/:id` | 视频或图片流，支持 `Range`（206 / 416） |

`id` 是扫描时生成的摘要，客户端无法用它请求任意文件路径。权限检查发生在路由分发和文件系统读取之前，拒绝请求时不会扫描壁纸库。

媒体请求优先使用上述私有回环流，以保留浏览器拖动进度所需的 `Content-Length` 与 `Range` 语义。该监听器只绑定 `127.0.0.1` 的随机端口，路径包含随机令牌，只接受 `GET` / `HEAD` 且只能读取目录内已知 id；插件卸载时关闭。无法启动时回退到同源 `/wallpaper-player/media/:id`。

## 许可证

[MIT](LICENSE)
