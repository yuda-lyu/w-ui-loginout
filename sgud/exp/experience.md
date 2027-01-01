# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

## 一、探測與建置(2026-10-14,審計第 1 次)

- **建置探測不可跑 `toolg/gDistRollup.mjs`**:它會清空並改寫受版控之 `dist/`.改用 `tmp/probe-build.mjs`(同設定,輸出至 `./tmp/...`,攔截 `console.warn` 取得 rollup 警告;`PROBE_SRC` 指定原型 src).rollup 之 JS API 未給 `onwarn` 時以 `console.warn` 印警告,攔截即可計數.
- **原型不必改 package.json**:把 src 複製到 `./tmp/<原型>/src/`,相依副本放 `./tmp/<原型>/node_modules/`;node-resolve 自原型 src 往上找,先命中原型之 node_modules,其餘(wsemi、lodash-es)落到 repo 之 node_modules.只複製 axios 本體時,其 Node 版相依(form-data 等)不存在,Node `import` 原型 src 會失敗——屬探測手段,不是方案缺陷.
- **瀏覽器版 axios 打包只需 axios 本體**:node-resolve `browser:true` 走 axios 之 `browser` 欄位,把 http adapter 與 Node 平台換成 null/browser 實作.
- **唯讀引用他 repo 之工具**:Playwright 以 `createRequire(import.meta.url)` 載入 w-aggrid-vue 之 `node_modules/playwright`;webpack 5.109.0 同 repo.
- **Node ESM 解析不吃 `NODE_PATH`**:要在 Node 驗「使用端有 axios 時 import src 可載入」,直接 import 下游已安裝之 `node_modules/w-ui-loginout/src/WUiLoginout.mjs`(唯讀).

## 二、本套件之行為事實

- **UMD 全域名含連字號**:`window['w-ui-loginout']`,不能寫 `window.wUiLoginout`.
- **開發/正式模式由主機名決定**:wsemi `isDev()` 判 `location.href` 含 `localhost`.同一案例用 `localhost` 為開發模式(缺 token 改用 defToken `sys`、`?token=error` 視為無效),用 `127.0.0.1` 為正式模式.測試要刻意兩者都跑,不可一律 127.0.0.1.
- **axios 不存在時之假象**:UMD 取 `globalThis.axios` 為 undefined,呼叫即 `TypeError: t is not a function`(壓縮後名稱);login 把它歸類為「登入時無法連線」且不送任何請求,看起來像伺服器不通.判斷是否真的連線失敗,要看假伺服器有沒有收到請求.
- **未設 checkToken 時 detect 不會報錯**:`getUrl('checkToken')` 回空字串,GET '' 打到目前頁面拿到 HTML 200,被當成功,永遠不登出.
- **detect 無停止介面**:回傳 null;logout 後 detect 仍會在下一輪觸發 procLogout('令牌已清除');呼叫兩次即雙重輪詢.
- **localStorage 鍵 `${site}:userToken` 是公開契約**:下游 w-web-task 之登出直接寫 `'wtask:userToken'`.

## 三、量測之雜訊與陷阱

- **socket 被假伺服器直接 destroy 時,Chromium 會自動重送 GET**:一次 axios 呼叫在伺服器端記到 3 筆.斷言「重試次數」要用 HTTP 錯誤狀態(如 401),不要用網路錯誤.
- **比對不同版本之結果要正規化**:測試頁 HTML 內含版本名(D4 情境回應本文就是頁面),壓縮後變數名也不同(`a.replace` vs `u.replace`),這兩類差異不是行為差異.
- **Bash 工具禁用 `cd`**:本輪開頭跑 `npm test` 時誤用一次;工作目錄本就是 repo 根.
- **改檔一律用 Edit/Write,不用 `sed -i`**:本輪曾以 `sed -i` 改 `./tmp/probe-build.mjs` 一次(全域規範 §12.2 違反).
- **比對計數直接貼腳本之 SUMMARY**:初稿把「只差測試頁內容」之 D4 先心算排除,又把 21 情境與 42 次執行混用,寫出 40/42、42/42 等錯數(實為 C 36/42、A 40/42).報告中之計數一律寫「N 次中 M 次完全一致 + 差異分類」,並以 `tmp/probe-compare.mjs` 之輸出為準.

## 四、run02 實作(2026-10-14)

