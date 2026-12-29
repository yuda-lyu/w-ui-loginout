# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

> 狀態:**定案(2026-10-14 run02,依主控複審之裁示)**.方案 C(原生 fetch);B1–B4 本輪修(R7、R10–R12);除錯輸出移除(R13);建置腳本依 dspec〈自有套件之發布與建置腳本〉(R14;2026-11-02 撤共用設定檔);另案事項見 R15;測試埠一律由作業系統配發(`listen(0)`)見 R16(2026-11-05 ul309b);Chromium 系瀏覽器之啟動一律經 w-playwright 見 R17(2026-11-13 pm-uil);首次取得 Playwright 受管瀏覽器集中於共用工具、時限對齊安裝預算見 R18(2026-11-25 tul632);detect 之容許中斷、選項讀取、網址佔位與令牌編碼見 R19–R21(2026-12-25);登入與登出之先後、多實例、localStorage 存取失敗、驗證結果之判定見 R22–R25(2026-12-28);登入等待期間之登出、同一專案全部實例之偵測隨登出停止見 R22、R12(2026-12-29).各條「修前」為 2026-10-14 實測(審計第 1 次),「測試」欄為對應測試檔與案例編號.全盤產物:`./tmp/w-ui-loginout-全盤.md`.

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

## R5 發 GET 請求只有一個出口,語意對齊原 axios 用法(Q1 方案 C、Q2 一般 Error)

- **規則**:`src/httpGet.mjs` 之 `httpGet(url)` 為唯一出口;①method GET、標頭 `Accept: application/json, text/plain, */*`;②只有 2xx 為成功;③本文可 `JSON.parse` 者為解析結果,否則為原字串(空字串維持空字串);④成功 resolve `{ data, status, statusText, headers }`,headers 為小寫鍵之一般物件;⑤非 2xx 以一般 `Error` reject,message `Request failed with status code <N>`,並帶 `status` 與 `response`(形狀同④),已收到狀態碼而讀取本文時中斷者亦同(本文視為空字串);⑥網路錯誤(含網址無法解析、2xx 而讀取本文時中斷)以一般 `Error` reject,message `Network Error`,不附原始錯誤;⑦錯誤 message 與屬性不得含請求網址(網址帶 `?token=`);⑧不設逾時.
- **理由**:①–⑥ 對齊現行 axios 之可觀察行為(下游只讀 `data.token`、`data.user`,錯誤只 console.log);⑦ 同下游 w-web-perm `src/fetchJson.mjs` 之教訓(fetch 之例外訊息含網址);⑧ 下游 api、perm 之 e2e 以 `page.route` 攔截不回應拍「連線中」.
- **修前**:三個呼叫點各自呼叫 axios(getApiCore、detect 之 checkTokenCore、logout core).
- **行為變更(修後)**:login 連線錯誤之 msg 字串前綴由 `AxiosError:` 變為 `Error:`;logout/detect 之連線錯誤 msg 不再是 AxiosError(無 isAxiosError/code/config/request,改為帶 status/response 之一般 Error);procLogout(logout)、procCheckToken 收到之回應無 config/request.
- **測試**:`test/api-httpGet.test.mjs`(H1–H10,Node 直打假伺服器);e2e 之 L5、L6、O1–O3、D1、D5、L-hang.

## R6 localStorage 鍵格式為公開契約

- **規則**:鍵為 `${site}:userToken`;login 成功寫入、失敗寫空字串;logout 寫空字串;detect 只讀.登入與登出先後呼叫時何者可寫入見 R22.
- **理由**:下游 w-web-task 之登出直接寫 `'wtask:userToken'`.
- **站點全集**:getToken、login core(讀)、login then/catch(寫)、detect core(讀)、logout(寫),修前 6 處手寫同一字串;修後收斂為實例內單一函式 `keyToken()`(格式不變,同一規則不再手寫多處).寫入另收斂為 `setToken()` 一處(R22):`Grep "localStorage\.setItem" src` → 恰 1 處.
- **測試**:e2e 各案例斷言 LS 值(鍵名以字串 `probe:userToken` 直接寫在測試,確保格式未變).

## R7 網路函式於請求前檢查網址設定(對稱)

