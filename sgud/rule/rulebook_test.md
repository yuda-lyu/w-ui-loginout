# 規則帳本:測試埠、瀏覽器之啟動與取得、e2e 落地映射

本檔為 `rulebook.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## R16 測試埠:一律由作業系統配發(`listen(0)`),不用固定基準埠、不保留埠、不查行程表(2026-11-05 ul309b;跨套件規格〈e2e埠與多套件同跑〉本套件適用 E8,E4、E6)

- **規則**:
  1. **所有監聽都走 `listen(0)`**:本套件測試之監聽者(`test/tools/fakeServer.mjs` 之假伺服器、`api-httpGet` 之測試伺服器)都在測試行程內,`.listen(` 之第一個引數一律字面 `0`(後接逗號或右括號),實際埠取自 `server.address().port`;網址、斷言、期望值都由實際埠衍生.綁定位址維持原樣(`fakeServer` 不指定位址、`api-httpGet` 綁 `127.0.0.1`).`test/` 不得再有固定埠字面、`host:埠` 字面、埠命名(大小寫不拘)之數字指定或 `listen(<非 0>)`(`unit-noFixedPorts` PN-001–PN-004 守護;掃描 `test/` 含子夾〔不含 `_tmp`、`pics`〕之 `.mjs/.js/.cjs/.json/.html`,守護檔自身因樣本刻意含固定埠字樣而除外).
  2. **不使用**:固定基準埠表、`reserveE2ePorts` 保留與位移、`E2E_PORT_OFFSET`/`E2E_PORT_HOLD`、行程表驗證(`listenerPids`)、`selfCheck`/`/__self`(PN-005 守護無殘留).行程內監聽者由作業系統配發,不會撞到任何固定埠之占用者,不需換埠機制;行程表查詢在高負載下可能逾時(主控實測 12–25 秒)而判斷錯誤,故不用.
  3. **無人監聽之拒絕連線埠**(`api-httpGet` H6):於 H6 使用前才取得——`listen(0)` 取得一個埠後立刻關閉,再以 `net.connect` 確認為 `ECONNREFUSED` 才使用(連到他人或逾時者換下一個,最多 3 次,仍無則拋錯);不使用任何固定埠當「沒人監聽」.
  4. **網址與期望值取實際埠**:`env.port`(`setupE2e`)、`port`/`portRefused`(`api-httpGet`);斷言「不含埠」者(e2e-login L5)用 `String(env.port)`,不寫字面.
  5. **實際埠印入輸出(E6)**:每個會監聽之測試檔印一行 `[案名] [e2e-port] 實際埠 N(作業系統配發)`(`api-httpGet` 於 H6 另印拒絕連線埠一行;PN-006 守護).
  6. **絕不下殺(E4)**:本套件沒有任何依埠、依名稱、依命令列下殺占用者之程式;測試只關閉自己啟動之瀏覽器與假伺服器、並刪自己之 `test/_tmp/<案名>`.日後新增下殺須先改本條並附「他人占用時不殺」之真實占用者測試.
  7. **畫面含埠(E7)**:無.本套件無標準圖(`test/pics` 不存在),fixture 頁(`test/pages/app.html`)不顯示埠;斷言含埠者(e2e-options P2 之 `{origin}`/`{base}`)已取實際埠.
- **理由**:全套多套件同機同跑時,固定埠互撞.Windows 上 `::` 與 `127.0.0.1` 可同時監聽同一埠,固定埠 `listen` 成功不代表瀏覽器連得到自己(2026-11-05 實測:占用者綁 `127.0.0.1` 占住 8430,舊固定埠版 e2e-login 2 passing／13 failing 且占用者被打到 14 次;`::` 占用者則 `before` 即 EADDRINUSE).改由作業系統配發從根本不撞,也不必偵測占用與換埠.
- **盤點指令**:
  - (機械守護:`unit-noFixedPorts` PN-001)`Grep "\.listen\(" test/` → 每筆第一個引數皆為 `0`(`fakeServer.mjs`、`api-httpGet.test.mjs` 之 `getRefusedPort` 與測試伺服器;守護檔自身之說明與樣本除外).
  - `Grep "localhost:|127\.0\.0\.1:" test/` → 僅 `${env.port}`／`${port}`／`${portRefused}` 模板;`e2eHelpers.mjs` 之 `${host}:${env.port}`(host 為 `127.0.0.1` 或 `localhost`,即「模式軸」,與埠無關);守護檔自身之樣本除外.
  - `Grep "killPortListeners|taskkill|Stop-Process|process\.kill|\.kill\(|wmic|netstat|killOwn|reapShard|SIGKILL|SIGTERM" src/ toolg/ test/` → 0 命中(`sgud/` 內之說明字樣不計).
- **測試**:`test/unit-noFixedPorts.test.mjs` PN-000–PN-006(皆為原始碼靜態掃描,不開任何 socket,不斷言任何具體埠號,與機器上哪些埠被占用、作業系統配發範圍、負載無關);占用舊埠之整合實測、同機重複跑、高負載連跑與變異結果見交付報告 ul309b.

## R17 Chromium 系瀏覽器之啟動一律經 w-playwright(2026-11-13 pm-uil;對應 w-playwright 帳本 R-PW-ONLY、R-PW-WIRING)

- **規則**:
  1. **不直接依賴、不直接匯入 Playwright**:`src`、`test`、`toolg` 之 `.mjs`/`.js` 不得以靜態或動態 `import`、`require` 引用 `playwright`／`playwright-core`;`package.json` 不得宣告兩者(含 dev).`node_modules` 內之 `playwright`／`playwright-core` 只是 `w-playwright` 與 `w-package-tools-e2e` 之相依傳遞而來,非本套件宣告.
  2. **測試啟動瀏覽器之點只有一處**:`test/tools/e2eLib.mjs` 之 `launchChromium(opt)` = `wpw.launchChromium({ ...opt, autoInstall: false })`(`import wpw from 'w-playwright'`;2026-11-25 起啟動不安裝,瀏覽器之取得見 R18);`test/tools/e2eHelpers.mjs` 之 `setupE2e` 的 `beforeEach` 經它啟動.不得再深層引用 `w-package-tools-e2e` 之 `launchChromium`／`launchChromiumCore`／`launchBrowser`(其內直接使用 Playwright,繞過 w-playwright 之守門參數),不得自行 `chromium.launch(`.不改用 `launchBrowser`(多六個確定性渲染旗標,本套件無截圖不需).
  3. **只啟動無頭 headless shell**(`headless: true`,不給 `channel`／`executablePath`):不啟動真 Chrome、Edge 或完整 Chromium,故不觸發 Chromium 153 起「每個新根行程以錯誤密碼呼叫一次 `LogonUser`」之帳號鎖定風險;w-playwright 仍於每次啟動加入守門參數.設計 §5.2 之「會啟動真 Chrome／Edge／完整 Chromium 之測試檔每檔最多啟動一次」不適用本套件(headless shell 之共用屬效能、選做),維持每案例一個全新瀏覽器.
  4. **`w-playwright` 為 `devDependencies`(`^1.0.1`)**:`src` 與 `dist` 不引用它,故 `toolg/gDistRollup.mjs` 之 `external`／`globals` 不變(R14).
  5. **README 之 Testing 節**寫明:安裝帶入之 playwright-core、受管瀏覽器以 `ensureChromium()` 取得(不寫 `npx playwright install`)、離線用 `PLAYWRIGHT_BROWSERS_PATH`(載入前設定)、真 Chrome／Edge 須自行安裝、一律加入之守門參數與原因、`PWDEBUG`／`SELENIUM_REMOTE_URL` 不支援.
- **行為差異(測試端)**:原 `w-package-tools-e2e` 之 `launchChromium` 在 Linux 缺系統相依時會自動 `install-deps`;w-playwright 之 `installDeps` 預設關,本套件未開,故 Linux 缺相依時啟動失敗(`E_LAUNCH`)而不自動安裝.本套件測試在 Windows 執行,不受影響.
- **盤點指令**(命中數須為 0;先以 `rg … <w-playwright 套件根>/src` 確認指令對必命中之 `src/_pw.mjs` 有效):
  - `rg -n --glob '*.{mjs,js}' --glob '!**/node_modules/**' --glob '!**/dist/**' "(from\s+|import\(\s*|require\(\s*)['\"\`]playwright(-core)?['\"\`/]" src test toolg` → 0 命中.
  - `rg -n --glob '**/package.json' --glob '!**/node_modules/**' "\"playwright(-core)?\"\s*:" package.json` → 0 命中.
  - `rg -n "wpw\.(launchChromium|launchChromiumPersistent)\(" src test` → 僅 `test/tools/e2eLib.mjs` 一處(`test/unit-pwOnly.test.mjs` 自身之字串樣本不計).
- **測試**:`test/unit-pwOnly.test.mjs` PO0–PO4(靜態:盤點有效性、無直接匯入、package.json 宣告、啟動點全集、單一出口寫法);`test/unit-wpwWiring.test.mjs` W1–W3(以 `wpw.setBrowserTypeForTest` 替身收啟動選項:替身確被呼叫、`args` 恰一個 `--disable-features` 且為最後一個元素並含 `AutofillAiWalletPrivatePasses`、只啟動無頭;W3 以 `next()` 真啟動 headless shell 一次,接縫不用替身);W4 屬 R18.變異:出口改為不經 w-playwright 時 W1–W3 皆轉紅;出口丟棄呼叫端選項時 W2 轉紅;`package.json` 加回 `playwright` 時 PO2 轉紅;`autoInstall: false` 改回 `true` 時 PO4(及 R18 之 PI5、PI6)轉紅.

## R18 首次取得 Playwright 受管瀏覽器:集中於共用工具,時限對齊安裝預算(2026-11-25 tul632;對應「平行測試之外部資源取得」盤查 B 類)

- **規則**:
  1. **取得集中於共用工具**:`test/tools/e2eLib.mjs` 匯出 `PW_INSTALL_BUDGET_MS`(900000＝15 分鐘)與 `ensureE2eBrowser()`;後者呼叫 `wpw.ensureChromium({ timeout: PW_INSTALL_BUDGET_MS })`(預設種類即 headless shell),**同行程只執行一次**(並行呼叫共用同一 Promise).失敗之處置:**逾時**(w-playwright 之 `E_INSTALL` 且訊息含 `timed out`)於同行程內記憶,同 worker 其後之檔於 `before` 立即以同一錯誤失敗,不各再等滿預算;**其他失敗**(離線、等候安裝鎖逾時等)不記憶,下次呼叫重試;失敗時印一行含 `code` 與安裝子行程輸出尾段(2000 字元)之診斷.`wpw.ensureChromium(` 在 `src`、`test`、`toolg` 只有 `e2eLib.mjs` 一處.
  2. **取得獨立成一個 `before`,時限對齊安裝預算**:`setupE2e`(`test/tools/e2eHelpers.mjs`)之第一個 `before` 為 `this.timeout(PW_INSTALL_BUDGET_MS + 60000)` 後 `await ensureE2eBrowser()`;第二個 `before` 才是建置 UMD、起假伺服器(仍 `this.timeout(180000)`).兩者不共用 180 秒.兩個 hook 皆具名(`ensureBrowser`、`buildAndServe`),失敗時 mocha 標題可分辨.`this.timeout` 須在 `await` 之前(計時器於 hook 啟動時即以預設時限起算,事後才設只會讓讀到之 hook 時限看似正確),W4 以去註解後之原始碼核對順序與 `await`.
  3. **其後之啟動不再安裝**:`launchChromium` 明給 `autoInstall: false`(取代原 `true`):缺受管瀏覽器時 w-playwright 立即 `E_BROWSER_MISSING`,不在每案例 `beforeEach`(只有全域 `--timeout 180000`)內隱式下載;`test/` 內不得出現 `autoInstall: true`(`unit-pwInstall` 自身之樣本與說明除外).呼叫端自給之 `autoInstall` 不生效.
  4. **取值依據(`PW_INSTALL_BUDGET_MS`)**:取得內容在 Windows 為 headless shell＋ffmpeg＋winldd 三項(解開後約 300 MB;實測見 `sgud/state/state.md` 最近一次驗證);w-playwright 自身測試(`api-autoInstall`)對同一操作(空目錄真下載)給 600000 毫秒;`mocha --parallel` 下等候安裝鎖之 worker 須先等持鎖者下載完再各做一次已安裝之檢查,故取其 1.5 倍;逾預算由 `ensureChromium` 結束安裝子行程樹並 reject(測試明確失敗而不無限等待).**已知取捨**:等候者另受 Playwright 自身安裝鎖重試上限約束(20 次指數退避,依其參數估約 8 分鐘,其原始碼註解寫 10 分鐘;讀自原始碼,未以慢網路實測),持鎖者之下載超過此時間(極慢網路)時,等候者以安裝子行程離開碼 1 失敗而不是等滿預算.w-playwright 匯出建議之安裝預算常數後改取該值.
  5. **證據機制**:`ensureE2eBrowser` 開始時印 `[e2e-browser] pid=… 開始取得受管瀏覽器(預算…ms)`,對每項真下載(Playwright 輸出 `Downloading <名稱> from …`,已去終端機控制碼)印一行 `[e2e-browser] pid=… 真下載: <名稱>`(不印網址),完成時印一行 `[e2e-browser] pid=… 瀏覽器已備妥(<種類>), 耗時…ms, 本行程之安裝子行程真下載N項`.空瀏覽器目錄下平行全套之輸出中,各項 `真下載:` 各恰一次,即安裝恰一次(其餘 worker 只印耗時較長、真下載 0 項之完成行,即等候安裝鎖).**證據之限制**:Playwright 於環境變數 `npm_config_loglevel` 為 `silent`／`error`／`warn` 時不印 `Downloading`(以 `npm test --silent` 或 `.npmrc` 設 `loglevel=warn` 跑時,持鎖者亦顯示真下載 0 項),驗收須在未設該變數或為 `notice` 下進行,並以瀏覽器目錄內三項產物(`chromium_headless_shell-*`、`ffmpeg-*`、`winldd-*`)核對;同一項下載重試時 `Downloading` 會再印一次(計數可能多於項數).
- **理由**:原本 `launchChromium` 帶 `autoInstall: true`,首次下載隱式發生在 `setupE2e` 的 `beforeEach`(時限為全域 180 秒);平行之 5 個檔(4 個 e2e＋`unit-wpwWiring`)首次同時啟動,Playwright 之安裝鎖保證至多下載一次,但等候者之 `beforeEach` 仍可能先逾時(盤查 B 類).
- **模擬「尚未安裝」之作法(驗收用)**:`PLAYWRIGHT_BROWSERS_PATH` 指向本庫 `./tmp/` 下之空夾後跑平行全套(須於行程啟動前設定,w-playwright 載入時讀取);**不得刪除或改動使用者層級之 `%LOCALAPPDATA%/ms-playwright`**(全機各套件共用);驗完先確認夾內無目錄連結再刪.
- **盤點指令**:
  - `Grep "wpw\.ensureChromium\(" src test toolg` → 僅 `test/tools/e2eLib.mjs`(`test/unit-pwInstall.test.mjs` 自身不計).
  - `Grep "autoInstall: true" test` → 僅 `test/unit-pwInstall.test.mjs` 自身之樣本與說明(PI5 之樣本、PI6 之標題與訊息;PI6 守護其餘檔案 0 命中).
  - `Grep "ensureE2eBrowser\(" test/tools/e2eHelpers.mjs` → 去註解後恰 1 處且為 `await ensureE2eBrowser()`(PI6 守護;匯入列與說明註解不含括號之字樣不計).
- **測試**:`test/unit-pwInstall.test.mjs` PI0–PI7(替身只換 `wpw.ensureChromium`／`wpw.launchChromium`,以查詢字串匯入全新 `e2eLib` 實例使記憶獨立;PI0 接縫自測、PI1 逾時取預算且預算不短於 600000、PI2 同行程只取一次、PI3 非逾時失敗不記憶且印診斷行、PI4 真下載可由輸出點算、PI5 啟動明給 `autoInstall: false`、PI6 站點全集與無 `autoInstall: true`與 `await`、PI7 逾時失敗於同行程內記憶);`test/unit-wpwWiring.test.mjs` W4(`setupE2e` 之兩個 `before`:取得先於建置、`this.timeout(PW_INSTALL_BUDGET_MS + 60000)` 在 `await ensureE2eBrowser()` 之前、取得之時限不短於預算加 60 秒、建置仍 180000、取得未併入建置).變異 16 項(記憶移除、失敗亦記憶、不給 timeout、啟動改回 `true`、預算縮為 170000、funLog 判斷式失效、標題帶終端機控制碼、取得 before 時限縮為 180000、併入建置 before、before 內不呼叫取得、before 順序對調、漏 `await`、時限設在 `await` 之後、呼叫被註解掉、逾時失敗不記憶、失敗不印診斷)皆轉紅.作法與錨點見交付時之變異腳本(結案即清,可依上列自行重做).

## e2e 落地映射(對應全域技能 role-coder-for-test-e2e §3)

### 服務與 port

| 項目 | 值 |
|---|---|
| 後端 | 無產品後端;測試用假伺服器 `test/tools/fakeServer.mjs`,在測試行程內以 `listen(0)` 由作業系統配發埠(實際埠取自 `server.address().port`,`env.port`;`api-httpGet` 同,綁 `127.0.0.1`),無固定基準埠、不保留埠、不下殺(R16);mocha `--parallel` 下各檔獨立程序、各自配發 |
| 前端 | 無;fixture 使用端頁 `test/pages/app.html` 只載建出之 UMD(等同 README 之 UMD 用法),由網址 hash 傳入案例設定 |
| 建置 | 各檔 `before` 以 `test/tools/buildUmd.mjs` 把 `src`、`toolg`、`package.json` 複製到 `test/_tmp/<檔名>/build/`,spawn 指定 cwd 執行副本之 `toolg/gDistRollup.mjs`(UMD 在副本之 `dist/`),`after` 刪除 |
| e2e 執行 | `npm test`;單檔 `npx mocha test/e2e-login.test.mjs --timeout 180000` |
| 共用實作 | `w-package-tools-e2e` ^1.0.32(devDependency)之 `registerCleanupHooks`、`pollUntil`,與 `w-playwright` ^1.0.1(devDependency)之 `launchChromium`、`ensureChromium`,皆經 `test/tools/e2eLib.mjs` 單一橋接(瀏覽器啟動一律經 w-playwright,見 R17;首次取得見 R18) |
| 改動範圍 → 測試檔 | `src/` 改動:全部 `e2e-*`、`api-*`、`unit-*`;`test/tools/e2eLib.mjs`、`e2eHelpers.mjs` 改動:全部 `e2e-*` 與 `unit-wpwWiring`、`unit-pwOnly`、`unit-pwInstall`;`package.json` 依賴改動:`unit-imports`、`unit-pwOnly`;`toolg/` 或 `README.md` 改動:`unit-build`、`unit-docs`;全套約 1–2 分鐘,改到共用基礎時直接跑全套 |
| 修前紅之驗證 | 測試工具讀環境變數 `WUL_FDSRC`(預設 `./src`)決定建置與掃描之 src 目錄;修前副本以 `git show HEAD:src/WUiLoginout.mjs` 取至 `./tmp/` 後指向之 |

### 契約映射

| 契約 | 本專案 | 偏離與依據 |
|---|---|---|
| C1 launch wrapper | `test/tools/e2eLib.mjs` 之 `launchChromium(opt)` = `wpw.launchChromium({ ...opt, autoInstall: false })` 單一出口(經 w-playwright,R17;啟動不安裝,首次取得由同檔 `ensureE2eBrowser()` 於 `setupE2e` 之獨立 `before` 集中完成,R18);呼叫端只給 `{ headless:true }` | 無截圖,不需確定性渲染旗標(故不用 `launchBrowser`);w-playwright 另於每次啟動加入守門參數 |
| C2 server lifecycle | 每檔 `before` 起假伺服器(`listen(0)` 作業系統配發埠)、`after` 關閉 + `registerCleanupHooks` | 行程內監聽者不用 `reserveE2ePorts`/`createServiceManager`(無子行程服務、無固定埠),規格 E8 允許改由作業系統配發,見 R16 |
| C3/C4/C5 | 不適用 | 無設定檔、無 DB、無登入態與語系 |
| C6–C9 截圖、紅框、遮罩、比對 | 不適用 | 本套件為純 API,無產品畫面;fixture 頁為測試鷹架,不設標準圖 |
| C10 輸入 | 不適用 | 無輸入欄;act 為導航(帶 `?token=`)與點擊 fixture 頁之登出鈕 |
| C11 偵測等待 | `page.waitForFunction`(同步判斷函式)/ 測試行程端輪詢假伺服器請求紀錄 | |
| C13 regen | 不適用 | 無標準圖 |
| C15 假時鐘 | `e2e-detectTolerant` 以 Playwright `page.clock`:導航前安裝(`openApp` 之 `beforeGoto`),偵測啟動後停住,以 `runFor` 逐週期推進、`fastForward` 模擬睡眠(N10、N10b 之對話框案不裝假時鐘,用真實時間);單元測試以 `test/tools/fakeBrowserEnv.mjs`(node:test 之 `mock.timers` 加自有之單調時鐘) | 請求仍實際送往假伺服器;每推進一個週期即等該輪之事件或請求出現才繼續 |
| C14 端點 | 正式模式用 `127.0.0.1`;開發模式案例刻意用 `localhost` | wsemi `isDev()` 以 href 含 `localhost` 判定,主機名即受測之模式軸 |

### 已知缺口 / 待辦

- 修前之 `test/all.test.mjs` 為佔位(`assert.strict.deepEqual(1, 1)`),run02 移除.
- 只測 Chromium;Firefox/Safari 未測(fetch 之同源憑證與簡單請求語意跨引擎一致,列已知限制).