- **fixture 頁之內嵌腳本不寫分號時,以 `(` 開頭之行會黏到上一行**:`btn.addEventListener(...)` 下一行寫 `(cfg.calls || []).forEach(...)`,被解析成 `addEventListener(...)(...)`,頁面拋 `TypeError ... is not a function`,所有 e2e 一起逾時.改為先指派變數再呼叫.全部 e2e 同時逾時時,先開除錯腳本看 pageerror(`tmp/run02/dbg-fixture.mjs`).
- **不得動 git 索引**:本輪曾為刪除佔位測試誤下 `git rm --cached`,索引因而多一筆 staged 刪除.以 `git add <檔>` 加回(檔案未變,索引即同 HEAD),再以 `git diff --cached --stat` 為空確認,之後只用 `rm` 刪工作目錄之檔.刪除受追蹤檔一律只動工作目錄.
- **修前紅要分兩層證**:①修前原樣(axios 不可解析):幾乎全紅,但紅因多半是 axios;②修前 + 可用 axios(`tmp/run02/headA`,原型 A 之作法):只剩斷言行為變更之案例為紅(B1、B2、B4、除錯輸出、錯誤格式、回應形狀),未變更之行為兩邊皆綠.②才證明各案例對其規則有分辨力.測試工具以環境變數 `WUL_FDSRC`、`WUL_README` 指向副本,不動工作樹.
- **mocha `--parallel` 下各檔獨立程序**:各 e2e 檔各自在 `before` 建 UMD 至 `test/_tmp/<檔名>/build`、各用作業系統配發之埠(`listen(0)`,見七),互不干擾;`after` 刪除自己之子資料夾,`test/_tmp/` 本身保留空目錄(已 gitignore).
- **`.editorconfig` 為 CRLF**:Write 工具寫出 LF;新增檔以 `tmp/run02/to-crlf.mjs` 轉 CRLF 後須重跑測試與 eslint.git 之 autocrlf 會於提交時正規化,行尾不影響版本庫內容.
- **建置設定單一來源**:`toolg/distRollupOpt.mjs` 由 `gDistRollup.mjs` 與 `test/tools/buildUmd.mjs` 共用;改建置設定只改這一處.(2026-11-02 依 dspec〈自有套件之發布與建置腳本〉撤,改回標準寫法)
- **報告中之案數以 mocha json 輸出逐檔計數**(`--reporter json --reporter-option output=<檔>`):本輪自檢曾把 e2e 案數心算成 48(實為 46),追加案例後亦須重算各檔行數與案數.
- **U3(打包工具引用 main)要用修後建出之 UMD 實測**:把建出之 UMD 放進模擬使用端套件之 `dist/`,入口 `import wui from 'w-ui-loginout'` 以 webpack 打包(`tmp/run02/downstream-sim.mjs main`),不以原型結果代表.

## 五、下游與生態系(2026-10-14 調查)

- 下游 w-web-api、w-web-perm、w-web-task 皆以 `import wui from 'w-ui-loginout/src/WUiLoginout.mjs'` 引用,只用 `wui(site,{timeWaitAnimation:2000,params:{}})` + `login`;loginSuccess 讀 `data.token`、`data.user`,loginError 只 console.log 後轉址;不用 detect/logout.
- 下游能解析 axios 是因 `w-serv-hapi → w-conver-hapi → axios ^1.20.0` 傳遞帶入並 hoist;w-web-task 另自行宣告 axios(Node 端用).
- 下游 api、perm 之 e2e 以 `page.route('**/api/getUserByToken**', () => {})` 使請求懸置來拍「連線中」——HTTP 實作不可加預設逾時.
- 生態系先例:w-conver-hapi client 把 axios 打包進 UMD;w-comor-hapi client 把 axios 列 external 並在 README 指示先載;w-web-api、w-web-perm 已改用 fetch(錯誤訊息不含網址,因網址帶 token).

## 六、測試以副本指定 cwd 執行 toolg 腳本(2026-11-02,ul267)

