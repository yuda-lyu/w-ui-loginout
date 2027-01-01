# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

> 狀態:**定案(2026-10-14 run02,依主控複審之裁示)**.方案 C(原生 fetch);B1–B4 本輪修(R7、R10–R12);除錯輸出移除(R13);建置腳本依 dspec〈自有套件之發布與建置腳本〉(R14;2026-11-02 撤共用設定檔);另案事項見 R15;測試埠一律由作業系統配發(`listen(0)`)見 R16(2026-11-05 ul309b);Chromium 系瀏覽器之啟動一律經 w-playwright 見 R17(2026-11-13 pm-uil);首次取得 Playwright 受管瀏覽器集中於共用工具、時限對齊安裝預算見 R18(2026-11-25 tul632);detect 之容許中斷、選項讀取、網址佔位與令牌編碼見 R19–R21(2026-12-25);登入與登出之先後、多實例、localStorage 存取失敗、驗證結果之判定見 R22–R25(2026-12-28);登入等待期間之登出、同一專案全部實例之偵測隨登出停止見 R22、R12(2026-12-29);登出清除前所留之令牌不分來源、開發模式之令牌 `error`、專案名稱固定見 R22、R23,結果與 `params` 鍵之說明見 R9(2026-12-31).各條「修前」為 2026-10-14 實測(審計第 1 次),「測試」欄為對應測試檔與案例編號.全盤產物:`./tmp/w-ui-loginout-全盤.md`.

## 分冊索引

2026-12-30 起依類型分冊(只搬移,條號、節號、標題與內容不變).他處所引之「rulebook.md 之某條」依下表找到所在之檔.新增時編號續用、寫入所屬分冊,並更新本表.

| 檔 | 內容 | 條號或節 |
|---|---|---|
| `rulebook.md`(本檔) | 軸;單一擁有者;R1 src 之裸引用皆已宣告且可解析;R2 建置零未解析警告;R3 UMD 自足;R4 每種承諾之使用方式皆可載入;R9 文件與實作一致;R13 src 不得殘留除錯輸出;R14 建置腳本;R15 另案(記錄) | 〈軸〉、〈單一擁有者〉、R1～R4、R9、R13～R15 |
| `rulebook_flow.md` | R5 發 GET 請求只有一個出口;R6 localStorage 鍵格式為公開契約;R7 請求前檢查網址設定;R8、R10 對外錯誤一律 `{text, msg}`;R11 回呼拋錯之處置;R12 detect 之生命週期;R19 detect 之容許中斷;R20 選項一律經 getOptReader 讀取;R21 網址佔位與令牌編碼;R22 登入與登出先後呼叫時以後呼叫者為準;R23 多實例;R24 localStorage 存取失敗;R25 登入驗證結果只認 success;R26 等待回呼之回傳值者以有無 `then` 方法判定 | R5～R8、R10～R12、R19～R26 |
| `rulebook_test.md` | R16 測試埠一律由作業系統配發;R17 Chromium 系瀏覽器之啟動一律經 w-playwright;R18 首次取得 Playwright 受管瀏覽器;e2e 落地映射(服務與 port、契約映射、已知缺口) | R16～R18、〈e2e 落地映射〉 |
| `rulebook_testlist.md` | 全部測試檔之案例編號、情境、斷言要點與對應規則(由 R1～R14、R16～R26 衍生) | 〈測試清單〉 |

## 軸

| 軸 | 成員(由系統推導) | 來源 |
|---|---|---|
| 使用方式 | U1 瀏覽器 `<script>` 載 UMD(全域 `window['w-ui-loginout']`);U2 打包工具引用 `w-ui-loginout/src/WUiLoginout.mjs`(下游三者皆此);U3 打包工具引用套件名(`main`);U4 Node `require(main)`(只載入);U5 Node `import` src(只載入);U6 AMD(不承諾) | `package.json` main、README、下游 `src/App.vue` |
| 對外 API | parseUrl、getTokenFromUrl、getToken、getValue、getUrl、getApi、login、detect、logout | `src/WUiLoginout.mjs` 回傳物件 |
| 網路函式 | getApi、login(經 getApi 或 urlForVerify)、logout、detect | 同上 |
| 模式 | 開發(`location.href` 含 `localhost`,wsemi `isDev`)/ 正式 | `node_modules/wsemi/src/isDev.mjs` |
| token 來源 | URL `?token=` 優先,其次 localStorage `${site}:userToken`;開發模式缺 token 用 defToken | `src/WUiLoginout.mjs` getToken、login core |

## 單一擁有者