- **規則**:logout 與 detect 對自 `opt.params` 取得之網址皆須於請求前檢查;為空字串或純空白(瀏覽器會當成目前頁面之網址)即不發請求並以 `{text, msg}` 報錯.
- **修前**:logout 已套(`無法取得登出用設定資訊`);detect 未套——未設 checkToken 時對目前頁面輪詢、HTML 當成功、永不登出(2026-10-14 實測).
- **定案(B1,Q3)**:detect 於啟動時取 `getUrl('checkToken')`,為空即不啟動輪詢、不呼叫任何回呼,`detect()` 以 `{text:'無法取得驗證令牌用設定資訊', msg:'invalid urlCheckToken'}` reject(文字與 logout 之「無法取得登出用設定資訊」對稱);檢查在取代既有偵測之前(R12),故設定錯誤之呼叫不影響進行中之偵測.
- **單一判定**:`isUrl()`,用於 `checkToken`、`logOut` 之結果與 `urlForVerify`(R20).其他字串選項(`site`、`keyGlobal`、`defToken`、`apiName`、`apiNameForVerify`)依跨套件規格〈輸入參數之檢測機制〉S1,純空白依字面有效,不另拒.
- **getApi**:`path` 須為非空字串,否則以字串 `invalid path: must be a non-empty string` reject,不發請求.
- **測試**:e2e-detect D4;unit-options O12、O15.

## R8 對外錯誤一律 `{text, msg}`(B2,Q4)

見 R10(定案條文).本條保留編號供對照.

## R9 文件與實作一致

- **規則**:README 與 JSDoc 範例之網址鍵置於 `opt.params`;`opt.params` 型別為 Object;`opt.retry` 載明只用於 detect;README 瀏覽器段載明全域名 `window['w-ui-loginout']` 與「只需載入本檔」;載明 Node 只保證可載入;「dev source code」連結指向本 repo;範例內 w-web-sso 之網址為該套件實際之路由(登出 `api/logoutByToken`、檢查令牌 `api/checkToken`,核對其伺服器之路由表,不憑名稱推定);JSDoc 載明 detect 回傳停止函數(R12)、錯誤物件 `{text, msg}` 與 msg 型別(R10、L2)、回呼拋錯之處置(R11).
- **修前**:皆未套(README 與 JSDoc 範例把鍵寫在 opt 頂層;JSDoc `opt.params` 寫 String;README 連到 w-cluster,實測 404).
- **測試**:`test/unit-docs.test.mjs`(靜態比對 README 與 src 之 JSDoc).

## R10 對外錯誤一律 `{text, msg}`,非預期例外依流程包裝(B2,Q4)

- **規則**:交給 afterLogin/loginError(及 login 回傳之 data)、afterLogout/logoutError(及 logout 回傳之 data)、detect 之 procLogout、以及 `detect()` 之 reject 者,一律為 `{text, msg}`.本套件自行判定之錯誤沿用既有文字;流程中之非預期例外(含流程內回呼拋錯,R11)包成:login `{text:'登入時發生例外', msg:<原拋出值>}`、logout `{text:'登出時發生例外', msg:<原拋出值>}`、detect `{text:'驗證令牌時發生例外', msg:<原拋出值>}`.已是 `{text, msg}` 形狀(物件且 `text` 為字串、具 `msg` 屬性)者原樣傳遞.
- **msg 型別(L2,維持並文件化)**:login 之連線錯誤為字串(`err.toString()`,例 `Error: Request failed with status code 500`);logout、detect 之連線錯誤為 Error 物件(非 2xx 帶 status/response);非預期例外為原拋出值;其餘為字串代碼(`invalid token`、`invalid user`、`invalid urlLogOut`、`invalid urlCheckToken`、`login superseded`)、伺服器之 msg(登入時驗證失敗)或回應物件(登出失敗、驗證令牌失敗).
- **不變(下游依賴)**:login 成功之 `data.token`、`data.user`;loginError 之 `{text, msg}` 形狀;localStorage 鍵.
- **修前**:afterGetUser、logout 之 procLogout 拋錯時 data 為原生 Error;procCheckToken 拋錯時 procLogout 收原生 Error;detect 啟動時之例外(如 params 值非字串)使 `detect()` reject 原生 Error.
- **測試**:e2e-login B2-L、e2e-logout B2-O、B2-O2、e2e-detect B2-D、B2-D2;localStorage 存取失敗者見 R24.

