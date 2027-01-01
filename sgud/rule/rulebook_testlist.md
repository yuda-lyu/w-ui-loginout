# 規則帳本:測試清單

本檔為 `rulebook.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## 測試清單(由 R1–R14、R16–R26 衍生)

主機:正式模式 `127.0.0.1`,開發模式 `localhost`(標 dev 者).

| 檔案 | 編號 | 情境 | 斷言要點 | 規則 |
|---|---|---|---|---|
| unit-imports | I1 | src 裸引用皆宣告 | 套件名在 dependencies,或在「自有套件自帶」清單且提供者確實列為相依 | R1 |
| unit-imports | I2 | src 裸引用與相對引用皆可解析 | `import.meta.resolve` 成功、相對檔存在 | R1 |
| unit-imports | I3 | src 無除錯輸出 | 去除註解後無 `console.*(` | R13 |
| unit-build | B0 | 副本並指定 cwd 執行 `toolg/gDistRollup.mjs` | 離開碼 0、log 含 `transpiling: WUiLoginout.mjs`、dist 恰為 `w-ui-loginout.umd.js` 與 `.map` | R14 |
| unit-build | B1 | 同上之建置輸出 | 無 UNRESOLVED_IMPORT/MISSING_GLOBAL_NAME 警告、log 無 `invalid runin` | R2、R14 |
| unit-build | B2 | UMD 標頭 | `module.exports=x()` 無參數、標頭無 `require(` | R3 |
| unit-build | B3 | Node 載入 | `require` 建出之 UMD、`import` src 皆得 function | R4 |
| unit-build | P1 | 建構子 site 無效 | `wui('')`、`wui()` 拋 `invalid site: must be a non-empty string` | — |
| unit-docs | DC1–DC4 | README/JSDoc | 範例鍵在 params、全域名、dev 連結、params 型別、detect 回傳、錯誤物件說明 | R9 |
| unit-docs | DC5、DC6 | 容許中斷與破壞性變更之說明 | README 與 JSDoc 載明建議值、停頓之界線、到時多等一次與晚於容許時間之上限、procError 之門檻、可容許之狀態碼、暫時無法判定之回覆由 procCheckToken 回傳真值;README 之 Breaking changes 逐項列出 | R9、R19–R21 |
| unit-docs | DC7 | 範例之登出網址 | README 與 JSDoc 之 w-web-sso 登出網址為 `sso/api/logoutByToken` | R9 |
| unit-detectTolerant | T1–T3 | 中斷短於、達到容許時間,多次短中斷 | procLogout 次數與時刻、最後一次之錯誤、不累計;不同週期之到達時刻相同;週期長於 1 分鐘 | R19 規則 4、5 |
| unit-detectTolerant | T4、T9、T9b | 令牌被清除(閒置、請求懸置、procCheckToken 等待中) | 下一週期即通知,不等在途者 | R19 規則 3 |
| unit-detectTolerant | T5、T6、T13–T13c | 狀態碼逐一;同輪之明確回覆 | 400、401、403、404、500、501、505 立即;408、429、502、503、504 可容許 | R19 規則 2 |
| unit-docs | DC12–DC14 | 登入與登出之結果、`params` 之鍵、開發模式、晚於 1.0.113 之變更 | README 與 JSDoc 載明 `afterLogin`、`afterLogout` 收到 `{state, data}`、`procLogout` 須回傳真值、內建流程讀取之鍵恰為兩個、令牌 `error` 視為無效 | R9、R22、R23 |
| unit-docs | DC10、DC11 | 驗證結果之說明、晚於 1.0.112 之破壞性變更 | README 與 JSDoc 載明 `state` 為 `error` 者之訊息;登出停止全部實例之偵測、登入等待期間之登出 | R9、R12、R22、R25 |
| unit-docs | DC8、DC9 | 數值上限、晚於 1.0.111 之破壞性變更 | README 與 JSDoc 載明 `retry`、`timeErrorTolerant` 之上限;Breaking changes 逐項列出;JSDoc 載明登入被取代之固定訊息與 `keyGlobal` 之限制 | R9、R20、R22、R23 |
| unit-detectTolerant | T13d–T13f | 同一輪先有明確之錯誤;已收到狀態碼而本文中斷 | 以最近一次之明確錯誤通知;未設定容許時間者為最後一次之錯誤;非 2xx 而本文中斷者立即停止 | R5、R19 規則 1、2 |
| unit-detectTolerant | T7–T7c | 未給、0、無效值、數字字串 | 行為同不容許,不呼叫 procError 與 procRecover | R19 規則 1 |
| unit-detectTolerant | T8–T8g | 請求懸置 | 到時通知恰一次、單一請求、已用時間達容許時間之一半即 procError(恰為一半、容許時間短於一個週期)、先錯誤後懸置、重試懸置、回應較慢、恢復後之新中斷 | R19 規則 4、6 |
| unit-detectTolerant | T10–T10f | 睡眠、背景節流、校時 | 停頓不計入而接續累計、每分鐘一次不視為停頓且到時多等一次觸發、系統時間前後調整一天不影響 | R19 規則 5 |
| unit-detectTolerant | T11–T12b、T14、T15 | 兩回呼之次數與先後、拋錯、停止、procCheckToken 拋錯與略過 | 見 R19 規則 6–8 | R11、R12、R19 |
| unit-detectTolerant | T16、T16b | 頁面可見而停頓 35、60、85 秒,計時器先或回應先;停頓後連續失敗 10 秒 | 伺服器正常者無任何通知;失敗後恢復者 procError 與 procRecover 各一次,不登出 | R19 規則 5、6 |
| unit-detectTolerant | T16c | 可見、隱藏、兩種切換、無從得知可見與否,各取界線內、恰等、超過 | 5 秒或 90 秒之界線;超過者該間隔只計一個週期 | R19 規則 5 |
| unit-detectTolerant | T16d、T16e | 反覆停頓而伺服器一直離線;背景每分鐘觸發一次 | 於有限次觸發內到時;恰一次,不早於容許時間,不晚於容許時間加兩次觸發之間隔 | R19 規則 5 |
| unit-detectTolerant | T16f–T16h | 已用時間達容許時間而距上一次觸發超過兩個週期 | 延後一次、每次中斷至多一次、失敗先於或晚於計時器之結果相同、恰兩個週期者不延後 | R19 規則 5 |
| unit-detectTolerant | T16i | 分頁隱藏(含睡前可見)、睡前一輪已失敗而睡眠 35、60、85 秒 | 喚醒後該輪失敗不登出;下一輪成功即恢復,仍失敗才登出 | R19 規則 5 |
| unit-detectTolerant | T16m | 同上而喚醒後計時器先補觸發一次,下一次於 0.5、1、1.5 秒後 | 自補觸發起滿一個週期前不登出;其後成功即恢復,仍失敗才登出 | R19 規則 5 |
| unit-detectTolerant | T16j、T16k | 已判為停頓之間隔 | 請求在途者延後一次(輪詢週期不短於容許時間而伺服器正常者不登出);閒置者不延後,也不用掉該次中斷之延後 | R19 規則 5 |
| unit-detectTolerant | T16l | 每輪在途時皆停頓、失敗先於計時器處理而伺服器一直離線 | 於有限次觸發內到時 | R19 規則 5 |
| unit-options | O1–O3 | 選項之有效範圍與無效值 | 計時器實際收到之毫秒數、請求次數、請求網址 | R20 |
| unit-options | O3b、O3c | 決定令牌送往何處之三鍵 | 無效值(含讀取時拋錯)於建構時拋錯且訊息不含該值、不寫 window、不送請求;未給與空字串之處置;有效值即為送往之處 | R20 |
| unit-options | O4、O4b | 設定物件之種類、未給 | 非一般物件者建構時拋錯,login、logout、detect 視為未給;未給與 null 取預設 | R20 |
| unit-options | O5b | 以檔名、資料夾、埠號不同之頁面網址開頁 | `{base}`、`{baseNoPort}` 皆為頁面所在資料夾;登入驗證實際送往之網址 | R21 |
| unit-options | O5–O9 | 佔位取代與令牌編碼 | 全部出現處、字面取代、TypeError、伺服器端解析得原令牌 | R21 |
| unit-options | O10c | `params` 給範例之三鍵與由本套件填入之鍵 | 內建流程只送出驗證、檢查、登出三種請求;三鍵由 `getUrl`、`getValue` 取用;後者不採用使用端所給者 | R9、R23 |
| unit-options | O10、O10b | `keyGlobal` 與 `params` 之鍵含「.」「[」 | 登入、偵測、登出、取值皆照常;只存取本專案之 localStorage 鍵 | R23 |
| unit-options | O11、O12 | 驗證端點已含查詢字串;網址為純空白 | 令牌以 `&` 接上;不送出請求 | R7、R20、R21 |
| unit-options | O13–O18 | defToken、timeWaitAnimation、params、getApi 之路徑、site、讀取次序、`debug` 之提示 | 開發模式實際送出之令牌;一般物件之判定;無效者之訊息;`debug` 最後讀且每鍵一次;改用預設者各有一則提示,標明所屬函數、鍵名與應有之種類 | R7、R20 |
| unit-token | TK1–TK5 | 登入未完成時登出或再次登入;登出未完成時登入 | 成敗 × 完成先後逐格;固定訊息恰一次;localStorage 之值;以專案為單位 | R22 |
| unit-token | TK6–TK7b | localStorage 無法寫入、無法讀取 | `{text,msg}` 經結果回呼回報,不 reject | R24 |
| unit-token | TK8、TK8b | 連續登出 | 請求數、各自之回呼、完成後再次登出照常送出 | R22 規則 5 |
| unit-token | TK9 | 驗證結果之各種形式 | 只有 success 且 msg 有內容者成功 | R25 |
| unit-token | TK10 | 登入後登出(獨立行程取堆積快照) | 登出前查得到令牌,登出後 0 處 | R22 規則 7 |
| unit-token | TK11 | 開發模式之令牌 `error` | 不送驗證請求;該令牌已由較早之登出登出者以已被取代回報;正式模式照常驗證 | R22 規則 4 |
| unit-token | TK12 | logout 之 procLogout 之各種回傳值 | 真值成功,假值與沒有回傳者為登出失敗,令牌皆清除 | R10、R11 |
| unit-token | MI6、MI7 | 多實例之偵測 | 任一實例登出即全部停止且無回呼,他專案照常;重複呼叫只取代自己者,登出後可重新偵測 | R12 |
| unit-token | MI8 | 偵測由停止函數或該實例自己之登出停止後(獨立行程以弱參照查) | 該次之回呼於停止前留著、停止後可回收 | R12 |
| unit-tokenOrder | TO1 | 起跑順序 × 令牌異同 × 令牌來源 × 登出完成之時點 × 登出成敗,48 格 | 逐格列出登入之結果、回呼與 localStorage | R22 規則 4 |
| unit-tokenOrder | TO4b、TO4c、TO5b | 登出完成後網址之令牌才被移除;清除時已沒有令牌;清除時讀取拋錯 | 以清除當時會取得之令牌計,正式與開發模式皆同;無可留下者為無效令牌;登出照常完成 | R22 規則 4、R24 |
| unit-tokenOrder | TO2–TO6 | 沒有令牌之登出;兩個較早之登出;令牌讀取之先後;讀取拋錯;不多讀 localStorage | 見各案名 | R22 規則 4、R24 |
| unit-tokenOrder | TO7 | 隨機登入與登出 3,000 局 | 逐事件與模型相同;全部起跑後才完成者,最後之 localStorage 只取決於最後一次呼叫 | R22 |
| unit-token | MI1–MI5 | 多實例 | 同鍵不同專案拋錯;各用自己之網址、令牌與 localStorage 鍵 | R23 |
| unit-callbackWait | CW1 | 9 處回呼 × 回傳同步值、原生 Promise、只有 `then` 之物件、有 `then` 與其他方法之物件、有 `then` 之函數、自設標籤之 Promise 子類 | 須等待者以最終結果為結果(procCheckToken、procLogout 含最終為假值者),恰啟動一次 | R26① |
| unit-callbackWait | CW2 | 同上須等待者,完成時點由測試控制 | 完成前不進行其後之步驟 | R26① |
| unit-callbackWait | CW3 | 同步拋錯、各種須等待者之拒絕、讀取 `then` 即拋錯 | 流程內回呼走錯誤通道,結束通知使流程以原值 reject | R26③、R11 |
| unit-callbackWait | CW4 | 同步回傳者之時序 | 其後之步驟比回傳已完成之原生 Promise 者早一個微任務 | R26② |
| unit-callbackWait | CW5 | procCheckToken 回傳沒有 `then` 方法之物件或函數 | 為真值,偵測繼續 | R26② |
| unit-callbackWait | CW6 | procCheckToken 回傳只有 `then` 之物件而久未完成 | 期間不重疊檢查;期間停止者其後之結果不呼叫任何回呼 | R26①、R12 |
| e2e-detectTolerant | N1–N9 | 真瀏覽器之中斷與恢復、到時、懸置、他分頁登出、401、未給選項、睡眠、停止、登出 | 回呼之先後與次數、請求數、localStorage | R19 |
| e2e-detectTolerant | N10–N10c | 真瀏覽器之對話框擋住頁面長於容許時間(真實時間,縮小週期與容許時間) | N10 停頓短於判定停頓之界線:延後一次判定,不登出,關閉後繼續檢查;N10b 停頓長於界線:無任何通知;N10c 分頁隱藏而該輪剛失敗時停頓:恢復後第一輪仍失敗不登出,下一輪成功即恢復 | R19 規則 5 |
| api-httpGet | H1–H10 | httpGet 語意 | 見 R5 ①–⑧ 逐點 | R5 |
| e2e-login | L1–L4、L7–L8、L10 | 成功與伺服器判定之失敗 | text 原文、`{token,user}`、LS、請求路徑與 Accept | R4、R6 |
| e2e-login | L1b | 以 `/app/index.html` 開頁 | 登入成功,驗證請求之路徑同以 `/app/` 開頁者 | R4、R21 |
| e2e-login | L2、L9(dev 與正式) | 缺 token、`?token=error` | defToken、不送請求 | R4 |
| e2e-login | L3 | LS 有 token | 成功 | R6 |
| e2e-login | L5、L6 | 500、網路錯誤 | msg 字串 `Error: ...`,不含網址 | R5、R10 |
| e2e-login | L-hang | 驗證請求不回應 | 觀察窗內無任何結果回呼 | R5⑧ |
| e2e-login | B2-L、B3-L | afterGetUser 拋錯 / loginSuccess 拋錯 | `{text:'登入時發生例外'}` / login() reject 原錯誤且 LS 已寫 | R10、R11 |
| e2e-logout | O1–O7 | 登出各路徑 | text 原文、procLogout 收到之回應形狀、LS 清空、請求數 | R5、R6、R7 |
| e2e-logout | B2-O、B3-O | procLogout 拋錯 / logoutSuccess 拋錯 | `{text:'登出時發生例外'}` / logout() reject 原錯誤且 LS 已清 | R10、R11 |
| e2e-logout | B2-O2 | 流程中非回呼之例外(params.logOut 非字串) | `{text:'登出時發生例外', msg:TypeError}` | R10 |
| e2e-logout | B4-O | 偵測中登出 | 登出後不再有 checkToken 請求與 detect 回呼 | R12③ |
| e2e-logout | B4-O2 | 偵測中由同一專案之另一實例登出 | 同上 | R12③ |
| e2e-logout | O8、O8b | 登出未完成時再登入,登出於登入等待期間完成(網址仍帶令牌;令牌只在網址而登出後即被移除) | 登入以固定訊息不生效,LS 維持清空 | R22 規則 4 |
| e2e-detect | D1–D3、D5 | 401(1+3 次)、LS 被清(他分頁登出)、procCheckToken 回 false、網路錯誤 | procLogout 參數、請求次數、失敗後停止 | R5、R12④ |
| e2e-detect | D4 | 未設 checkToken | detect() reject、無輪詢請求、無回呼 | R7 |
| e2e-detect | B2-D、B3-D | procCheckToken 拋錯 / procLogout 拋錯 | `{text:'驗證令牌時發生例外'}` / 未處理之 rejection | R10、R11 |
| e2e-detect | B2-D2 | 啟動時之例外(params.checkToken 非字串) | `detect()` reject `{text:'驗證令牌時發生例外', msg:TypeError}`、無請求 | R10 |
| e2e-detect | B4-S、B4-F、B4-R | 停止、停止時有進行中之一輪、重複呼叫 | 停止後無請求無回呼;取代語意 | R12 |
| e2e-options | P2–P8 | 公開函式與 opt 鍵 | getUrl 佔位符、parseUrl 等、keyGlobal、timeWaitAnimation、defToken、apiName/apiNameForVerify、retry、回呼 promise 之 await | — |
| e2e-options | P9、P10 | 佔位重複出現、令牌含網址保留字元 | getUrl 全部取代;登入驗證(兩種端點)、檢查令牌、登出時伺服器收到原令牌 | R21 |
| e2e-options | P11 | 決定令牌送往何處之三鍵無效 | 建構時拋錯,伺服器未收到任何帶令牌之請求 | R20 |
| unit-noFixedPorts | PN-000 | 掃描範圍、規則與註解遮罩自測 | 範圍含 `fakeServer.mjs`、`e2eHelpers.mjs`、`api-httpGet.test.mjs`、`pages/app.html` 等且 `.listen(` 站點 ≥ 2;各規則對已知正例必抓、已知反例不抓;註解內字樣不計,字串、正則、範本內之 `/*`、`//`、引號不使其後之程式被誤判為註解 | R16 |
| unit-noFixedPorts | PN-001 | 所有 `.listen(` | 第一個引數皆為字面 `0`(`0 + x`、`0 \|\| x`、`{port}`、變數、字串 `'0'` 皆違規) | R16 規則 1 |
| unit-noFixedPorts | PN-002、PN-003、PN-004 | 固定埠字面 | 無 `host:埠` 字面、無埠命名(大小寫不拘)之數字指定與範本運算式內之純數字、無引號包住之 4–5 位純數字字串與舊段 84xx 字面 | R16 規則 1、4 |
| unit-noFixedPorts | PN-005 | 舊機制殘留 | 無 `reserveE2ePorts`、`reserveTestPorts`、`reservePorts`、`listenReserved`、`verifyListening`、`TEST_PORTS`、`selfCheck`、`__self`、`listenerPids`、`describePortOwners`、`E2E_PORT_*`、`portChild`、`e2ePorts` 字樣;`e2ePorts.mjs`、`portChild.mjs`、`unit-e2ePorts.test.mjs` 不存在 | R16 規則 2 |
| unit-noFixedPorts | PN-006 | 會監聽之測試檔(呼叫 `.listen(` 或 `startFakeServer(`) | 皆印 `[案名] [e2e-port] 實際埠 N(作業系統配發)`(註解掉者不算) | R16 規則 5 |
| unit-pwOnly | PO0 | 盤點有效性(防空集合) | `src`、`test`、`toolg` 皆有掃描檔且總數 ≥ 10;正則對靜態 import、動態 import、require、`playwright/…` 深層、反引號寫法皆命中,對 `w-playwright`、`playwright-extra`、註解、一般字串不命中 | R17 規則 1 |
| unit-pwOnly | PO1 | 無直接匯入 | `src`、`test`、`toolg` 命中 0 | R17 規則 1 |
| unit-pwOnly | PO2 | package.json 宣告 | 四種依賴類別皆無 `playwright`／`playwright-core`;`devDependencies['w-playwright']` 為 `^1.0.1` 且不在 `dependencies`;實裝版本主版 1 且不低於 1.0.1 | R17 規則 1、4 |
| unit-pwOnly | PO3 | 啟動點全集 | `wpw.launchChromium(`／`launchChromiumPersistent(` 只在 `test/tools/e2eLib.mjs` 一處;無舊啟動路徑之深層匯入;無 `chromium.launch(` 等直接啟動 | R17 規則 2 |
| unit-pwOnly | PO4 | 單一出口寫法 | `e2eLib` 為 `wpw.launchChromium({ ...opt, autoInstall: false })`;`e2eHelpers` 經 `e2eLib` 啟動且只呼叫一次 | R17 規則 2、R18 規則 3 |
| unit-wpwWiring | W1 | `setupE2e` 的 `beforeEach` 經 w-playwright | 替身被呼叫 1 次、`env.browser` 為替身回傳者;選項無通道與執行檔、`headless:true`;`args` 恰一個 `--disable-features` 且為最後元素,含守門與 Playwright 預設功能;`ignoreDefaultArgs` 去掉預設那一串;`autoInstall` 不轉傳給 Playwright | R17 規則 2、3 |
| unit-wpwWiring | W2 | 出口原樣傳入呼叫端選項 | `timeout`、`args`(`--lang=en-US`)保留,呼叫端自給之 `--disable-features=Translate` 併入同一串且仍恰一串 | R17 規則 2 |
| unit-wpwWiring | W3 | `next()` 真路徑 | 合併後選項真啟動 headless shell,可 `newPage`/`setContent`/讀取,`version()` 有值;替身確被呼叫 1 次 | R17 規則 2、3 |
| unit-wpwWiring | W4 | `setupE2e` 之取得瀏覽器 `before` | 恰兩個 `before`:第一個(去註解後之原始碼)先 `this.timeout(PW_INSTALL_BUDGET_MS + 60000)` 再 `await ensureE2eBrowser()`(設時限前無 `await`),執行後之 hook 實際時限不短於 `PW_INSTALL_BUDGET_MS + 60000`;第二個(建置)不含取得且時限 180000 | R18 規則 2 |
| unit-pwInstall | PI0 | 測試接縫自測 | 每個以查詢字串匯入之全新 `e2eLib` 實例記憶獨立,且皆經同一個 `wpw`(替身看得到各實例之呼叫) | R18 |
| unit-pwInstall | PI1 | 時限取預算 | `ensureChromium` 收到之 `timeout` 即 `PW_INSTALL_BUDGET_MS`(不缺、不另寫字面);預算 ≥ 600000;不改預設種類 | R18 規則 1、4 |
| unit-pwInstall | PI2 | 同行程只取一次 | 5 個並行呼叫共用同一 Promise、只觸發 1 次 `ensureChromium`;完成後再呼叫不重做 | R18 規則 1 |
| unit-pwInstall | PI3 | 非逾時失敗不記憶 | 失敗原錯誤(含 `code`)原樣 reject 並印一行含 `code` 與安裝子行程輸出尾段之診斷;下次呼叫重試;成功後不再重做 | R18 規則 1 |
| unit-pwInstall | PI7 | 逾時失敗於同行程內記憶 | 逾時(`E_INSTALL`、訊息含 `timed out`)後連續 3 次呼叫皆以同一錯誤 reject,`ensureChromium` 只被呼叫 1 次 | R18 規則 1 |
| unit-pwInstall | PI4 | 真下載可由輸出點算 | `install-output` 內每個 `Downloading … from` 計一項並印一行(不印網址),進度行與其他標籤不計;完成行含項數 | R18 規則 5 |
| unit-pwInstall | PI5 | 啟動不安裝 | `launchChromium` 傳給 `wpw.launchChromium` 之選項 `autoInstall` 恆為 `false`(呼叫端給 `true` 亦被覆蓋),其餘選項原樣 | R18 規則 3 |
| unit-pwInstall | PI6 | 站點全集(靜態) | `wpw.ensureChromium(` 只在 `e2eLib`;`src`、`test`、`toolg` 無 `autoInstall: true`(自身樣本除外);直接 `await launchChromium(` 之測試檔皆經 `setupE2e`;`e2eHelpers` 去註解後恰一處 `ensureE2eBrowser(` 且為 `await` | R18 規則 1、3 |
