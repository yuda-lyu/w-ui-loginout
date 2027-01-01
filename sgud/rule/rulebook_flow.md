# 規則帳本:登入、登出與偵測之流程

本檔為 `rulebook.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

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

## R10 對外錯誤一律 `{text, msg}`,非預期例外依流程包裝(B2,Q4)

- **規則**:交給 afterLogin/loginError(及 login 回傳之 data)、afterLogout/logoutError(及 logout 回傳之 data)、detect 之 procLogout、以及 `detect()` 之 reject 者,一律為 `{text, msg}`.本套件自行判定之錯誤沿用既有文字;流程中之非預期例外(含流程內回呼拋錯,R11)包成:login `{text:'登入時發生例外', msg:<原拋出值>}`、logout `{text:'登出時發生例外', msg:<原拋出值>}`、detect `{text:'驗證令牌時發生例外', msg:<原拋出值>}`.已是 `{text, msg}` 形狀(物件且 `text` 為字串、具 `msg` 屬性)者原樣傳遞.
- **msg 型別(L2,維持並文件化)**:login 之連線錯誤為字串(`err.toString()`,例 `Error: Request failed with status code 500`);logout、detect 之連線錯誤為 Error 物件(非 2xx 帶 status/response);非預期例外為原拋出值;其餘為字串代碼(`invalid token`、`invalid user`、`invalid urlLogOut`、`invalid urlCheckToken`、`login superseded`)、伺服器之 msg(登入時驗證失敗)或回應物件(登出失敗、驗證令牌失敗).
- **不變(下游依賴)**:login 成功之 `data.token`、`data.user`;loginError 之 `{text, msg}` 形狀;localStorage 鍵.
- **修前**:afterGetUser、logout 之 procLogout 拋錯時 data 為原生 Error;procCheckToken 拋錯時 procLogout 收原生 Error;detect 啟動時之例外(如 params 值非字串)使 `detect()` reject 原生 Error.
- **測試**:e2e-login B2-L、e2e-logout B2-O、B2-O2、e2e-detect B2-D、B2-D2;logout 之 procLogout 回傳假值或沒有回傳者視為登出失敗,見 unit-token TK12;localStorage 存取失敗者見 R24.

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

- **規則**:`getUrl` 之 `{token}`、`{origin}`、`{originNoPort}`、`{base}`、`{baseNoPort}` 皆以 wsemi `replace` 取代全部出現處,值內之 `$&` 等不展開;令牌併入網址之站點一律以 `encodeURIComponent` 編碼.範本非字串者拋 TypeError(R10 包裝之依據).`{base}`、`{baseNoPort}` 為目前頁面所在資料夾之網址:路徑末段不以 `/` 結尾者視為檔名而去除(同頁面內之相對連結),使以 `/index.html` 開頁者與以 `/` 開頁者之 API 網址相同(2026-12-31).
- **站點全集**(令牌併入網址):`getUrl`(detect 與 logout 之網址由此取得)、`addToken()`(login 之 `urlForVerify` 與 `apiNameForVerify` 共用;網址已含 `?` 者以 `&` 接上),共 2 處(`Grep "encodeURIComponent\(" src`).
- **相容**:只含英數字與 `-`、`_`、`.`、`~` 之令牌編碼前後相同,不受影響;含 `+`、`%`、`&`、`#` 等字元者,伺服器由收到被改變或截斷之值改為收到原令牌;使用端若已自行先編碼者須移除,否則會編碼兩次.
- **測試**:`test/unit-options.test.mjs` O5–O9(含 O5b)、O11;e2e-options P2、P9、P10.

## R22 登入與登出先後呼叫時以後呼叫者為準(2026-12-28)

