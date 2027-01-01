# 狀態(現況)

本檔記當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本;只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.

## 最近一次驗證

- 2027-01-01 ui2141(使用端回呼回傳只有 `then` 方法之物件時亦等待其結果,9 處,R26;`procCheckToken` 以其最終結果判定令牌是否有效;讀取 `then` 即拋錯者視同該回呼拋錯;晚於 1.0.115):
  - 全套 `npm test` 288 passing／0 failing／0 pending(改前 250,新增 `unit-callbackWait` 38 案);`eslint`(`src`、`test`)0 問題.
  - 改前版:`unit-callbackWait` 28 failing,其餘 10 案為既有行為(同步回傳值之先後)之涵蓋.
  - 機械變異(改動列)25 項全被判殺.
- 2026-12-31 `{base}` 改為目前頁面所在資料夾之網址(R21;以 `/index.html` 開頁者原把檔名併入 API 網址而登入不成;晚於 1.0.114):全套 `npm test` 250 passing／0 failing／0 pending(改前 248);`eslint`(`src`、`test`)0 問題;新增之 O5b、L1b 對改前之 `src` 皆紅.JSDoc 與 README 範例之 `logIn` 不再帶 `sid`(單一登入系統不讀取此參數,登入後轉往後台為該使用者設定之網址).
- 2026-12-31 fi1952(登出所留快照依網址、localStorage 之次序,開發模式之 `error` 於檢查前記下,`getValue('site')` 固定為建構時之專案名稱,R22、R23;README 與 JSDoc 補 `params` 之鍵、登入與登出之結果、`procLogout` 須回傳真值,R9;晚於 1.0.113):
  - 全套 `npm test` 248 passing／0 failing／0 pending(改前 238);`eslint`(`src`、`test`)0 問題.
  - 改前版:受影響之 4 個單元測試檔 8 failing(TK11、MI4、TO4b、TO4c、TO7、DC12～DC14),`e2e-logout` 之 O8b failing;TK12、O10c、TO5b 為既有行為之涵蓋.
  - 逐項改回:不記所登出之令牌、不留快照、只讀 localStorage、讀取拋錯不接住、記下令牌移到檢查之後、`site` 改讀參數物件,6 項皆轉紅;TK4d 與 O8b 各於前兩項轉紅.
  - 新舊對拍 3000 局:相同 2998,不同之 2 局皆屬所述情形.機械變異 33 項:殺 31(含重跑 2),等價 2.