| 事項 | 擁有者 |
|---|---|
| 發 GET 請求 | `src/httpGet.mjs` 之 `httpGet`(R5);其他處不得直接呼叫 fetch/axios |
| localStorage 鍵格式 `${site}:userToken` | 公開契約(下游 w-web-task `src/components/Rail.vue` 直接寫入),不可改 |
| 對外錯誤物件 `{text, msg}` | login/logout/detect 之 core;非預期例外之包裝(R10) |
| localStorage 令牌之寫入與清除 | 實例內 `setToken()`(R22);login、logout 皆經它,detect 只讀 |
| 登入與登出之先後 | 模組層 `sessions`,以專案(site)為單位(R22) |
| 實例之設定 | 建構時所建之 `conf`(R23);各函數不經 `window` 取用 |
| 進行中之 detect | 模組層 `sessions` 內之 `detects`(R12),以專案(site)為單位、以各實例之 `conf` 為鍵,每個實例至多一筆;detect 重複呼叫、停止函數、logout 皆經它 |
| 建置腳本 | `toolg/gDistRollup.mjs`(R14);依 dspec〈自有套件之發布與建置腳本〉,選項寫於本檔;測試以副本並指定 cwd 執行之 |

## R1 src 之所有裸引用皆已宣告且可解析

- **規則**:`src/*.mjs` 之每個裸引用,其套件名須列於 `package.json` 之 `dependencies`(或 `peerDependencies`);唯一例外為自有套件已自帶之相依(全域規範 §7),須列於下方「刻意不套」並寫明由誰提供.
- **理由**:未宣告之引用只在使用端剛好有該套件(hoist)時可解析;webpack 對之為建置錯誤,rollup 只警告並當 external,UMD 因而依賴不存在之全域.
- **盤點指令**:Grep `^import .* from '([^./][^']*)'` 於 `src/`,取套件名(`@scope/name` 或第一段),對照 `package.json` 之 dependencies;解析以 `node --input-type=module -e "import('<spec>')"` 於 repo 根驗證.
- **站點全集(修前 2026-10-14,12 項)**:`axios`(未套:未宣告、不可解析);`lodash-es/get.js`(刻意不套:由 wsemi ^1.9.16 之 dependencies 提供,§7);`wsemi/src/` 下 isDev、isestr、ispint、iseobj、isp0int、isfun、ispm、cint、delay、pmConvertResolve(已套).修後:移除 axios,新增相對引用 `./httpGet.mjs`(相對引用須指向存在之檔案).
- **測試**:`test/unit-imports.test.mjs`(靜態掃描 + 解析;修前因 axios 紅).

## R2 建置零「could not be resolved」與零「No name was provided for external module」

- **規則**:以 `toolg/gDistRollup.mjs` 之設定建置時,rollup 警告不得含 UNRESOLVED_IMPORT 與 MISSING_GLOBAL_NAME.刻意 external 者須同時列於 `external` 與 `globals`.
- **盤點指令**:`npx mocha test/unit-build.test.mjs --timeout 180000`(以副本並指定 cwd 執行 `toolg/gDistRollup.mjs`,副本在 `test/_tmp/unit-build/build/`,取其 stderr 之 rollup 警告).
- **修前**:2 則(皆 axios);另有環境提示 `caniuse-lite is outdated`(lockfile 釘 1.0.30001504,另案 R15)不屬本條.
- **測試**:`test/unit-build.test.mjs`(after 刪除 `test/_tmp/unit-build/`).

## R3 UMD 自足

- **規則**:`dist/w-ui-loginout.umd.js` 之 UMD 標頭不得帶外部模組參數(CJS 分支為 `module.exports=e()`,不得有 `require(`),瀏覽器只載本檔即可完成全部功能.
- **修前**:未套,`dist/w-ui-loginout.umd.js:6` 為 `e(require("axios"))` / `define(["axios"],e)` / `e(t.axios)`.受版控之 `dist/` 由發布流程重產,測試只驗由現行 src 建出之產物.
- **測試**:`test/unit-build.test.mjs` 檢查標頭;R4 之 e2e 只載本檔.

## R4 每種承諾之使用方式皆可載入並完成對外功能

- **規則**:U1 只載 UMD 即可完成 login/logout/detect/getApi;U2、U3 於無 axios 之使用端可建置;U4、U5 於 Node 可載入(呼叫需瀏覽器全域,屬合約外,README 載明).
- **修前(2026-10-14 實測)**:U1 只載 UMD 時凡網路功能皆失敗(login 誤報「登入時無法連線」且不送請求);U2/U3 無 axios 時 webpack `Module not found`;U4/U5 `Cannot find module 'axios'`.
- **測試**:`test/e2e-login.test.mjs`、`test/e2e-logout.test.mjs`、`test/e2e-detect.test.mjs`、`test/e2e-options.test.mjs`(fixture 使用端頁 `test/pages/app.html` 只載建出之 UMD);`test/unit-build.test.mjs` 涵蓋 U4、U5 之載入;U2/U3 以 R1(引用皆宣告)保證,另於 `./tmp/` 以 webpack 模擬使用端驗證(交付報告附紀錄).