## R11 回呼拋錯之處置依「流程內 hook / 結束通知」二分(B3,Q4)

- **規則**:①流程內 hook——afterGetUser(login)、procLogout(logout)、procCheckToken(detect)——拋錯即該流程失敗,依 R10 包裝後走錯誤通道(login/logout 之 state=false 與 loginError/logoutError;detect 之 procLogout 並停止偵測).②結束通知——afterLogin、loginSuccess、loginError、afterLogout、logoutSuccess、logoutError、detect 之 procLogout、procError、procRecover——拋錯不吞:login()/logout() 以原拋出值 reject;detect 之三者於計時器內呼叫(單一出口 `notify()`),其拋錯或 reject 成為未處理之 promise rejection,procError、procRecover 之拋錯不影響偵測之進行與狀態.結束通知被呼叫前,本套件之狀態變更已完成(login 已寫 LS、logout 已清 LS 並停止偵測、detect 已停止輪詢).
- **理由**:hook 之回傳值參與流程判定(afterGetUser 之後才算登入成功、procLogout/procCheckToken 回傳 falsy 即失敗),拋錯等同判定失敗;結束通知是交還控制權給呼叫端,吞掉會讓呼叫端之錯誤消失.修前之「不一致」即此二分,但 hook 之錯誤未包裝(R10)且未文件化.
- **修前**:結束通知已如②(2026-10-14 實測 X2:loginSuccess 拋錯則 login reject 且 LS 已寫);hook 拋錯時傳原生 Error.
- **測試**:e2e-login B3-L、e2e-logout B3-O、e2e-detect B3-D、unit-detectTolerant T11c;hook 部分同 R10 之測試.

## R12 detect 之生命週期:有開始即有停止(B4,Q4)

- **規則**:①`detect(opt)` 啟動成功時 resolve 一個停止函數 `stop()`;呼叫後(可重複呼叫)不再發出新請求(已送出者照常完成,重試迴圈於下一次重試前即中止),進行中之一輪完成時也不再呼叫任何回呼.②同一實例同時只有一個偵測:再呼叫 `detect()` 時,先檢查新呼叫之設定(R7),通過才停止舊偵測並啟動新偵測;舊之停止函數不影響新偵測.③`logout()` 於開始時(發請求前)停止同一專案(site)全部實例進行中之偵測,不論登出成敗;使用端主動登出者不另收到「令牌已清除」.其後(含登出尚未完成時)可重新呼叫 `detect`,屬新的偵測.④偵測因失敗而呼叫 procLogout 前,先停止輪詢(同修前).⑤checkToken 網址於啟動時取一次、每輪讀 LS token(同修前).⑥每次 detect 只建立一個 `setInterval`,任何時刻至多一個進行中之請求;停止後不留計時器(R19 之累計與到時判定亦由同一計時器執行,不另起計時器).
- **修前**:detect 回傳 null,無停止介面;logout 不停 detect,登出成功後 detect 仍觸發 procLogout('令牌已清除')(實測 X4);呼叫兩次即雙重輪詢(實測 X5).
- **修前(2026-12-29)**:③只停止呼叫 `logout()` 之實例自己者;同一專案之他實例仍送出檢查請求,登出後另以「令牌已清除」呼叫其 procLogout.登入登出既以專案為單位(R22),偵測亦同.已知下游只用 `login`,不受影響.
- **盤點指令**:`Grep "session\.detects" src` → 6 處(取代 2、停止函數 2、登記 1、登出 1);`Grep "let detecting" src` → 0 處.
- **行為變更**:`detect()` 之 resolve 值由 null 改為函數;登出後不再收到 detect 之 procLogout;重複呼叫改為取代.下游未使用 detect/logout.
- **測試**:e2e-logout B4-O、B4-O2;unit-token MI6、MI7(多實例)、MI8(停止後由登記中移除,不留在記憶體);e2e-detect B4-S、B4-R、B4-F(進行中之一輪於停止後完成不呼叫回呼);unit-detectTolerant T1(計時器只建立一個)、T12、T12b.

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