- **副本須含 `package.json`**:`rollupFile` 以 cwd 之 `package.json` 取版本與 banner,副本只有 `src`、`toolg` 時建置以 ENOENT 失敗.副本放 `test/_tmp/<案名>/build/`(repo 內),toolg 與 src 之裸引用由 repo 之 `node_modules` 往上解析,不必連結 `node_modules`.
- **舊 toolg 建出之 UMD 與副本建出者逐 byte 相同**(sha256 前 16 碼 `2accba90050f9fd6`);sourcemap 只有 `sources` 之相對路徑(`../` 層數)隨副本位置不同,`mappings`、`sourcesContent` 相同,不是行為差異,比對 dist 以 UMD 為準.
- **建置探測可直接用正式腳本**:前述「建置探測不可跑 `toolg/gDistRollup.mjs`」之替代手段,現可把 `src`、`toolg`、`package.json` 複製到 `./tmp/<名>/` 後以 cwd 指定執行,設定即為正式腳本本身,不必自抄一份.

## 七、測試埠:行程內監聽者用 `listen(0)`(2026-11-05,ul309 → ul309b;規則帳本 R16)

- **行程內監聽者一律 `listen(0)`,勿用行程表驗證**:本套件的假伺服器與測試伺服器都在測試行程內,由作業系統配發埠即從根本不撞固定埠之占用者,不需基準埠表、保留埠(`reserveE2ePorts`)、位移換埠與監聽者驗證.ul309 的作法(保留埠＋`listenerPids` 查行程表確認監聽者恰為本行程,查不到才請求自己)在高負載下行程表查詢逾時(主控實測 12–25 秒,超過 5 秒回 null),退路判斷錯誤,發布前全套紅(PP-015,偶發 PP-004),故整套移除(ul309b).
- **固定埠 `listen` 成功不代表連得到自己(Windows)**:`::` 與 `127.0.0.1` 可同時監聽同一埠,占用者綁 `127.0.0.1:8430` 時假伺服器 `listen(8430)`(雙棧 `::`)照樣成功,瀏覽器卻連到占用者(舊固定埠版實測 e2e-login 2 passing／13 failing,占用者被打到 14 次);占用者綁 `::` 時才是 EADDRINUSE.驗證「不再依賴固定埠」要用舊埠(8430–8435)分別以 `127.0.0.1`、`0.0.0.0`、`::` 綁定占用者各跑一次,只跑雙棧占用者會漏掉共存的洞.
- **「無人監聽之拒絕連線埠」不可寫死一個「應該沒人用」的埠**:`listen(0)` 取得埠後立刻關閉,再 `net.connect` 確認為 `ECONNREFUSED` 才使用(連到他人或逾時者換下一個,最多 3 次,仍無則拋錯);取得與使用之間理論上有空窗,故以連線確認而非假設.
- **守護只掃原始碼、不斷言具體埠號**:`unit-noFixedPorts` 掃 `test/`:所有 `.listen(` 第一引數為 `0`、無 `host:埠` 字面、無埠命名之數字指定、無引號包住之 4–5 位純數字字串(斷言「訊息不含埠」寫回 `'8430'` 會被抓)、無舊機制字樣.掃描規則須有已知正例／反例自測與「掃描範圍非空」檢查(PN-000),否則掃描範圍壞掉時也是綠;「某埠現在是否空閒」之類與環境相關之斷言一律不寫.
- **變異腳本被背景時限終止時 `finally` 不會執行**:ul309 第一次變異跑到第 14 項時被終止,`api-httpGet.test.mjs` 停在變異狀態(發現後手動還原).變異腳本一律:①先備份原檔並提供 `--restore`;②每項結果即時附加寫檔;③以 `run_in_background` 並明給 `timeout`(前景指令逾 10 分鐘會被自動轉背景後再被終止).

## 八、瀏覽器啟動改經 w-playwright(2026-11-13,pm-uil;規則帳本 R17)

