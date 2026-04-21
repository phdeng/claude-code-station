# Feature 49 — data-export-portability

"我的 Station,我的数据"—— 全站数据一键导出为可移植结构,方便用户换机器 / 备份 / 个人分析。

## 用户故事

1. 作为换新电脑的用户,希望一键把整个 Station 状态(tasks / emails / memories / settings / attachments)打包,在新机器上恢复。
2. 作为关心数据主权的用户,希望定期把自己的全部数据导出到外盘,哪怕 Station 停止维护也能读回。
3. 作为希望在外部工具分析的用户,希望导出格式标准(JSON + 文件夹结构),Python / Jupyter 可直接读。

## 核心价值

Station 把一切落本机体现"本地优先",但如果数据被锁在 SQLite 里难以迁移,用户仍会焦虑。F49 把"你可以随时带走你的数据"明确化,强化对"本地优先"承诺。没这个:用户隐性担忧 lock-in,影响信任。

## 交引流程

1. Settings 新页"数据导出":
   - 选范围:全部 / 某几个表 / 某项目 / 时间窗
   - 选格式:JSON 结构目录 / SQLite 文件 / 混合
   - 勾选是否包含附件、截图
2. ExportRunner 执行:
   - 结构化 JSON 导出:每张表 → `<export-dir>/tables/<table>.jsonl`
   - 附件 / 截图 → `<export-dir>/assets/...`
   - 生成 `manifest.json`:版本 / 时间 / 文件列表 / sha256
3. 打包成 `.tar.zst`,UI 给下载链接
4. **恢复流程**(手动):
   - UI 上传 tarball → Station 解压 → 按 manifest 校验 sha256
   - 冲突策略:跳过已存在 id / 覆盖 / 合并(insert 时 id 前缀 imported_)
5. **与 F36 备份的区别**:F36 是完整 DB 镜像便于恢复;F49 是可移植开放格式便于跨版本/跨工具使用
6. **失败降级**:
   - 导出超时:分批生成
   - 恢复 id 冲突:提示用户选策略,不自动

## 数据与依赖

- **新表**:`data_exports(id, requested_at, completed_at NULL, scope_json, format, file_path, sha256, size_bytes)`
- **新 API**:
  - `POST /api/exports`
  - `GET /api/exports`
  - `GET /api/exports/:id/download`
  - `POST /api/imports` — 恢复
- **复用**:所有表
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 导出是真源的快照,明确版本化
- **Unix + 本地优先** ✅ 打包本地,用户决定去向;开放格式无 lock-in
- **默认安全 + 透明操作** ✅ 主动触发;sha256 防篡改;import 冲突需决策
- **优雅降级** ✅ 分批生成;恢复冲突有选项
- **Worker Spawn 不动摇** ✅ 独立流程

## 开放问题

1. **格式版本** — 导出文件会带 `schema_version`;恢复时如何处理旧版本?建议提供 migration script,或只支持"同一大版本"互导。
2. **附件路径** — 导出时绝对路径 vs 相对路径?建议相对(export 根目录),避免机器间路径不通。
3. **加密选项** — 敏感数据导出到移动盘需加密?建议可选 GPG,与 F36 备份机制统一。
4. **选择性导出** — 某项目单独导出,依赖的 tasks / turns / screenshots 按什么规则跟随?建议"完整上下文"—— 以项目为中心拉所有相关行。
5. **与 F48 audit-export 合并** — audit 也是一类数据,是否合并?建议不合并,F48 专注事件导出,F49 是全站迁移。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 迁移场景刚需;日常无感 |
| 落地难度 | 3 | 多表导出 + 附件打包 + manifest + 导入冲突处理 |
| 风险 | 2 | 导入冲突处理不当可能丢数据;需要测试全链路 |
| 可降级性 | 5 | 不导出不影响任何功能 |
| 自我进化属性 | 1 | 基础设施;不是学习型 |