## R19 detect 之容許中斷(timeErrorTolerant、procError、procRecover;2026-12-25)

- **規則**:
  1. **選項**:`timeErrorTolerant` 為毫秒、0 以上之整數,預設 0(不容許,行為同未有此選項時:請求懸置則一直等待,重試後仍失敗即停止並以最後一次之錯誤通知),無效取預設.
  2. **可容許之範圍**:只有無從得知令牌是否有效者,即沒有得到回應(httpGet 之網路錯誤,不帶 status)與狀態碼 408、429、502、503、504(`STATUS_UNKNOWN` 單一清單).其餘狀態碼(含 401、403、500)、localStorage 令牌已清除、procCheckToken 回否或拋錯,立即停止並通知.同一輪之重試中任一次得到明確之錯誤回覆者,該輪即不屬無從得知,並以最近一次之明確錯誤通知(其後之無從得知者不取代它).
  3. **每個週期都看 localStorage 之令牌**,前一輪之請求懸置或 procCheckToken 尚未完成時亦同;已清除者立即通知.
  4. **以累計之經過時間計,不以次數計,也不以兩個時刻相減計**:自第一次無從得知之那一輪送出請求時起,計時器每次觸發時把「距上一次觸發」加進已用時間(`timeUsed`),任一次得到 2xx 即歸零.請求失敗當下另以「距上一次觸發」暫算已用時間供判定,不寫回累計,以免重複計入.到時之判定:有結果者於該輪(含重試)失敗後判定,故到時當下先再檢查一次才放棄;請求懸置中者由每個週期之計時器判定,不等該請求結束.到時以最後一次之錯誤(該輪已得明確之錯誤者為該錯誤)呼叫 procLogout 恰一次;一直懸置而沒有錯誤者以 `{text:'驗證令牌時遭遇錯誤', msg:Error('Network Error')}` 通知.
  5. **只計頁面實際在執行之時間**:時間取單調時鐘(wsemi `getTimeHp`),不受系統校時影響.距上一次觸發超過「週期加餘裕」者視為曾停頓(睡眠、分頁凍結、對話框擋住頁面),該間隔只計一個週期;未超過者照計.餘裕:前後兩次觸發時頁面皆可見者 5 秒(`SUSPEND_MARGIN_VISIBLE`,可見之頁面計時器不被節流),其餘含沒有 `document` 者 90 秒(`SUSPEND_MARGIN`,背景分頁每分鐘觸發一次須照計).計一個週期而不重新起算,故頁面反覆停頓時仍於有限次觸發內到時(次數不寫固定上限:停頓後瀏覽器先補觸發一次,下一次仍落在原時間格點,可能不足一個週期).
     **已用時間達容許時間而距上一次觸發超過兩個週期者**(背景分頁,或分頁隱藏時之短睡眠)每次中斷至多延後一次(`nTickDefer`,記不判定到時之觸發序號):由跨過該間隔之那次觸發記錄,該次觸發之期間內不判定到時,自再下一次觸發且距記錄之時刻(`tDefer`)滿一個週期起不再延後;只數觸發次數者得不到一個週期之緩衝(Chromium 於停頓後補觸發一次,下一次距喚醒為 0 到一個週期之任意值).記錄(`defer`)與判定(`isExpired`,只讀)分開;在判定當下才記錄者,閒置中喚醒時送出之新一輪只要失敗即登出,因為該當下距剛才之觸發只有數毫秒.
     - **照計之間隔**:不論睡前該輪已失敗(觸發時閒置)或請求仍在途皆延後;在途請求之失敗先於計時器處理者,於失敗當下即記為延後至下一次觸發,兩種先後之結果相同.
     - **已判為停頓而只計一個週期者**:已少計,閒置者不延後,也不用掉該次中斷之延後;請求在途者仍延後一次(回應可能已到而計時器先觸發),失敗先於計時器處理者只略過當下.若在途者亦不延後,輪詢週期不短於容許時間時,伺服器正常而請求在途時停頓即登出(T16j).
     - **上限**:背景每分鐘觸發一次時,請求立即失敗或一直懸置者至多晚於容許時間約兩次觸發之間隔才通知,最後一次檢查沒有立即失敗者另加其等待時間,合計不超過三次.
  6. **procError(err)** 於每次中斷呼叫一次,時機為:該輪重試皆失敗後;第一次失敗而重試懸置者於下一週期;一直沒有回應者於已用時間達容許時間之一半時(恰為一半即通知,`err` 同到時之網路錯誤),容許時間短於一個週期者則於到時,先於 procLogout.**procRecover()** 於其後第一次整輪檢查通過(含 procCheckToken 回真值)時呼叫一次、不帶引數;跨停頓仍屬同一次中斷.恢復後令牌已無效者只呼叫 procLogout.兩者屬結束通知(R11②).
     理由:伺服器主機離線時連線要二十秒以上才失敗,使用者須在登出前看得到提示以儲存內容.
  7. **停止後**(停止函數、再次 detect、logout)不再呼叫任何回呼,含於回呼內停止者.
  8. procCheckToken 對「暫時無法判定」之回覆由使用端回傳真值略過該輪,本套件不另定第三種回傳值.