- **本套件原本就沒有直接依賴 Playwright**:`package.json` 無 `playwright`／`playwright-core`,啟動點只有 `test/tools/e2eLib.mjs` 一處(深層匯入 `w-package-tools-e2e/src/launchChromium.mjs`,其內直接 `import { chromium } from 'playwright'`);故「移除 playwright」是空操作,實改為加 devDependency `w-playwright` 與換掉橋接檔之匯出.`src`、`dist` 不引用 Playwright,`toolg/gDistRollup.mjs` 之 `external`／`globals` 不必動.
- **`node_modules/playwright` 仍在是正常的**:`w-package-tools-e2e` 1.0.32 還宣告 `playwright ^1.64.1`(傳遞相依),待其改版移除後才會消失;R-PW-ONLY 只掃本套件原始碼與 `package.json` 宣告,不看 `node_modules`.
- **本套件只啟動 headless shell**(`headless:true`、未給 `channel`),w-playwright 不讀錯誤次數也不會累計;守門參數照加(`args` 恰一個 `--disable-features`,最後一個元素).設計 §5.2「每檔最多啟動一次」只約束真 Chrome／Edge／完整 Chromium,故不改成同檔共用瀏覽器,維持每案例一個全新瀏覽器.
- **接線測試用 `setBrowserTypeForTest` 套在 `setupE2e` 的 hooks 上**:`unit-wpwWiring` 在同一 `describe` 內先註冊「安裝替身」的 `beforeEach`、再呼叫 `setupE2e`(其 `beforeEach` 才會啟動瀏覽器),替身即接住真呼叫點而不啟動任何瀏覽器;替身收到的是 w-playwright 合併後的選項(`autoInstall` 等自用鍵已被剝除,所以 `autoInstall` 之值(2026-11-25 起為 `false`,R18)只能以靜態檢查出口原始碼驗(PO4),或如 PI5 暫換 `wpw.launchChromium` 為替身收呼叫端傳入之選項).要證真路徑(接縫不用替身)另用 `next()` 轉交真 Playwright 啟動 headless shell 一次(W3).
- **掃描型測試的自我命中**:R-PW-ONLY 正則掃到測試檔自身的樣本字串會誤報;樣本一律以 `${q}`、`${d}`、`${b}` 組字,不寫完整的匯入句;舊路徑正則以片段 `join('/')` 組出;PO3 對自身檔另行略過.
- **修前紅的證法(不啟動修前瀏覽器)**:靜態測試以 `git archive HEAD src test toolg package.json` 解到 `./tmp/pm-uil/base/`,把新測試檔複製進去,以 `quiet-run --cwd` 在該副本執行 mocha(PO2、PO3、PO4 紅、PO0、PO1 綠);動態接線測試以「出口繞過 w-playwright 但不啟動任何瀏覽器」之變異證紅(W1–W3 全紅),不跑修前的直接 Playwright 啟動.
- **`npm i` 會把 `package-lock.json` 的 `version` 同步成 `package.json` 的版本**(本輪 1.0.48 → 1.0.49,`package.json` 本就是 1.0.49):不是改了 version,是 lock 原本落後一版.
- **Bash 工具的 heredoc 附加寫檔會被守門擋下**;sgud 文件一律用 Edit／Write.

## 九、首次取得瀏覽器集中、時限對齊安裝預算(2026-11-25,tul632;規則帳本 R18)