- 2026-12-29 ul1843(登入等待期間之登出、同一專案全部實例之偵測隨登出停止、登出後不留令牌於記憶體,R12、R22;晚於 1.0.112):全套 `npm test` 238 passing／0 failing／0 pending;隨機程式對照依規則寫成之模型 9,000 局 0 不符(其中 3,000 局為測試所跑;改前版 9,000 局中 2,326 局不符);新舊對拍 18,000 局,未走到刻意修正之 13,477 局 0 處不同(先植入四種差異確認驗得出來);逐項改回 4 項皆轉紅;改動行之機械變異 60 項,存活者皆已補案或證明等價.
- 2026-12-28 主控驗收補修(R22):登出期間開始之登入,結果不隨兩者之完成先後而變(原清除令牌時亦遞增世代,以另一令牌登入者若晚於登出完成即被判為已取代);全套 221 passing／0 failing／0 pending;隨機先後檢查三個種子、900 組呼叫 × 4 種完成次序,0 不符,逐項改回 4 項皆轉紅.
- 2026-12-28 ul1741(登入與登出之先後、多實例、localStorage 存取失敗、驗證結果之判定,R22–R25,及 R5、R7、R19–R21 之增補;晚於 1.0.111):全套 `npm test` 220 passing／0 failing／0 pending;新增之案對改前之 `src` 皆先紅(行為原已正確而只補涵蓋者除外:TK3b、TK4b、TK7b、MI2、MI5、O13、O13b、T13e、H10);有效輸入 1,444 案新舊對拍 0 處不同(先植入三種差異確認驗得出來);改動行之機械變異 197 項,存活者皆已補案或證明等價.
- 2026-12-25(detect 之容許中斷、選項讀取、網址佔位與令牌編碼,R19–R21;晚於 1.0.108):全套 `npm test`(`quiet-run --lock`,2026-12-26)182 passing／0 failing／0 pending.全套之前之逐檔執行:`unit-detectTolerant` 62(另連跑 5 次,當時 61 案)、`unit-options` 12、`unit-docs` 7、`unit-imports` 3、`unit-build` 5、`unit-noFixedPorts` 7;瀏覽器(無頭):`e2e-detectTolerant` 12、`e2e-detect` 11,皆 0 failing／0 pending.到時判定改版前之同日執行(未以現行版重跑):`unit-pwOnly` 5、`unit-pwInstall` 8、`api-httpGet` 8、`e2e-options` 12、`e2e-login` 15、`e2e-logout` 11、`unit-wpwWiring` 4,皆 0 failing／0 pending.變異(逐項改回或弄壞 `src/WUiLoginout.mjs`):累計、到時與延後、懸置時之通知共 56 項於現行版皆轉紅,其餘各項於改版前皆轉紅.隨機序列:與兩個寫法不同於實作之參考模型比對 18,000 個,與 1.0.108 比對(未給容許時間者)6,003 個,皆逐事件相同.伺服器正常而頁面停頓之 144 格皆不登出;分頁隱藏時於睡前一輪已失敗或請求在途而睡眠、喚醒後網路於一個週期內接回者不登出(下一次觸發不足一個週期者亦同,T16m;例外見 R19〈已知限制〉);背景每分鐘觸發一次而伺服器一直離線之 5,670 案皆恰登出一次,請求立即失敗或一直懸置者最晚不超過容許時間加兩次觸發之間隔,失敗時間不一之 6,000 個序列最晚 2.67 次.真瀏覽器(實際尺度,對話框擋住頁面 35 秒):分頁隱藏而睡前一輪已失敗、關閉後 0.5 秒接回者呼叫 `procRecover` 而不登出(改版前同條件於關閉後 15 毫秒登出);可見者與請求在途者亦不登出.
- 2026-11-25 tul632(首次取得 Playwright 受管瀏覽器集中、時限對齊安裝預算,R18;只改測試端):`npm test`(`quiet-run --lock`,一般情境)90 passing／0 failing／0 pending(改前 81;新增 `unit-pwInstall` PI0–PI7 共 8 案、`unit-wpwWiring` W4 1 案);`npm pack` 發布包解開(複製 `node_modules`、不建連結)再跑全套 90 passing;**模擬未安裝**:`PLAYWRIGHT_BROWSERS_PATH` 指向 `./tmp/` 下空夾跑平行全套 90 passing,持鎖 worker 真下載 3 項(headless shell、FFmpeg、Winldd 各 1 次,耗時約 16.5 秒),其餘 4 個 worker 真下載 0 項、取得耗時 16.9–22.7 秒(等候安裝鎖);**修前紅(按比例縮小時限)**:同一空夾條件平行跑 4 個 e2e 檔 `--timeout 20000`,修前 35 passing／1 failing(`e2e-logout` 之 `"before each" hook` 逾時 20000ms,同檔其餘 10 案未跑),修後 46 passing／0 failing 且等候者取得耗時 22.4／29.4／38.4 秒皆超過 20 秒而不失敗(本機網路快,實際 180 秒不重現,此對照只證機制);新測試對 HEAD 之工具(鏡像根)紅:PI0–PI6、PO4、W4 皆紅;單點變異 16 項全數擊殺;獨立複審(sonnet,唯讀)9 條(中 2、低 7)已處置;eslint 0;private-guard CLEAN;`src/`、`dist/`、`docs/`、`toolg/`、`package.json`、標準圖(本套件無)0 改動;未動使用者層級之 `%LOCALAPPDATA%/ms-playwright`.
- 2026-11-13 pm-uil(瀏覽器啟動改經 w-playwright,R17):`npm test`(`quiet-run --lock`)81 passing／0 failing／0 pending(改前 73,新增 `unit-pwOnly` 5 案、`unit-wpwWiring` 3 案);啟動只用無頭(headless shell),會啟動瀏覽器的案例前後以 `badpw` 讀錯誤次數皆 0;R-PW-ONLY 盤點(`src`、`test`、`toolg`、`package.json`)0 命中;修前紅:靜態測試對 HEAD 副本 PO2、PO3、PO4 紅;變異:出口繞過 w-playwright 時 W1–W3 全紅、丟棄呼叫端選項時 W2 紅、加回 `playwright` 宣告／直接匯入／移除 `autoInstall` 時 PO2／PO1／PO4 紅(皆已還原);eslint 0 error;`dist/`、`docs/`、`src/`、`toolg/`、標準圖(本套件無)0 改動.
- 2026-11-05 ul309b:`npm test`(`quiet-run --lock`)73 passing(改前 66,新增 `unit-noFixedPorts` 7 案);測試埠一律 `listen(0)` 由作業系統配發(取代 ul309 之保留埠加行程表驗證,見 R16);以真實占用者占住舊埠 8430–8435(`127.0.0.1`、`0.0.0.0`、`::` 各一輪)跑全套皆 73 passing、占用者 PID 皆在且仍回應、被打到 0 次、遮蔽探測 0 次;同機兩份同跑 2 次皆全綠;連跑 6 次(含 2 次 CPU 全飽和)0 失敗;守護變異 20/20 擊殺;eslint 0 error;產品碼、`toolg/`、`dist/`、`docs/`、標準圖(本套件無)0 改動.
- 2026-11-02 ul267:`npm test`(`quiet-run --lock`)66 passing(改前 65,新增 unit-build B0);依 dspec〈自有套件之發布與建置腳本〉實跑 `cleanFolder` → jsdoc → `gDistRollup`,`dist/w-ui-loginout.umd.js` 與 `.map` 與改前逐 byte 相同,`docs/` 只有 jsdoc 產生時間不同.
- 最近一次發布之版本見 `package.json`.