- **已知限制**:容許時間不大於兩個輪詢週期者,請求在途時停頓而該間隔未超過兩個週期時不屬延後之範圍,伺服器正常仍可能登出(建議值與預設週期相差十五倍以上,不受影響);每次中斷只延後一次,延後用掉後於恢復之前再次短暫睡眠者沒有保護;喚醒後送出之請求逾一個週期才失敗者,於喚醒後第一次到時即登出,不等該請求之結果;睡眠略短於容許時間(差距不足一個週期)者,喚醒當下尚未達容許時間而不記延後,下一次觸發即到時;分頁在背景時短於「週期加 90 秒」之停頓分不出來,會計入已用時間(另有延後一次之保護);可見時短於「週期加 5 秒」者同樣照計;回應時間長於容許時間一半之請求會被當成中斷而呼叫 procError,長於容許時間者會被登出(README 載明容許時間須大於正常回應時間之兩倍).
- **測試**:`test/unit-detectTolerant.test.mjs`(假時鐘與替身環境 `test/tools/fakeBrowserEnv.mjs`,頁面可見與否由 `setVisibility` 切換)、`test/e2e-detectTolerant.test.mjs`(真瀏覽器,頁面假時鐘;N10、N10b、N10c 用真實時間)、e2e-detect D5(未給選項者不變).

## R20 選項一律經 getOptReader 讀取(2026-12-25)

- **規則**:建構子、login、logout、detect 之 `opt` 皆以 wsemi `getOptReader` 讀取,每鍵一次;`opt` 須為一般物件且只認自有屬性,無效值視為未給而取預設,不拋錯(例外見下).整數類以 `rd.int` 讀取,用轉換後之數值:`timePeriod` 1 至 2147483647(計時器上限)、`timeWaitAnimation` 0 至 2147483647、`retry` 與 `timeErrorTolerant` 0 至 9007199254740991(安全整數上限);`params` 須為一般物件(`isPlainObj`,不看自訂標籤);字串類須為非空字串;回呼須為函數.
- **例外(決定令牌送往何處者)**:建構子之 `urlForVerify`、`apiName`、`apiNameForVerify` 以 `rd.strict` 讀取,給了而無效(含讀取時拋錯)即於建構時拋錯 `invalid opt.<鍵>: must be …`,訊息不含該值,不改用預設.`undefined`、`null` 為未給;`urlForVerify` 之空字串代表不指定(文件所載),給純空白者亦拋錯 `invalid opt.urlForVerify: must be a non-blank string`(R7);另兩鍵之空字串為無效.建構子之 `opt` 給了而非一般物件(類別實例、繼承物件、陣列、字串、數字)時無從得知是否給了上述三鍵,故拋 `invalid opt: must be a readable object`;login、logout、detect 之 `opt` 非一般物件者仍視為未給.
- **理由**:瀏覽器計時器之延遲超過 2147483647 時會被當成極短之間隔而連續請求;`retry` 為 `Infinity` 時重試無間隔且無止盡.三鍵改用預設時,令牌會送往使用端沒有指定之位址而登入照樣顯示成功或失敗,看不出設定寫錯,故拋錯.
- **讀取次序**:四處 `getOptReader` 皆以第 3 參數 `keys` 列出全部業務鍵,於入口依序預讀,`debug` 最後才讀;增減選項時須同步改 `keys`.
- **盤點指令**:`Grep "get\(opt" src` → 0 命中;`Grep "getOptReader\(" src` → 恰 4 處且皆含 `keys:`;`Grep "rd\.strict\(" src` → 恰 3 處(上列三鍵);新增決定令牌送往何處之選項時須一併用 `rd.strict`.
- **測試**:`test/unit-options.test.mjs` O1–O4b、O12–O14、O17、O18;e2e-options P3–P8、P11.

