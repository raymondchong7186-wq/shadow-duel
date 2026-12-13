# 免费云端上传部署指南（Render.com 免费版 · 无需信用卡）

> [!IMPORTANT]
> Hugging Face Spaces 的 Docker / Gradio 现已调整为付费（PRO）才能创建，免费版仅支持纯静态网页（无法运行联机房间后端）。请直接使用下面的 **Render.com 免费方案**（支持 Python + WebSocket + 自动 HTTPS，无需绑定信用卡）。

---

## 第一步：把项目上传到 GitHub

1. 打开 [github.com](https://github.com) 并登录你的账号，点击右上角 **`+`** → **New repository**。
2. Repository name 填 `shadow-duel`，选择 **Public** 或 **Private** 均可，点击 **Create repository**。
3. 上传文件夹 `C:\Users\raymo\.gemini\antigravity\scratch\shadow-duel` 里的所有内容：
   - **网页上传方式**：在新仓库页面点击 **uploading an existing file**，打开 `shadow-duel` 文件夹，**全选里面的所有文件和文件夹**（包含 `server.py`、`engine.py`、`requirements.txt`、`render.yaml`、`public`、`shared`、`scripts`、`tests`）一起拖进浏览器框中，等待上传完毕后点击绿色 **Commit changes**。
   - **Git 命令行方式**：在 `shadow-duel` 目录下运行 `git init`、`git add .`、`git commit -m "init"` 后关联仓库推送即可。

---

## 第二步：免费部署到 Render.com

1. 打开 [dashboard.render.com](https://dashboard.render.com/)，点击 **GitHub** 图标一键授权登录（不需要填写银行卡/信用卡）。
2. 登录后点击右上角 **New +** → **Web Service**。
3. 在列表中找到你刚才建的 `shadow-duel` 仓库，点击右侧 **Connect**。
4. 填写/确认以下 4 项配置：
   - **Language / Runtime**：选 `Python 3`
   - **Build Command**：`pip install -r requirements.txt`
   - **Start Command**：`python server.py --port $PORT`
   - **Instance Type**：往下拉，选中最上面的 **Free ($0 / month)**
5. 点击底部的 **Create Web Service**，等待约 1~2 分钟构建日志显示 `影界决斗 (Shadow Duel) 联机服务器已启动!` 及 `Your service is live`。

---

## 第三步：扫码或发链接开玩

1. 部署成功后，Render 页面左上方会出现一个永久 HTTPS 网址，例如：
   `https://shadow-duel-xxxx.onrender.com`
2. 把这个网址直接发给朋友或同学：
   - 手机扫码/打开后，输入同一个房间号（例如 `6688`）即可跨地域用 4G/5G/Wi-Fi 一起对战；
   - 苹果 iPhone 用 Safari 打开后点底部分享 →「添加到主屏幕」，就能以真全屏独立 App 模式游玩。
3. **休眠说明**：Render 免费版如果连续 15 分钟没有任何人访问会自动休眠；下次第一位同学点开网址时，等待大约 **30~50 秒**页面就会自动唤醒恢复，之后开打全程流畅。