- **規則**:
  1. **世代**:以專案(site)為單位記一個遞增之世代,每次 login 開始、logout 開始皆遞增;清除令牌不遞增(較晚開始而尚未完成之登入不得因此失效).login 完成時世代已與開始時不同者,不論成敗皆不寫入、不清除令牌,`state` 為 `false`,以固定之 `{text:'登入已被後續之登入或登出取代', msg:'login superseded'}` 呼叫 afterLogin 與 loginError.不以逐處加旗標之方式處理.
  2. **檢查兩次**:取得使用者資訊後、afterGetUser 之前一次(已被取代者不執行 afterGetUser),寫入前再一次(afterGetUser 等待期間亦可能被取代).
  3. **唯一寫入處**:令牌之寫入與清除只在 `setToken()`.
  4. **logout 完成時清除令牌**,惟登出期間已另有較晚開始之 login 以其他令牌登入成功者不清除;以所登出之同一令牌再次登入成功者照樣清除.登出期間開始而登出完成時尚未完成之登入,所用令牌與所登出者相同即不生效,不同者照常完成並寫入;結果不隨兩者之完成先後而變,亦不隨登入取得令牌之時點而變.
     - **比對於取得令牌後才做**:登出完成時把所登出之令牌記入每個尚未完成之登入(`tokensOut`),不在當下比對.登入須等連線動畫(`timeWaitAnimation`,為 0 者仍經計時器)後才取得令牌,當下比對者對等待中之登入一律比不到.
     - **清除前替等待中之登入留下令牌**(`keepToken`、`tokenKept`):登入讀取令牌之先後不變(等待結束時讀網址,其次 localStorage),兩者皆無而等待期間曾有登出清除令牌者,以清除當時該登入會取得之令牌計,不分來源,同樣依序為網址、localStorage(`getToken()`).少了這一步,同樣之呼叫會因登出早一點完成而成為「登入時無效令牌」:以另一令牌登入者被誤擋,以同一令牌登入者之錯誤不同.網址之令牌亦須留下:應用可能於登出完成後、登入取得前把它自網址移除.清除時兩者皆已沒有者保留前一次登出所留下者;無法讀取 localStorage 者不留,登出照常進行.
     - **先記下所用之令牌再檢查**:`doing.token` 之指派先於無效令牌之判定(含開發模式之 `error`),該令牌已由較早開始之登出登出者始得回報 `login superseded`.
     - **沒有令牌而失敗之登出**不登出任何令牌,不使期間之登入失效.
  5. **連續登出**:同一實例前一次之登出請求尚未完成而網址相同者共用該請求;各次之流程內回呼、清除與結束通知照常執行.
  6. detect 只讀令牌,無寫入處;進行中之一輪於停止後完成者不呼叫回呼(R12①).
  7. **已登出之令牌不留在記憶體**:`setToken()` 清除時一併清掉 `tokenSaved`;無法清除 localStorage 者保留.
- **已知限制**:登入等待期間,網址之令牌於登出完成之前即被移除且 localStorage 亦無令牌者,登出清除時已沒有可留下者,登入以「登入時無效令牌」回報(與沒有該登出時相同);只於同一頁面之同一份模組內判定;其他分頁、使用端直接改寫 localStorage、或同一頁面載入兩份本套件者不在內.共用登出請求只限同一實例(他實例同時登出者各送一次,伺服器端重複登出無害).登入先完成而成功、其後該令牌才由較早開始之登出清除者,登入已回報成功,無法收回.`sessions` 每個用過之專案名稱保留一筆至頁面關閉,沒有移除之介面(專案名稱為固定少數,每筆只有數個純值與空集合).
- **盤點指令**:`Grep "localStorage\.setItem" src` → 恰 1 處(`setToken`);`Grep "nextEpoch\(" src` → 3 處(定義、login 開始、logout 開始).
- **同形站點(2026-12-29 盤點)**:各實例自有之狀態逐一核對應否以專案為單位:進行中之偵測(已改,R12);共用之登出請求(刻意不套,見已知限制);設定 `conf`(刻意不套,R23).登入登出完成時才判定之條件逐一核對是否依賴尚未取得之值:所用令牌(已改);所登出之令牌於呼叫當下即取得,不適用.
- **測試**:`test/unit-token.test.mjs` TK1–TK5(含 TK4c、TK4d)、TK8、TK8b、TK10、TK11;`test/unit-tokenOrder.test.mjs` TO1–TO7(含 TO4b、TO4c、TO5b;TO7 為隨機程式與依規則寫成之模型 `test/tools/tokenOrderGame.mjs` 比對);e2e-logout O8、O8b.記下所登出之令牌(`tokensOut`)與留下令牌(`keepToken()`)兩步各自移除時,TK4d 與 O8b 皆轉紅.