## R21 網址佔位以字面全部取代,令牌編碼後才併入網址(2026-12-25)

- **規則**:`getUrl` 之 `{token}`、`{origin}`、`{originNoPort}`、`{base}`、`{baseNoPort}` 皆以 wsemi `replace` 取代全部出現處,值內之 `$&` 等不展開;令牌併入網址之站點一律以 `encodeURIComponent` 編碼.範本非字串者拋 TypeError(R10 包裝之依據).
- **站點全集**(令牌併入網址):`getUrl`(detect 與 logout 之網址由此取得)、`addToken()`(login 之 `urlForVerify` 與 `apiNameForVerify` 共用;網址已含 `?` 者以 `&` 接上),共 2 處(`Grep "encodeURIComponent\(" src`).
- **相容**:只含英數字與 `-`、`_`、`.`、`~` 之令牌編碼前後相同,不受影響;含 `+`、`%`、`&`、`#` 等字元者,伺服器由收到被改變或截斷之值改為收到原令牌;使用端若已自行先編碼者須移除,否則會編碼兩次.
- **測試**:`test/unit-options.test.mjs` O5–O9、O11;e2e-options P2、P9、P10.

## R22 登入與登出先後呼叫時以後呼叫者為準(2026-12-28)

- **規則**:
  1. **世代**:以專案(site)為單位記一個遞增之世代,每次 login 開始、logout 開始皆遞增;清除令牌不遞增(較晚開始而尚未完成之登入不得因此失效).login 完成時世代已與開始時不同者,不論成敗皆不寫入、不清除令牌,`state` 為 `false`,以固定之 `{text:'登入已被後續之登入或登出取代', msg:'login superseded'}` 呼叫 afterLogin 與 loginError.不以逐處加旗標之方式處理.
  2. **檢查兩次**:取得使用者資訊後、afterGetUser 之前一次(已被取代者不執行 afterGetUser),寫入前再一次(afterGetUser 等待期間亦可能被取代).
  3. **唯一寫入處**:令牌之寫入與清除只在 `setToken()`.
  4. **logout 完成時清除令牌**,惟登出期間已另有較晚開始之 login 以其他令牌登入成功者不清除;以所登出之同一令牌再次登入成功者照樣清除.登出期間開始而登出完成時尚未完成之登入,所用令牌與所登出者相同即不生效,不同者照常完成並寫入;結果不隨兩者之完成先後而變,亦不隨登入取得令牌之時點而變.
     - **比對於取得令牌後才做**:登出完成時把所登出之令牌記入每個尚未完成之登入(`tokensOut`),不在當下比對.登入須等連線動畫(`timeWaitAnimation`,為 0 者仍經計時器)後才取得令牌,當下比對者對等待中之登入一律比不到.
     - **清除前替等待中之登入留下令牌**(`keepTokenLs`、`tokenLs`):登入讀取令牌之先後不變(等待結束時讀網址,其次 localStorage),兩者皆無而等待期間曾由登出自 localStorage 清除者,以清除前之令牌計.少了這一步,同樣之呼叫會因登出早一點完成而成為「登入時無效令牌」:以另一令牌登入者被誤擋,以同一令牌登入者之錯誤不同.
     - **沒有令牌而失敗之登出**不登出任何令牌,不使期間之登入失效.
  5. **連續登出**:同一實例前一次之登出請求尚未完成而網址相同者共用該請求;各次之流程內回呼、清除與結束通知照常執行.
  6. detect 只讀令牌,無寫入處;進行中之一輪於停止後完成者不呼叫回呼(R12①).
  7. **已登出之令牌不留在記憶體**:`setToken()` 清除時一併清掉 `tokenSaved`;無法清除 localStorage 者保留.