- **隱式安裝實際發生在 `beforeEach`,不是 `before`**:`launchChromium` 帶 `autoInstall: true` 時,首次下載落在 `setupE2e` 的 `beforeEach`(每案例啟動瀏覽器),其時限是全域 `--timeout 180000`;`before` 之 `this.timeout(180000)` 只管建置與起伺服器.盤查報告把站點記為 `before`,以此為準.
- **本機網路快,實際 180 秒不會逾時**(空夾下載約 15 秒,等候者約 17–30 秒),故修前之紅用「同一指令把全域時限按比例縮小」重現:`PLAYWRIGHT_BROWSERS_PATH` 指向空夾,`npx mocha --parallel` 跑四個 e2e 檔 `--timeout 20000`;修前 35 passing／1 failing(`e2e-logout` 之 `"before each" hook` 逾時 20000ms,同檔其餘 10 案未跑),修後同指令 46 passing,且等候者之取得耗時 16.7／22.2／29.3 秒都超過 20 秒而不失敗.這證明機制,不證明 180 秒下必紅;報告須如實寫明.
- **模擬「尚未安裝」不碰使用者層快取**:`PLAYWRIGHT_BROWSERS_PATH="<絕對路徑,正斜線>/tmp/…/pw-xxx" node quiet-run.mjs … -- npm test`(環境變數於行程啟動前設在呼叫端,quiet-run 與 mocha 子行程繼承;w-playwright 載入時讀取,事後設無效);夾內會出現 `chromium_headless_shell-*`、`ffmpeg-*`、`winldd-*`、`.links`、`__dirlock`.每輪驗收換一個新夾,驗完以不跟進連結之方式確認夾內無目錄連結再刪.
- **「安裝恰 1 次」是三項產物各 1 次**:Windows 上 `ensureChromium({ kind: 'headless-shell' })` 下載 headless shell、FFmpeg、Winldd 三項;證據為全部 worker 輸出中 `[e2e-browser] … 真下載:` 三行(同一個 pid)加其餘 worker 之完成行真下載 0 項,不是「一行」.
- **已安裝時 `ensureChromium` 成本約 0.45–0.66 秒**(每個 worker 啟動一個 `cli.js install` 子行程做檢查),可接受,故不另加「目錄已有產物就略過」之捷徑(會與 w-playwright 之判定重複而漂移).
- **`mocha --parallel` 下記憶是每 worker 一份**:跨行程只靠 Playwright 之安裝鎖;同 worker 內檔案共用 ESM 模組實例,故同 worker 之第二個 e2e 檔直接命中記憶.測試記憶時以查詢字串(`./tools/e2eLib.mjs?pwInstall=N`)匯入全新實例,並暫換 `wpw`(套件單例)上之函式為替身、`finally` 還原,不污染同 worker 之其他檔.
- **hook 時限須驗「先設再 await」**:mocha 之 hook 計時器於啟動時即以預設時限起算,`this.timeout()` 設在 `await` 之後只重設仍在跑之計時器;執行後讀 `hook.timeout()` 看起來正確,卻已可能逾時.W4 另以去註解之 hook 原始碼核對 `this.timeout` 在 `await ensureE2eBrowser()` 之前(獨立審查者指出,變異 M12–M14 驗證).
- **逾時失敗須同行程記憶**:不記憶時,同 worker 之 N 個 e2e 檔每檔各等滿預算(最壞 N×15 分鐘);非逾時失敗(離線等)不記憶,下次重試.判斷靠 w-playwright 固定詞彙(`E_INSTALL`＋訊息含 `timed out`),認不出時只是多重試,不會誤記憶.
- **等候安裝鎖有 Playwright 自己的上限**(20 次指數退避,約 8 分鐘,原始碼註解寫 10 分鐘):預算 15 分鐘不等於等候者能等 15 分鐘;屬已知取捨,不在測試端補重試(離線時立即失敗之路徑會變成空轉 15 分鐘).
- **Playwright 之 `Downloading` 輸出帶淡色控制碼**:`Downloading <標題>\u001b[2m from <網址>\u001b[22m`,標題未去碼時日誌尾端殘留 `[2m`;去碼之正則用 `new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g')`,寫成含 `\u001b` 之字串或正則字面會觸發 eslint `no-control-regex`.`npm_config_loglevel` 為 `silent`／`error`／`warn` 時 Playwright 不印此行.
- **行尾不一**:`e2eHelpers.mjs`、sgud、README 為 CRLF,Write 新建之檔為 LF;Edit 會依檔案原行尾寫入.變異腳本之多行錨點須先偵測行尾(`\r\n`)再轉換,否則多行錨點全數落空;Bash 之 `grep -c $'\r'` 在此環境不可信,以 node 讀檔計 `\r\n` 為準.
- **變異腳本**(單點缺陷 → 跑 `unit-pwInstall`、`unit-pwOnly`、`unit-wpwWiring` → 確認至少一案轉紅,16 項皆擊殺)以 `./tmp/` 備份檔還原並比雜湊,結案即清;錨點不存在或不唯一一律拋錯.
- **修前紅(新測試對舊工具)**:`git archive HEAD test src toolg package.json` 解到 `./tmp/<案名>/base/`,複製新測試進去,以 `quiet-run --cwd` 跑;修前之 `e2eLib` 無新匯出,`unit-wpwWiring` 於匯入即失敗,故鏡像副本之該檔以字面值取代該匯入,隔離出 W4 自身之紅(PI0–PI7、PO4、W4 皆紅;PO2 因鏡像根無 `node_modules` 而紅,屬假紅).

## 十、偵測之容許中斷與假時鐘測試(2026-12-25;規則帳本 R19–R21)

