# 浏览器测试环境配置

## Playwright 浏览器依赖

项目使用 Playwright 1.65.0 进行浏览器测试，需要 `chromium_headless_shell-1254` 版本。

### 本地开发环境

**标准安装（推荐）：**

```powershell
# 在项目根目录执行
pnpm exec playwright install chromium
```

这会将浏览器安装到系统默认位置 `%LOCALAPPDATA%\ms-playwright`。

**验证安装：**

```powershell
# 检查浏览器是否已安装
ls $env:LOCALAPPDATA\ms-playwright\chromium_headless_shell-1254
```

### 环境变量

#### 标准测试（`test:browser`）

默认使用系统安装的 Playwright 浏览器。如需指定路径：

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ms-playwright"
pnpm test:browser
```

#### T17 矩阵测试

T17 矩阵测试使用独立配置：

```powershell
$env:T17_MATRIX_PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ms-playwright"
pnpm exec vitest run tests/acceptance/t17-matrix/browser.test.ts
```

**不推荐**：使用项目内 `.tools/playwright` 目录（需手动下载和管理版本）。

### CI/CD 环境

在 CI 环境中，确保在运行测试前执行：

```bash
npx playwright install chromium
```

或使用 Docker 镜像 `mcr.microsoft.com/playwright:v1.65.0`。

### 故障排查

#### 错误：`Executable doesn't exist at .tools\playwright\chromium_headless_shell-1254\...`

**原因**：`.tools/playwright` 为空目录或未安装对应版本浏览器。

**解决方案**：

1. 安装到系统默认位置：
   ```powershell
   pnpm exec playwright install chromium
   ```

2. 设置环境变量指向系统安装：
   ```powershell
   $env:PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ms-playwright"
   ```

3. 或者在项目根目录添加 `.env.local`：
   ```
   PLAYWRIGHT_BROWSERS_PATH=C:\Users\<YourUsername>\AppData\Local\ms-playwright
   ```

#### Worktree 中的符号链接问题

在 Git worktree 中，`.tools/playwright` 可能是指向主仓库的符号链接，会被 `lstat` 检查拒绝。

**解决方案**：在 worktree 中使用环境变量指向真实路径：

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "D:\project\zhinexus-design-asset-platform\.tools\playwright"
# 或使用系统路径
$env:PLAYWRIGHT_BROWSERS_PATH = "$env:LOCALAPPDATA\ms-playwright"
```

### 版本绑定

- **Playwright 包版本**：1.65.0（`package.json` 中锁定）
- **Chromium 版本**：`chromium_headless_shell-1254`
- **自动绑定**：`playwright install` 会根据 Playwright 版本自动下载匹配的浏览器

**重要**：不要手动混用不同版本的 Playwright 包和浏览器二进制文件。

### 最佳实践

1. **开发环境**：使用系统默认位置 `%LOCALAPPDATA%\ms-playwright`
2. **CI 环境**：每次运行前执行 `playwright install chromium`
3. **版本升级**：同时升级 `@playwright/test` 包和浏览器二进制文件
4. **多项目共享**：系统默认位置允许多个项目共享同一浏览器安装
5. **忽略规则**：`.tools/playwright/` 已在 `.gitignore` 中，不提交浏览器二进制文件

### 相关命令

```powershell
# 完整浏览器测试套件
pnpm test:browser

# T17 矩阵测试
pnpm exec vitest run tests/acceptance/t17-matrix/browser.test.ts

# 单个浏览器测试文件
pnpm exec playwright test tests/browser/core-lifecycle.spec.ts --config tests/playwright.config.ts

# 查看已安装的浏览器
pnpm exec playwright install --dry-run
```

### 参考

- Playwright 官方文档：https://playwright.dev/docs/browsers
- 本项目测试配置：`tests/playwright.config.ts`
- T17 环境契约：`tests/acceptance/t17-matrix/env.ts`
