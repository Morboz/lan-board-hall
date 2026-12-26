# 雅集棋馆 · LAN Board Hall

零依赖、开箱即用的**局域网三合一精品棋室**。只需一台电脑启动服务，同一 Wi-Fi / 局域网下的 **Windows / macOS / iPhone / Android / iPad** 打开浏览器或扫码即可免安装联机对弈。

## 收录棋类

### 1. 琉璃星盘 · 中国跳棋 (`/checkers/`)
- 手作级 121 孔六角星盘（胡桃木琉璃 / 青玉白瓷 / 星夜鎏金 3 套主题）与 6 色透光琉璃珠
- 支持 **经典连跳** 与 **对称长跳** 两种规则，完整抛物线连跳动画与五声音阶音效
- 2 人联机自动 180° 正向视角、**盲算无提示开关**、请求悔棋、人机切磋与同屏双人

### 2. 云子弈星 · 五子棋与专业连珠 (`/gomoku/`)
- 本榧直木纹棋盘（本榧云子 / 墨玉青岚 / 紫檀鎏金 3 套主题）与真实云子/蛤碁石质感
- **从入门到专业 6 档完整规则体系**：
  - 入门 · 自由无禁手
  - 标准 · 精确五连
  - 进阶 · 有禁手连珠（三三 / 跳活三与递归假活三过滤 / 四四与一线双四 / 长连禁手，五连优先；支持软禁与走禁判负）
  - 专业 · 三手可交换（Swap1 + 26 种标准连珠开局自动识别）
  - 大师 · 五手两打 / 五手三打（RIF 竞赛制）
  - 国际 · Swap2 无禁手世锦赛开局
- 支持 3 档 AI、手数显示、禁手标注开关、手机防误触二次确认落子与终局逐步复盘

### 3. 琉璃角斗士 · 官方 Blokus (`/blokus/`)
- 100% 官方 Mattel 规则，全套 **21 枚多格骨牌（共 89 格）** 与官方计分（剩余每格 `-1`、清盘 `+15`、单格收官 `+20`）
- 支持全部 3 种官方模式：
  - **角斗士双人版 (Duo 14×14)**：支持切换 **官方内侧星位 (E5/J10)** 或 **对角角落 (A1/N14)** 开局
  - **经典双人双色 (20×20)**：每人执对角双色交替落子
  - **经典四人混战 (20×20)**：支持 2–4 人局域网联机 + 房主一键 **AI 补位开战**
- 桌面端支持右键 / 滚轮 / `R` 旋转、`F` 翻转；手机端支持触屏拖动预览 + 底部悬浮旋转/翻转/确认条

---

## 快速启动（零依赖，无需 `npm install`）

环境要求：**Node.js >= 18**

```bash
git clone https://github.com/Morboz/lan-board-hall.git
cd lan-board-hall
node server.js
```

Windows 用户也可直接双击 `start.bat` 启动。

启动后终端会自动识别并打印你的局域网地址，例如：
- 本机打开：`http://localhost:3000`
- 同局域网好友（Mac / 手机 / 平板）打开：`http://<你的局域网IP>:3000`（首页右上角支持一键复制链接与离线二维码扫码进入）

### Windows 局域网联机防火墙提示
如果同局域网的其他设备访问超时，通常是因为当前 Wi-Fi / 以太网在 Windows 中被设为「公用网络（Public）」，可在管理员 PowerShell 中执行以下任一命令切换为专用网络：

```powershell
# Wi-Fi 连接
Set-NetConnectionProfile -InterfaceAlias "WLAN" -NetworkCategory Private

# 网线连接
Set-NetConnectionProfile -InterfaceAlias "以太网" -NetworkCategory Private
```

---

## 目录结构

```text
lan-board-hall/
├── server.js          # 统一 HTTP + 多路 WebSocket 服务（默认端口 3000）
├── ws-core.js         # 零依赖 RFC 6455 WebSocket 实现与局域网 IP 探测
├── start.bat          # Windows 一键启动脚本
├── public/            # 雅集棋馆统一大厅页面与实时活跃房间
├── handlers/          # 三款游戏的独立 WebSocket 房间管理器
└── games/
    ├── checkers/      # 中国跳棋（共享规则引擎 + 前端资源）
    ├── gomoku/        # 五子棋与专业连珠（共享规则引擎 + 前端资源）
    └── blokus/        # 官方 Blokus 角斗士（共享规则引擎 + 前端资源）
```