- **到時先再檢查一次才放棄**:背景分頁之計時器每分鐘才觸發一次,容許時間 30 秒時,第一次失敗後之下一次觸發必已超過容許時間;若一觸發就判到時,伺服器早已恢復者也會被登出.故有結果之輪於該輪失敗後才判定,只有請求懸置中者由計時器直接判定.
- **判定曾停頓之界線要含輪詢週期**:只用固定值時,週期長於該值者每次觸發都被當成剛睡醒,每次只計一個週期,到時會比預期晚(單元測試 T2c 釘住).
- **喚醒後之先後不固定**:在途請求之失敗可能先於計時器觸發,只在計時器內判斷曾暫停會漏掉,失敗當下也要判斷(T10b).
- **`getTimeHp` 在 Node 內之取時來源**:要有 `window.document` 才讀 `performance.now`,否則用 `process.hrtime`(無法假造);替身環境之 `window` 須同時有 `document` 與 `performance`.
- **mocha 會把 `unhandledRejection` 再發一次**:自行收集者每件收到兩次,以 promise 去重.
- **Playwright `page.clock`**:於 `goto` 前 `install`;`pauseAt` 之時刻須晚於呼叫當下,早於當下即拋錯,故停住點取偵測啟動後半個週期,週期取 1 分鐘;`fastForward` 使到期之計時器至多觸發一次,等同闔蓋睡眠,`runFor` 才會逐次觸發.時鐘作用於整個 context,同 context 之另一分頁亦停住.
- **重試次數無上限之錯誤實作會卡死測試行程**:重試之間沒有間隔,全在微任務內執行,逾時計時器輪不到;替身之 `fetch` 設請求數上限,超過即懸置,由斷言判失敗.
- **伺服器收到之筆數不等於頁面發出之請求數**:假伺服器直接斷線時,若該連線為沿用者,Chromium 之網路層會自行重送一次 GET,伺服器多記一筆而頁面之 `fetch` 只有一次.計次以 `page.on('request')` 為準,伺服器筆數只用於判斷請求已送達.
- **經過時間不可用兩個時刻相減**:計時器與請求之間隔只要跨過一次頁面停頓(短睡眠、`alert`、檔案對話框),差值就含停頓,請求在途時停頓長於容許時間者,伺服器正常仍會登出,反而比不設容許時間更差.改為計時器每次觸發時累加,停頓之間隔只計一個週期.
- **不可改成「停頓後重新起算」**:頁面反覆停頓(例如筆電反覆闔蓋)而伺服器一直離線時,重新起算者永遠到不了;計一個週期則觸發次數有上限(T16d).
- **停頓之界線依頁面是否可見分兩個值**:背景分頁之計時器每分鐘才觸發一次,界線必須大於一分鐘,但可見之頁面沒有節流,用同一個 90 秒會漏掉三十幾秒至九十秒之停頓.判斷可見與否須看前後兩次觸發,只看當下一次者,切換分頁時會把背景之一分鐘當成停頓(T16c).
- **恢復後先執行的多半是計時器,不是網路回應**:停頓期間伺服器其實已回應,但計時器之回呼排在前面;到時當下若間隔異常長就先放過一次,讓回應有機會處理.放過之次數必須有上限且每次中斷重設,否則背景分頁永遠不登出,或第二次中斷沒有保護(T16f–T16h).
- **延後須由計時器觸發時記錄,不可等到判定當下才記**:睡前該輪已失敗者,喚醒時之觸發已把整段睡眠計入,隨即送出新一輪;等該輪失敗時才看「距上一次觸發」,只有數毫秒,看不出剛跨過一次長間隔,喚醒後數毫秒即登出.記在判定當下另有先後問題:失敗先於計時器處理時記到舊序號,下一次觸發隨即失效(T16g、T16i).
- **先後相反之兩種路徑都要能到時**:只在觸發時記錄、失敗當下只略過者,若每輪之失敗都先於計時器處理而該觸發不符記錄條件,會無止盡略過.凡略過一次就要記一次,並以「每輪在途時皆停頓、伺服器一直離線」逐一掃週期、容許時間、停頓長度與兩種先後(T16l).
- **已判為停頓者不可一律不延後**:停頓只計一個週期,看似不必再延後,但輪詢週期不短於容許時間時,一個週期就已到時;伺服器正常而請求在途時停頓,計時器先觸發即登出(T16j).閒置者才不延後.
- **修改到時判定後,以改前版逐事件比對隨機序列,並分頁面可見與否計「較早登出」之數**:只看不符數會被大量之較晚登出掩蓋;可見頁面之較早登出應為 0,不為 0 者逐一看原因.
- **請求失敗當下只可暫算**:該當下也要把「距上一次觸發」計入判定,但寫回累計會與下一次觸發重複計算.
- **真瀏覽器重現停頓之方法**:Playwright 之頁面假時鐘可用 `fastForward` 模擬睡眠,但 `alert` 與忙碌迴圈須用真實時間;對話框由測試端於指定時間後才關閉,週期與容許時間按比例縮小.界線為「週期加 5 秒」,縮小週期後停頓仍須長於 5 秒加週期,否則照計而重現不出來.
- **以開發者工具協定把頁面設為凍結不能重現停頓**:無頭 Chromium 下 `Page.setWebLifecycleState` 設為 frozen 期間計時器與請求照常進行,改前版亦不登出,該探測沒有鑑別力;對話框與忙碌迴圈則改前版每次皆登出.
- **時刻之區間斷言要讓改前版落在區間外**:N7 原以「大於等於、小於等於」包住,改前版恰落在上界而照樣通過;改為睡眠前先累計一個週期,使接續累計與重新起算相差一個週期以上.修前對照須逐案核對轉紅者是否為預期之案,不只看有紅.
- **隨機序列對拍以觸發紀錄獨立重算**:參考模型不重用實作之累計寫法,而是記下每次觸發之時刻與可見與否,於判定時逐段加總,兩者之錯誤才不會相同;並計各分支被走到之次數,避免 0 不一致只是沒走到.
- **rd.strict 於整個設定物件讀不到時亦拋錯**:給了而非一般物件者不能當作未給,否則類別實例內之 `urlForVerify` 會被悄悄忽略.
- **範例之他套件路由須讀該套件之路由表**:`logout` 與 `logoutByToken` 只差名稱,該伺服器對未知路由之回應看不出是範例寫錯.