## R23 多實例:各以建構時之設定為準(2026-12-28)

- **規則**:各函數一律用建構時之 `site` 與 `conf`,不經 `window[keyGlobal]` 取用.`window[keyGlobal]` 與 `conf` 為同一物件,就地改寫其網址者照常採用;換掉整個物件或改寫其 `site` 者不影響既有實例:`getValue('site')` 固定為建構時之專案名稱,不讀 `conf.site`.`window[keyGlobal]` 已為其他專案之設定(`site` 為非空字串且不同)者,建構時拋錯 `invalid opt.keyGlobal: must be a key not used by another site`,不覆寫;同一專案重複建立不拋錯,全域參數為最後建立者.
- **鍵名以字面使用**:`keyGlobal` 與 `params` 之鍵以路徑陣列或中括號存取,不組成字串路徑;`getValue('a.b')` 取鍵 `a.b`,不取巢狀之值.
- **盤點指令**:`Grep "window\[|get\(window" src` → 恰 3 處(可見與否、檢查是否已被占用、寫入);`Grep "conf\.site|getValue\('site'\)" src` → 只有 JSDoc 1 處.
- **測試**:`test/unit-token.test.mjs` MI1–MI5;`test/unit-options.test.mjs` O10、O10b.

## R24 localStorage 存取失敗依流程回報,不使 login 與 logout reject(2026-12-28)

- **規則**:login 寫入失敗視為登入失敗(`登入時發生例外`),並清除原有之令牌;logout 清除失敗視為登出失敗(`登出時發生例外`);兩者原已失敗而清除又失敗者保留原錯誤.讀取失敗屬流程中之非預期例外(R10).皆照常呼叫結果回呼.
- **測試**:`test/unit-token.test.mjs` TK6、TK6b、TK7、TK7b.

## R25 登入驗證結果只認 success(2026-12-28)

- **規則**:驗證端點之回應 `state` 為 `success` 且 `msg` 為有內容之物件者才算登入成功;`state` 為 `error` 者為「登入時驗證失敗」並帶其 `msg`;其餘(其他狀態、沒有 `state`、非物件)一律為「登入時無法取得使用者資訊」.
- **依據**:已知使用端之伺服器以同一轉換函數回傳,`state` 只有 `success`(`msg` 為使用者物件)、`error`、`cancelled` 三種,只認 `success` 不會誤拒.
- **測試**:`test/unit-token.test.mjs` TK9;e2e-login L1、L4、L7、L8.

## R26 等待使用端回呼之回傳值者,以有無 `then` 方法判定(2027-01-01)

- **規則**:①流程內等待回呼之回傳值者,一律經 `isWait(r)` 判定:有 `then` 方法之物件或函數皆等待(原生 Promise、其他 Promise 函式庫、查詢建構器、自設標籤之 Promise 子類),與 `await` 之判定相同;不以 `ispm` 判定(只認原生 Promise 之標籤,其餘物件會以物件本身為真值而參與判定).②其餘回傳值直接為結果,不經 `await`,同步回傳者其後之步驟不延後.③讀取 `then` 即拋錯者視同該回呼拋錯(R11),不以物件本身為真值;故以 `isfun(get(r, 'then'))` 判定(讀取即拋出),不以 `isThenable`(對該類物件回 `false`).④只作通知而不等待者(`notify()`,R11②)以 async 包裝,同步拋錯與拒絕皆成為未處理之拒絕,不屬本條.
- **盤點指令**:Grep `isWait\(` 於 `src/WUiLoginout.mjs` 應為定義 1 處與使用 9 處;Grep `ispm\(` 於 `src/` 應為 0.
- **站點全集(9 項,已套)**:login 之 afterGetUser、afterLogin、loginSuccess、loginError;logout 之 procLogout、afterLogout、logoutSuccess、logoutError;detect 之 procCheckToken.**刻意不套**:`notify()`(只通知)、`pmConvertResolve(checkTokenCore)`(包裝之對象為本套件自己之 async 函數).
- **測試**:`test/unit-callbackWait.test.mjs` CW1～CW6.