## R9 文件與實作一致

- **規則**:README 與 JSDoc 範例之網址鍵置於 `opt.params`;`opt.params` 型別為 Object;`opt.retry` 載明只用於 detect;README 瀏覽器段載明全域名 `window['w-ui-loginout']` 與「只需載入本檔」;載明 Node 只保證可載入;「dev source code」連結指向本 repo;範例內 w-web-sso 之網址為該套件實際之路由(登出 `api/logoutByToken`、檢查令牌 `api/checkToken`,核對其伺服器之路由表,不憑名稱推定);JSDoc 載明 detect 回傳停止函數(R12)、錯誤物件 `{text, msg}` 與 msg 型別(R10、L2)、回呼拋錯之處置(R11).README 與 JSDoc 另載明:①`afterLogin`、`afterLogout` 收到 `{state, data}` 及兩種 `state` 各自之 `data`,其餘結果回呼只收 `data`,兩者不併為一句[以某錯誤呼叫];②logout 之 `procLogout` 須回傳真值代表成功,沒有回傳者視為失敗;③`params` 內由內建流程讀取之鍵(`checkToken`、`logOut`)與由使用端取用者分開列;④開發模式之 `defToken` 與令牌 `error`.
- **修前**:皆未套(README 與 JSDoc 範例把鍵寫在 opt 頂層;JSDoc `opt.params` 寫 String;README 連到 w-cluster,實測 404).
- **測試**:`test/unit-docs.test.mjs`(靜態比對 README 與 src 之 JSDoc).

## R13 src 不得殘留除錯輸出

- **規則**:`src/*.mjs` 不得有 `console.log/warn/error/info/debug` 呼叫(註解除外).選項讀取器(R20)於 `opt.debug` 恰為 `true` 時由 wsemi 輸出「選項無效」之提示,屬該函數之共通行為,預設不輸出.
- **修前**:3 處(login 之 `console.log('site', site)`、`console.log('data', data)`;detect 之 ``console.log(`retry n=${n}`)``).
- **測試**:`test/unit-imports.test.mjs`(靜態掃描);e2e-login L7、e2e-detect D1 斷言頁面無 console 輸出.

## R14 建置腳本依 dspec〈自有套件之發布與建置腳本〉

- **規則**:`toolg/gDistRollup.mjs` 依跨套件規格〈自有套件之發布與建置腳本〉之標準寫法(`let fdSrc = './src'`、`let fdTar = './dist'`,相對 cwd;選項寫於本檔;不以腳本位置推導路徑、不抽共用設定檔、不另包檢查層);本套件為瀏覽器端工具,選項明給 `runin:'browser'`(Q7).測試要驗 dist 者,以副本並指定 cwd 執行 toolg 腳本(`test/tools/buildUmd.mjs`),不為測試改寫 toolg.
- **撤除紀錄(2026-11-02)**:2026-10-14 曾把選項抽至 `toolg/distRollupOpt.mjs`,供 gDistRollup 與測試共用(「建置設定單一來源」),屬自創寫法;依 dspec 已移除該檔,選項寫回 `gDistRollup.mjs`,測試改以副本並指定 cwd 執行.
- **測試**:`test/unit-build.test.mjs`(B0 離開碼 0 與 dist 檔名;B1 建置 log 不含 `invalid runin`).

## R15 另案(本輪不處理,記錄)

| 事項 | 說明 |
|---|---|
| 讀完 `?token=` 不清網址 | 下游 perm 以 referrer 政策補救(perm `spec/設計要點與取捨.md` ADR-023 相關段) |
| `params` 值非字串時 `getUrl` 拋 TypeError | 直接呼叫 getUrl 時拋出;在 logout、detect 流程內則依 R10 包裝 |
| 沒有令牌時 `getUrl` 之 `{token}` 為 `null` 字樣 | localStorage 無該鍵時 `getToken()` 為 null;login、logout 於發請求前已檢查令牌,不受影響 |
| 令牌含不成對之代理字元時 `getUrl` 拋 URIError | `encodeURIComponent` 對此類字串拋錯;在 login、logout、detect 流程內則依 R10 包裝.伺服器簽發之令牌不含此類字元,接受不改 |
| 驗證端點之網址含 `#` | 令牌接於其後而不送往伺服器;使用端不應於 API 網址寫 `#`,不處理 |
| caniuse-lite 更新(Q6) | lockfile 釘 1.0.30001504;另案 |
| wsemi `isDev()` 之 `if (location)` 防護無效 | 主控記為 wsemi 下一輪另案 |