## 功能現況

| 功能 | 狀態 | 規則帳本 | 測試檔 |
|---|---|---|---|
| src 裸引用皆宣告且可解析、無除錯輸出 | 已做 | R1、R13 | `test/unit-imports.test.mjs` |
| 發 GET 請求單一出口 `src/httpGet.mjs`(原生 fetch,語意對齊原 axios 用法) | 已做 | R5 | `test/api-httpGet.test.mjs` |
| login / logout / detect 之行為、錯誤物件 `{text, msg}`、回呼拋錯處置 | 已做 | R4、R6、R7、R10、R11 | `test/e2e-login.test.mjs`、`test/e2e-logout.test.mjs`、`test/e2e-detect.test.mjs` |
| 登入與登出先後呼叫時以後呼叫者為準,結果不隨完成先後與登入取得令牌之時點而變;令牌之寫入與清除只有一處,登出後不留令牌於記憶體;連續登出共用同一請求(同一實例) | 已做 | R22 | `test/unit-tokenOrder.test.mjs`(TO1–TO7)、`test/unit-token.test.mjs`(TK1–TK5、TK8、TK8b、TK10、TK11)、`test/e2e-logout.test.mjs`(O8、O8b) |
| 多實例各以建構時之設定為準;同一 `keyGlobal` 而專案不同者於建構時拒絕;鍵名以字面使用 | 已做 | R23 | `test/unit-token.test.mjs`(MI1–MI5)、`test/unit-options.test.mjs`(O10、O10b) |
| localStorage 無法存取時以 `{text, msg}` 經結果回呼回報 | 已做 | R24 | `test/unit-token.test.mjs`(TK6–TK7b) |
| 登入驗證結果只認 `success` | 已做 | R25 | `test/unit-token.test.mjs`(TK9)、`test/e2e-login.test.mjs` |
| 回呼回傳有 `then` 方法之物件者皆等待其結果(9 處);同步回傳者不延後 | 已做 | R26 | `test/unit-callbackWait.test.mjs`(CW1–CW6) |
| detect 生命週期(停止函數、取代、任一實例 logout 時停止同一專案全部實例者) | 已做 | R12 | `test/e2e-detect.test.mjs`、`test/e2e-logout.test.mjs`(B4-O、B4-O2)、`test/unit-token.test.mjs`(MI6、MI7) |
| detect 容許短暫中斷(`timeErrorTolerant`、`procError`、`procRecover`):只容許無從得知令牌是否有效者,以累計之經過時間計,只計頁面實際在執行之時間(停頓只計一個週期),一直沒有回應者於已用時間過半時先呼叫 `procError` | 已做 | R19 | `test/unit-detectTolerant.test.mjs`、`test/e2e-detectTolerant.test.mjs` |
| 公開函式與 opt 鍵(getUrl、keyGlobal、timeWaitAnimation、defToken、apiName、retry 等);選項一律經 `getOptReader` 讀取,無效取預設;決定令牌送往何處之 `urlForVerify`、`apiName`、`apiNameForVerify` 給了而無效即於建構時拋錯 | 已做 | R20 | `test/e2e-options.test.mjs`、`test/unit-options.test.mjs` |
| 網址佔位以字面全部取代,令牌編碼後才併入網址;`{base}` 為目前頁面所在資料夾之網址 | 已做 | R21 | `test/unit-options.test.mjs`、`test/e2e-options.test.mjs`(P9、P10) |
| README 與 JSDoc 與實作一致 | 已做 | R9 | `test/unit-docs.test.mjs` |
| 測試埠一律由作業系統配發:所有監聽都是 `listen(0)`,實際埠取自 `server.address().port`,網址與斷言由實際埠衍生,每個會監聽的測試檔印 `[案名] [e2e-port] 實際埠 N(作業系統配發)`;`api-httpGet` 之「拒絕連線埠」為 `listen(0)` 取埠後關閉並以連線確認 `ECONNREFUSED`;無固定基準埠、無保留埠、無行程表驗證、不下殺 | 已做 | R16 | `test/unit-noFixedPorts.test.mjs`(PN-000–PN-006,原始碼靜態掃描);`test/e2e-*.test.mjs` 經 `setupE2e`、`test/api-httpGet.test.mjs` 自行取得實際埠 |
| 測試之瀏覽器啟動一律經 w-playwright:單一出口 `test/tools/e2eLib.mjs` 之 `launchChromium(opt)` = `wpw.launchChromium({ ...opt, autoInstall: false })`(2026-11-25 起啟動不安裝,取得見下列 R18 列;devDependency `w-playwright` ^1.0.1,實裝版本見 `node_modules/w-playwright/package.json`);只啟動無頭(headless shell),不啟動真 Chrome／Edge／完整 Chromium;`src`、`toolg`、`package.json` 無直接 Playwright 匯入與宣告;README 有 Testing 節(安裝、`ensureChromium()`、離線、守門參數與原因) | 已做 | R17 | `test/unit-pwOnly.test.mjs`(PO0–PO4,靜態盤點)、`test/unit-wpwWiring.test.mjs`(W1–W3,`setBrowserTypeForTest` 接線與 `next()` 真路徑) |
| 首次取得 Playwright 受管瀏覽器:`test/tools/e2eLib.mjs` 匯出 `PW_INSTALL_BUDGET_MS`(900000)與同行程只做一次之 `ensureE2eBrowser()`(`wpw.ensureChromium({ timeout: PW_INSTALL_BUDGET_MS })`;逾時於同行程記憶、其他失敗重試;印 `[e2e-browser]` 開始／真下載／完成／失敗診斷行);`setupE2e` 之第一個 `before`(`ensureBrowser`:`this.timeout(PW_INSTALL_BUDGET_MS + 60000)` 後 `await ensureE2eBrowser()`)獨立於第二個 `before`(`buildAndServe`:建置、起假伺服器,仍 180000) | 已做 | R18 | `test/unit-pwInstall.test.mjs`(PI0–PI7)、`test/unit-wpwWiring.test.mjs`(W4)、`test/unit-pwOnly.test.mjs`(PO4);空瀏覽器目錄下平行全套之實跑見最近一次驗證 |
| 建置:`toolg/gDistRollup.mjs` 依 dspec 標準寫法(`'./src'`、`'./dist'`,選項寫於本檔);UMD 自足、無未解析引用 | 已做 | R2、R3、R14 | `test/unit-build.test.mjs`(副本並指定 cwd 執行 toolg 腳本) |