- **已知限制**:只於同一頁面之同一份模組內判定;其他分頁、使用端直接改寫 localStorage、或同一頁面載入兩份本套件者不在內.共用登出請求只限同一實例(他實例同時登出者各送一次,伺服器端重複登出無害).登入先完成而成功、其後該令牌才由較早開始之登出清除者,登入已回報成功,無法收回.`sessions` 每個用過之專案名稱保留一筆至頁面關閉,沒有移除之介面(專案名稱為固定少數,每筆只有數個純值與空集合).
- **盤點指令**:`Grep "localStorage\.setItem" src` → 恰 1 處(`setToken`);`Grep "nextEpoch\(" src` → 3 處(定義、login 開始、logout 開始).
- **同形站點(2026-12-29 盤點)**:各實例自有之狀態逐一核對應否以專案為單位:進行中之偵測(已改,R12);共用之登出請求(刻意不套,見已知限制);設定 `conf`(刻意不套,R23).登入登出完成時才判定之條件逐一核對是否依賴尚未取得之值:所用令牌(已改);所登出之令牌於呼叫當下即取得,不適用.
- **測試**:`test/unit-token.test.mjs` TK1–TK5(含 TK4c、TK4d)、TK8、TK8b、TK10;`test/unit-tokenOrder.test.mjs` TO1–TO7(TO7 為隨機程式與依規則寫成之模型 `test/tools/tokenOrderGame.mjs` 比對);e2e-logout O8.

## R23 多實例:各以建構時之設定為準(2026-12-28)

- **規則**:各函數一律用建構時之 `site` 與 `conf`,不經 `window[keyGlobal]` 取用.`window[keyGlobal]` 與 `conf` 為同一物件,就地改寫其網址者照常採用;換掉整個物件或改寫其 `site` 者不影響既有實例.`window[keyGlobal]` 已為其他專案之設定(`site` 為非空字串且不同)者,建構時拋錯 `invalid opt.keyGlobal: must be a key not used by another site`,不覆寫;同一專案重複建立不拋錯,全域參數為最後建立者.
- **鍵名以字面使用**:`keyGlobal` 與 `params` 之鍵以路徑陣列或中括號存取,不組成字串路徑;`getValue('a.b')` 取鍵 `a.b`,不取巢狀之值.
- **盤點指令**:`Grep "window\[|get\(window" src` → 恰 3 處(可見與否、檢查是否已被占用、寫入);`Grep "getValue\('site'\)" src` → 0 處.
- **測試**:`test/unit-token.test.mjs` MI1–MI5;`test/unit-options.test.mjs` O10、O10b.

## R24 localStorage 存取失敗依流程回報,不使 login 與 logout reject(2026-12-28)

- **規則**:login 寫入失敗視為登入失敗(`登入時發生例外`),並清除原有之令牌;logout 清除失敗視為登出失敗(`登出時發生例外`);兩者原已失敗而清除又失敗者保留原錯誤.讀取失敗屬流程中之非預期例外(R10).皆照常呼叫結果回呼.
- **測試**:`test/unit-token.test.mjs` TK6、TK6b、TK7、TK7b.

## R25 登入驗證結果只認 success(2026-12-28)

- **規則**:驗證端點之回應 `state` 為 `success` 且 `msg` 為有內容之物件者才算登入成功;`state` 為 `error` 者為「登入時驗證失敗」並帶其 `msg`;其餘(其他狀態、沒有 `state`、非物件)一律為「登入時無法取得使用者資訊」.
- **依據**:已知使用端之伺服器以同一轉換函數回傳,`state` 只有 `success`(`msg` 為使用者物件)、`error`、`cancelled` 三種,只認 `success` 不會誤拒.
- **測試**:`test/unit-token.test.mjs` TK9;e2e-login L1、L4、L7、L8.