## 十一、登入與登出之先後、多實例(2026-12-28,ul1741;規則帳本 R22–R25)

- **先後以世代判定,不逐處加旗標**:login 開始、logout 開始、清除令牌皆遞增同一個數,完成時不同即不寫入.逐處加旗標者,每多一種操作就要再想一次它與其他操作之組合;世代只需確認「每個會改變結果之操作都有遞增」與「寫入只有一處」.
- **世代以專案為單位而不以實例**:同一專案之兩個實例共用同一 localStorage 鍵,以實例為單位者,另一實例登出後先前之登入仍會寫回(TK5).
- **登出完成時之清除亦是寫入**:較早開始之登出若較晚完成,會清掉其後登入成功之令牌.判定「其後另有登入成功」用該登入寫入時之世代,不比對 localStorage 前後之值:後者於讀取失敗時分不出來.以所登出之同一令牌再次登入成功者仍須清除,否則登出後令牌還在(TK4).
- **登入被取代者會呼叫 loginError**:使用端常於 loginError 轉址,重複呼叫 login 時先前之一次會走到該處;README 之 Breaking changes 載明以 `msg` 排除.
- **對拍工具先植入差異之必要**:首次植入「少一個可容許之狀態碼」得 0 處不同,原因是回應表漏了該狀態碼,取到未定義之值而被替身當成 200,所有相關案都沒測到.改為遇未定義之回應即以非 0 結束行程;只拋錯不夠,執行各案之外層會接住例外並記成該案之結果.
- **等請求送出後才放行回應**:login 於送出請求前先等待動畫時間(預設 0 仍經計時器),測試與重現程式須先推進時間,否則放行時請求尚未送出.
- **加了測試就先單跑掃描測試原始碼之守門檔**:`unit-noFixedPorts` PN-004 不容許以引號包住之 4 至 5 位純數字(視為寫死之埠),選項測試寫數字字串時用 3 位數(如 `'900'`).本輪直接跑全套才發現而多跑一次.
- **編輯工具會剪掉新字串行尾之空白**:以「`T14 `」為錨點結尾時,案名之空格消失而不報錯;錨點與新字串皆以非空白字元結尾.

## 十二、登入等待期間之登出、同一專案全部實例之偵測(2026-12-29,ul1843;規則帳本 R12、R22)