## 已知缺口與待辦

- R15 另案:讀完 `?token=` 不清網址;`params` 值非字串時 `getUrl` 拋 TypeError;caniuse-lite 更新;wsemi `isDev()` 之 `if (location)` 防護無效(主控記為 wsemi 另案).
- 登入等待期間,網址之令牌於登出完成之前即被移除且 localStorage 亦無令牌者,登入以「登入時無效令牌」回報而非已被取代(R22〈已知限制〉).
- 登入與登出之先後(R22)只於同一頁面之同一份模組內判定:其他分頁、使用端直接改寫 localStorage、同一頁面載入兩份本套件者不在內.共用登出請求只限同一實例.
- 專案狀態(R22 之 `sessions`)每個用過之專案名稱保留一筆至頁面關閉,沒有移除之介面;專案名稱須為固定少數(README 已載明).
- 令牌含不成對之代理字元時 `getUrl` 拋 URIError;沒有令牌時 `getUrl` 之 `{token}` 為 `null` 字樣(兩者接受不改,見 R15).
- 容許中斷(R19):分頁在背景時短於「週期加 90 秒」、可見時短於「週期加 5 秒」之停頓分不出來而照計(已用時間達容許時間時每次中斷另延後一次判定,延後用掉後於恢復之前再次短暫睡眠者沒有保護);容許時間不大於兩個輪詢週期者,請求在途時停頓而該間隔未超過兩個週期時,伺服器正常仍可能登出(建議值與預設週期不受影響);睡眠以假時鐘或對話框模擬,未以真實裝置睡眠實測;背景分頁節流以相隔 1 分鐘之觸發模擬,分頁隱藏以改寫 `visibilityState` 模擬,未以真實背景分頁實測.
- 只測 Chromium;Firefox/Safari 未測.
- 瀏覽器啟動(R17):①`node_modules/playwright` 仍由 `w-package-tools-e2e` 1.0.32 傳遞帶入,待其改版移除 `playwright` 後消失,屬該套件之遷移輪;②Linux 缺系統相依時不自動 `install-deps`(w-playwright 之 `installDeps` 預設關,原 `w-package-tools-e2e` 之 `launchChromium` 會自動裝),本套件測試在 Windows 執行故未受影響;③有頭與真 Chrome／Edge 本套件不用,故未驗.
- 首次取得瀏覽器(R18):①等候安裝鎖者受 Playwright 自身鎖重試上限約束(約 8 分鐘,讀自其原始碼,未以慢網路實測),持鎖者下載超過此時間時等候者以離開碼 1 失敗(不等滿 15 分鐘預算);②`ensureChromium` 每次會在瀏覽器目錄內取鎖並寫 `.links`(讀自 Playwright 原始碼,未實測唯讀目錄),故離線複製之瀏覽器目錄須可寫;③真下載計數依賴 Playwright 之 `Downloading` 輸出,`npm_config_loglevel` 為 `silent`／`error`／`warn` 時恆為 0,須以目錄產物核對;④W4 讀 mocha 內部欄位(`_beforeAll`、`hook.fn`、`hook.timeout()`,mocha 12.0.3 皆存在),結構改變時測試轉紅(不會空過);⑤w-playwright 尚未匯出建議之安裝預算常數,匯出後改取該值(已回饋,見 `sgud/feedback/feedback.md`);⑥只驗 Windows,Linux 之 `installDeps` 未開.
- 測試埠:未驗證「作業系統配發之埠是否可能與他人以特定位址綁定之同埠共存」(Windows 位址共存,僅機率問題,全部實測未見);未在非 Windows(POSIX)下實測;本套件無畫面含埠之流程、無標準圖.
- 受版控之 `dist/` 與 `docs/` 由發布流程重產.
