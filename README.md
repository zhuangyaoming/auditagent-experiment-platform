# AuditAgent 专家实验平台

智能审计辅助系统 — 人机协同审计测试平台。

## 本地运行

```bash
# 生成实验数据
python data/generate_data.py

# 启动开发服务器
npx serve .
```

## 目录结构

```
├── index.html          # 登录页
├── phase2.html         # 审计实验主页面
├── admin.html          # 实验员监控面板
├── css/style.css       # 样式
├── js/                 # JavaScript 模块
│   ├── config.js       # 实验配置
│   ├── storage.js      # 数据持久化
│   ├── timer.js        # 倒计时器
│   └── phase2.js       # 实验核心逻辑
├── data/
│   ├── generate_data.py  # 数据生成器
│   ├── phase1_data.js    # 实验一数据（自动生成）
│   └── phase2_data.js    # 实验二数据（自动生成）
└── user_data/          # 案例数据（不上传 Git）
    ├── experiment1/    # 实验一案例
    └── experiment2/    # 实验二案例
```

## 部署

通过 Vercel 一键部署，无需服务器。