- **比對須放在取得要比對之值以後**:登出完成當下以「登入所用之令牌」比對,而登入等連線動畫後才取得令牌,等待中者一律比不到.改為登出只記下自己登出了什麼,登入取得令牌後自行比對.查同形時問:這個條件用到之值,在判定當下是否一定已經有了.
- **只補比對還不夠**:令牌在 localStorage 時,登出完成即清除,等待中之登入隨後讀不到,結果又與「登出晚一點完成」者不同(以同一令牌登入者之錯誤不同,以另一令牌登入者被誤擋).先列出「等待中、驗證中、驗證後」三欄之期望,要求前兩欄逐格相同,才看得出這一半;只看外審所列之情形(令牌在網址)看不出來.
- **預設等待 0 毫秒者亦有等待期間**:`delay(0)` 仍經計時器,同步連續呼叫 logout 與 login 時,登出若當下即完成就會落在其間.
- **參考模型寫錯時,先逐事件看一局,不調整受測程式**:隨機程式初次 1/2000 局不符,查為模型把共用登出請求寫成「任何在途之登出」,規則為「該實例前一次之登出」.模型與程式分別依帳本寫成,不符時以帳本判定哪一方錯.
- **對拍之「刻意修正」判定須涵蓋收尾**:對拍以旗標排除走到刻意修正之局,收尾時一併放行未完成之登出,該處漏判使 9,000 局中 19 局被列為不同.600 局時為 0,放大局數才現形;逐局看首個差異之位置即知.
- **node:test 之假計時器會誤刪他案之計時器**:`mock.timers` 之 `clearInterval` 收到前一案(或真實時鐘)所建之 id 時,會移除本案之計時器,本案隨即卡住.偵測改為登記於模組層後,前一案未停止之偵測會在後一案登出時被清除而觸發.替身改為只清除本環境所建者;真瀏覽器無此情形.
- **令牌是否仍留在記憶體,以獨立行程之堆積快照查**:快照含全部字串,測試程式自己寫的字面值也在內,故令牌於執行期組成、查詢亦以片段組成,且須在登出前先查得到(正例)才採信登出後之 0.

## 十三、登出所留快照之來源、令牌記下之時點(2026-12-31,fi1952;規則帳本 R22、R23)

- **替對方留快照時,用對方取值之同一個函數**:登出清除令牌前替等待中之登入留下令牌,原只讀 localStorage,而登入取令牌之次序為網址、localStorage;網址上之令牌於等待期間被應用清掉時,該登入兩處皆讀不到.改為呼叫與登入相同之讀取函數(`getToken`),來源與次序由一處決定.
- **比對用之值須先記下,再做會提早結束之檢查**:開發模式之 `error` 於記下所用令牌前即 reject,「是否已被登出」之比對因而比不到.寫檢查之次序時問:提早結束後仍會執行之收尾,用到哪些值.
- **「移除修正仍通過」之案,多半沒走到該機制**:原 TK4d 之登入於登出完成前已取得令牌,原 O8 之令牌一直在網址,兩者皆不需要快照,移除後結果相同.案例之前置須使結果只能由被驗之機制得到,並逐項移除該機制確認各自轉紅,不只移除整個修正.
- **紅案之訊息須看得出是哪一步不成立**:移除快照後,TK4d 先在讀取不存在之第 2 個請求時拋 TypeError,看不出原因;先斷言請求數再取用.
- **隨機對照之模型須走得到新增之情形**:原模型不改動網址,規則錯了亦 0 不符;加入「網址於等待期間清掉」後,改前版 2000 局中 45 局不符,並另計走到該情形之局數.
- **變異逾時者先以短時限重現,列出轉紅之案**:每案時限 20 秒而數案懸置,合計即逾變異工具之時限而記為逾時;改為 5 秒即以紅案現形.

## 十四、回呼之回傳值改以有無 `then` 方法判定是否等待(2027-01-01;規則帳本 R26)

- **`ispm` 只認原生 Promise 之標籤**:查詢建構器、其他 Promise 函式庫之物件與自設標籤之 Promise 子類皆得 false,以物件本身(恆為真值)參與判定,等於一律通過.須判斷「要不要等」者用 `isThenable`;`ispm` 只適合判斷「是不是原生 Promise」.
- **`isThenable` 對讀取 `then` 即拋錯者回 `false`**,直接當成「不必等」時,該物件又以真值通過判定.改以 `isfun(get(r, 'then'))` 判定:只讀一次,讀取即拋錯者當場拋出而走回呼拋錯之既有處置,其餘與 `await` 之判定相同,不必另寫共用函數.
- **改寫等待判定時,時序須另有一案**:把判定改成一律 `await`,結果值全部相同而只多一個微任務,值之斷言看不出來.以「同步回傳者比已完成之原生 Promise 早一個微任務」釘住(CW4).
- **偽造 Promise 標籤而沒有 `then` 之物件**:原會多等一個微任務,現直接為結果;值相同,只差時序.
