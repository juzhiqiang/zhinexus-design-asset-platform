# 组件源码接入

在现有 npm 安装和低代码契约之外，增加可选的源码分发方式。发布方明确选择可分发文件，开发者可选择组件 ID，也可按 Vue 或 React 批量获取其可读目录中最新 Ready 且带源码的实现。

- 沿用冻结包和发布作业。每个实现可额外登记一份有大小和摘要的源码 JSON。源码绑定同一包摘要；服务端仅校验、保存及按既有目录 ACL 分发，不执行代码。未经发布方选择的项目文件不进入材料。内置 SDK 仅提供框架层实现，保留已发布核心包和 ECharts 依赖。
- `juz add <组件 ID...> --framework vue|react` 或 `juz add --all --framework vue|react`。默认生成只读预览，`--apply` 才写入项目目录。每个组件独立目录。预检已存在路径和依赖冲突，不覆盖已有文件，不安装依赖或改全局样式。
- 用现有精确发布 ID 读取材料。详情页复制 `juz add --release <发布 ID> --framework vue|react`，预检的是当前查看的版本，不会切到最新版。只安装本次选定框架；显式选择失败时整批停止。旧发布版本保持不变，发布新版本后才可取得源码。撤销读取权限可阻止后续下载，无法远程撤回已经安装的本地副本。
- 验收覆盖契约、源码文件边界、批量预检、摘要校验、SDK 双框架、使用指南和权限。

## 发布方配置

在组件项目的 `component.config.json` 中为要开放源码的实现配置 `sourceFiles` 和 `sourceEntry`。以下是单包项目中现有 React 变体新增的两个字段。

```json
{
  "sourceEntry": "src/Card.tsx",
  "sourceFiles": ["src/Card.tsx", "src/card.css", "src/card-types.ts"]
}
```

`sourceEntry` 相对于项目根目录，`sourceFiles` 相对于 `packageDir`，其中必须包含入口。保留文件间的相对目录结构，允许 `.vue`、`.js`、`.mjs`、`.cjs`、`.jsx`、`.ts`、`.tsx` 和 `.css`。只列出可以向组件读者分发的文件及其实际本地依赖，避免项目专用别名或未列出的素材，严禁放入凭据或内部配置。执行 `juz publish` 发布新版本，源码与本次冻结包同时登记。