## 測試清單(由 R1–R14、R16–R25 衍生)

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
| unit-options | O5–O9 | 佔位取代與令牌編碼 | 全部出現處、字面取代、TypeError、伺服器端解析得原令牌 | R21 |
| unit-options | O10、O10b | `keyGlobal` 與 `params` 之鍵含「.」「[」 | 登入、偵測、登出、取值皆照常;只存取本專案之 localStorage 鍵 | R23 |
| unit-options | O11、O12 | 驗證端點已含查詢字串;網址為純空白 | 令牌以 `&` 接上;不送出請求 | R7、R20、R21 |
| unit-options | O13–O18 | defToken、timeWaitAnimation、params、getApi 之路徑、site、讀取次序、`debug` 之提示 | 開發模式實際送出之令牌;一般物件之判定;無效者之訊息;`debug` 最後讀且每鍵一次;改用預設者各有一則提示,標明所屬函數、鍵名與應有之種類 | R7、R20 |
| unit-token | TK1–TK5 | 登入未完成時登出或再次登入;登出未完成時登入 | 成敗 × 完成先後逐格;固定訊息恰一次;localStorage 之值;以專案為單位 | R22 |
| unit-token | TK6–TK7b | localStorage 無法寫入、無法讀取 | `{text,msg}` 經結果回呼回報,不 reject | R24 |
| unit-token | TK8、TK8b | 連續登出 | 請求數、各自之回呼、完成後再次登出照常送出 | R22 規則 5 |
| unit-token | TK9 | 驗證結果之各種形式 | 只有 success 且 msg 有內容者成功 | R25 |
| unit-token | TK10 | 登入後登出(獨立行程取堆積快照) | 登出前查得到令牌,登出後 0 處 | R22 規則 7 |
| unit-token | MI6、MI7 | 多實例之偵測 | 任一實例登出即全部停止且無回呼,他專案照常;重複呼叫只取代自己者,登出後可重新偵測 | R12 |
| unit-token | MI8 | 偵測停止後(獨立行程以弱參照查) | 該次之回呼於停止前留著、停止後可回收 | R12 |
| unit-tokenOrder | TO1 | 起跑順序 × 令牌異同 × 令牌來源 × 登出完成之時點 × 登出成敗,48 格 | 逐格列出登入之結果、回呼與 localStorage | R22 規則 4 |
| unit-tokenOrder | TO2–TO6 | 沒有令牌之登出;兩個較早之登出;令牌讀取之先後;讀取拋錯;不多讀 localStorage | 見各案名 | R22 規則 4、R24 |
| unit-tokenOrder | TO7 | 隨機登入與登出 3,000 局 | 逐事件與模型相同;全部起跑後才完成者,最後之 localStorage 只取決於最後一次呼叫 | R22 |
| unit-token | MI1–MI5 | 多實例 | 同鍵不同專案拋錯;各用自己之網址、令牌與 localStorage 鍵 | R23 |
| e2e-detectTolerant | N1–N9 | 真瀏覽器之中斷與恢復、到時、懸置、他分頁登出、401、未給選項、睡眠、停止、登出 | 回呼之先後與次數、請求數、localStorage | R19 |
| e2e-detectTolerant | N10–N10c | 真瀏覽器之對話框擋住頁面長於容許時間(真實時間,縮小週期與容許時間) | N10 停頓短於判定停頓之界線:延後一次判定,不登出,關閉後繼續檢查;N10b 停頓長於界線:無任何通知;N10c 分頁隱藏而該輪剛失敗時停頓:恢復後第一輪仍失敗不登出,下一輪成功即恢復 | R19 規則 5 |
| api-httpGet | H1–H10 | httpGet 語意 | 見 R5 ①–⑧ 逐點 | R5 |
| e2e-login | L1–L4、L7–L8、L10 | 成功與伺服器判定之失敗 | text 原文、`{token,user}`、LS、請求路徑與 Accept | R4、R6 |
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
| e2e-logout | O8 | 登出未完成時再登入,登出於登入等待期間完成 | 登入以固定訊息不生效,LS 維持清空 | R22 規則 4 |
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
