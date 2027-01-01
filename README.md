# w-ui-loginout
A tool for login and logout in browser.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-ui-loginout.svg?style=flat)](https://npmjs.org/package/w-ui-loginout) 
[![license](https://img.shields.io/npm/l/w-ui-loginout.svg?style=flat)](https://npmjs.org/package/w-ui-loginout) 
[![npm download](https://img.shields.io/npm/dt/w-ui-loginout.svg)](https://npmjs.org/package/w-ui-loginout) 
[![npm download](https://img.shields.io/npm/dm/w-ui-loginout.svg)](https://npmjs.org/package/w-ui-loginout) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-ui-loginout.svg)](https://www.jsdelivr.com/package/npm/w-ui-loginout)

## 定位
瀏覽器端以權杖驗證登入、偵測權杖失效與登出之工具

## 何時用 / 不適用
- 適用:網頁載入時以權杖(網址 `?token=` 優先,其次 localStorage)向後端驗證並取得使用者物件(`login`)
- 適用:登入後定期呼叫檢查網址,失敗時停止偵測並通知頁面(`detect`,須設定 `params.checkToken` 網址;回應內容是否有效由 `procCheckToken` 判定,未提供時任何 2xx 皆視為有效;可設定容許伺服器短暫中斷之時間,見〈容許短暫中斷〉)
- 適用:登出時呼叫後端登出網址、清除 localStorage 內之權杖並停止偵測(`logout`,須設定 `params.logOut` 網址)
- 不適用:不提供帳號密碼輸入畫面,也不簽發權杖;登入頁與帳號服務請用 w-web-sso,以帳號密碼向 AD(LDAP)驗證請用 w-ldap(限 Windows 上之 Node.js 服務端)
- 不適用:不判定使用者之功能權限,權限群組與標的之管理與查詢請用 w-web-perm
- 不適用:於 Node.js 呼叫(本套件讀寫 `window` 與 `localStorage`,Node.js 端僅能載入);伺服端要向 w-web-sso 查驗其權杖,請用該套件之 `src/getUserByToken.mjs`(須持有 SSO 後台建立之應用系統金鑰)

## API 一覽
<!-- wpt:api:start files=WUiLoginout.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WUiLoginout | site, [opt], [opt.params], [opt.keyGlobal], [opt.timeWaitAnimation], [opt.defToken], [opt.apiName], [opt.apiNameForVerify], [opt.urlForVerify], [opt.retry] | 前端界面用之使用者登入出輔助功能函數 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-ui-loginout
```

> This package runs in the browser (it uses `window`, `localStorage` and the built-in `fetch`). In Node.js it can be loaded (`require`/`import`), but its functions need a browser environment.

#### Example for browser:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-ui-loginout/blob/master/src/WUiLoginout.mjs)]
```alias
import wui from 'w-ui-loginout/src/WUiLoginout.mjs'

function loginSuccess(data) {
    console.log('login success', data.user)
    // vo.$ui.updateConnState('已連線')
    // vo.$ui.updateUserToken(data.token)
    // vo.$ui.updateUserSelf(data.user)
}

function loginError(data) {
    console.log('login error', data)
    // vo.$ui.updateConnState(data.text)
    // vo.$ui.updateUserToken('')
    // vo.$ui.updateUserSelf(get(vo, `$store.state.userDef`))
    // vo.ready = false
    // vo.msg = data.msg
}

//login
console.log('login...')
let ll = wui('wperm', {
    params: {
        // logOut: '{base}sso/api/logoutByToken?token={token}', //logout讀取
        // checkToken: '{base}sso/api/checkToken?token={token}', //detect讀取
        //以下三鍵不被內建流程讀取, 由使用端取用, 例如ll.getUrl('goSSO')取得取代佔位後之網址, ll.getValue('goSSO')取得原字串
        // logIn: '{base}sso/', //sso之登入頁, 登入後轉往sso後台為該使用者設定之網址
        // goSSO: '{base}sso/?token={token}',
        // goPerm: '{baseNoPort}perm/?token={token}',
    },
})
ll.login({
    afterGetUser: null,
    afterLogin: null,
    loginSuccess,
    loginError,
})
// vo.ll = ll

//detect, 登入成功後定期檢查令牌, 須設定params.checkToken
// ll.detect({
//     timeErrorTolerant: 30000, //暫時無法檢查令牌時之容許毫秒數, 預設0代表不容許
//     procCheckToken: (res) => {
//         if (res.data.msg === 'ipBlocked') {
//             return true //伺服器暫時無法判定, 不當成令牌失效, 略過該輪(判斷方式依伺服器之回應格式而定)
//         }
//         return res.data.state === 'success'
//     },
//     procError: (err) => {
//         console.log('connection lost', err.text)
//     },
//     procRecover: () => {
//         console.log('connection recovered')
//     },
//     procLogout: (err) => {
//         console.log('detect stopped', err.text)
//     },
// })

```

### In a browser(UMD module):

Add script for w-ui-loginout. No other script is required.
```alias
<script src="https://yuda-lyu.github.io/w-ui-loginout/dist/w-ui-loginout.umd.js"></script>
```

The global name contains hyphens, so get it by `window['w-ui-loginout']`.
```alias
let wui = window['w-ui-loginout']
let ll = wui('wperm', {
    params: {
        // logOut: '{base}sso/api/logoutByToken?token={token}',
        // checkToken: '{base}sso/api/checkToken?token={token}',
    },
})
ll.login({
    loginSuccess: (data) => {
        console.log('login success', data.user)
    },
    loginError: (data) => {
        console.log('login error', data.text, data.msg)
    },
})
```

## 用法
最小範例(改寫自 `src/WUiLoginout.mjs` 之 JSDoc 範例)。前置條件:

- 於瀏覽器執行。`{base}` 為目前頁面所在資料夾之網址,各 API 網址由它串接:以 `https://example.com/app/` 或 `https://example.com/app/index.html` 開頁者皆為 `https://example.com/app/`。路徑末段不以 `/` 結尾者一律視為檔名(同頁面內之相對連結);末段不是檔名者(例如前端路由會改變頁面路徑),`urlForVerify` 與 `params` 之網址改給固定值
- 使用端系統之後端須提供三個 GET 端點(w-web-sso 未提供 `api/getUserByToken`):`api/getUserByToken?token=…` 回 `{"state":"success","msg":<使用者物件>}`;`api/checkToken?token=…` 回 `{"state":"success"}`;`api/logout?token=…` 以 2xx 回應
- 頁面有一個 `id="btnLogout"` 之按鈕
- 網址含 `localhost` 時視為開發模式:取不到權杖會改用 `opt.defToken`(預設 `'sys'`)送後端;所用權杖為 `error` 者視為無效權杖,不送出驗證請求,以 `{ text: '登入時無效令牌', msg: 'invalid token' }` 回報,供測試無效權杖之情形

```js
import wui from 'w-ui-loginout/src/WUiLoginout.mjs'

//第 1 引數為專案名稱(權杖存於 localStorage 之 `${site}:userToken`); params 之網址可用 {base}、{token} 等佔位, {token} 會編碼後才併入網址
let ll = wui('mysite', {
    params: {
        checkToken: '{base}api/checkToken?token={token}',
        logOut: '{base}api/logout?token={token}',
    },
})

//登入: 權杖取自網址 ?token= 或 localStorage, 再呼叫 {base}api/getUserByToken?token=… 取得使用者
ll.login({
    loginSuccess: (data) => {
        console.log('login success', data.user)
        //登入成功後定期檢查(預設每 2 秒): 權杖被清除、請求重試後仍失敗或 procCheckToken 回傳 false 時, 停止偵測並呼叫 procLogout, 原因見 err.text
        ll.detect({
            procCheckToken: (res) => res.data.state === 'success',
            procLogout: (err) => {
                console.log('detect stopped', err.text)
            },
        })
    },
    loginError: (data) => {
        console.log('login error', data.text, data.msg)
    },
})

//登出: 呼叫 logOut 網址(未給 procLogout 時成敗只看 HTTP 狀態; 給了者須回傳真值代表成功, 未回傳者視為登出失敗), 清除權杖並停止偵測
document.querySelector('#btnLogout').addEventListener('click', () => {
    ll.logout({
        logoutSuccess: () => {
            console.log('logout success')
        },
    })
})
```

### `params` 之鍵

內建流程只讀取下列兩鍵:

| 鍵 | 讀取者 | 說明 |
| --- | --- | --- |
| `checkToken` | `detect` | 檢查權杖之網址;未設定者 `detect` 不啟動,以 `{ text: '無法取得驗證令牌用設定資訊', msg: 'invalid urlCheckToken' }` reject |
| `logOut` | `logout` | 登出之網址;未設定者視為登出失敗,錯誤為 `{ text: '無法取得登出用設定資訊', msg: 'invalid urlLogOut' }` |

其餘之鍵(例如上方範例之 `logIn`、`goSSO`、`goPerm`)由使用端自行取用:`ll.getUrl('goSSO')` 取得取代佔位後之網址,`ll.getValue('goSSO')` 取得原字串。`site`、`origin`、`originNoPort`、`base`、`baseNoPort` 由本套件填入,於 `params` 給同名之鍵者不採用。

### 登入與登出之結果

`login`、`logout` 皆 resolve 為 `{ state, data }`,`afterLogin`、`afterLogout` 收到同一物件:

| `state` | `login` 之 `data` | `logout` 之 `data` |
| --- | --- | --- |
| `true`(成功) | `{ token, user }` | `{ token }` |
| `false`(失敗) | `{ text, msg }` | `{ text, msg }` |

`loginSuccess`、`loginError`、`logoutSuccess`、`logoutError` 只收到其中之 `data`。

上列回呼與 `afterGetUser`、`logout` 之 `procLogout`、`detect` 之 `procCheckToken` 可同步回傳,亦可回傳 Promise 或其他有 `then` 方法之物件;後者皆等待其完成才繼續,被拒絕者視同該回呼拋錯。`detect` 之 `procLogout`、`procError`、`procRecover` 只作通知,不等待。

`logout` 之 `procLogout(res)` 用於判定登出之回應是否成功,須回傳真值(或最終結果為真值之 Promise)代表成功;回傳假值或未回傳(`undefined`)者視為登出失敗,錯誤為 `{ text: '登出失敗', msg: res }`。只要查看回應而不判定者,改用 `afterLogout`,或於 `procLogout` 結尾回傳 `true`。未給 `procLogout` 時,任何 2xx 皆視為成功。

### 先後呼叫與多個專案

- **後呼叫者為準**:`login` 完成前又呼叫 `login` 或 `logout`,或較早呼叫而尚未完成之 `logout` 於其間登出了同一權杖者,該次 `login` 不論成敗皆不生效,不改動權杖,錯誤為 `{ text: '登入已被後續之登入或登出取代', msg: 'login superseded' }`:`loginError` 收到該錯誤,`afterLogin` 收到 `{ state: false, data: <該錯誤> }`。以 `loginError` 轉址或顯示錯誤者,可由 `msg` 略過這種情形。登入尚在等待 `timeWaitAnimation` 時該 `logout` 已完成者亦同,等待結束時網址與 localStorage 皆無權杖者,以該 `logout` 清除前 `login` 會取得之權杖計;以另一權杖登入者不受該 `logout` 影響。先後只於同一頁面內判定,不含其他分頁。
- **連續登出**:前一次登出之請求尚未完成而再次呼叫 `logout` 者,共用該請求,各次之回呼照常呼叫。
- **登出與偵測**:同一專案建立多個實例時,任一實例之 `logout` 皆停止該專案全部實例進行中之偵測,不論登出成敗,各偵測不再呼叫任何回呼;之後可重新呼叫 `detect`。
- **多個專案**:同一頁面使用多個專案名稱(第 1 引數)時,須各給不同之 `keyGlobal`。各實例以自己建構時之設定為準,`getValue('site')` 固定為建構時之專案名稱。專案名稱須為固定之少數幾個,每個用過之名稱會保留一筆狀態至頁面關閉。

### 容許短暫中斷

伺服器重新啟動或使用者切換網路時,檢查權杖之請求會暫時失敗,而權杖本身仍然有效。`detect` 預設於重試後仍失敗即停止並呼叫 `procLogout`;要容許短暫中斷時給 `timeErrorTolerant`:

```js
ll.detect({
    timeErrorTolerant: 30000,
    procCheckToken: (res) => {
        //伺服器回覆暫時無法判定(此例為回報該來源暫時被封鎖)不代表權杖失效, 回傳 true 略過該輪; 判斷方式依伺服器之回應格式而定
        if (res.data.msg === 'ipBlocked') {
            return true
        }
        return res.data.state === 'success'
    },
    procError: (err) => {
        console.log('connection lost', err.text) //例如顯示「連線中斷,重試中」
    },
    procRecover: () => {
        console.log('connection recovered') //例如收起上述提示
    },
    procLogout: (err) => {
        console.log('detect stopped', err.text)
    },
})
```

`detect` 之選項皆為選填:

| 選項 | 預設 | 說明 |
| --- | --- | --- |
| `timePeriod` | 2000 | 輪詢週期,毫秒整數,1 至 2147483647 |
| `timeErrorTolerant` | 0 | 容許時間,毫秒整數,0 至 9007199254740991;0 代表不容許 |
| `procCheckToken(res)` | 無 | 判定回應是否有效,回傳真值或最終結果為真值之 Promise 代表有效;未給時任何 2xx 皆視為有效 |
| `procLogout(err)` | 無 | 偵測因失敗而停止時呼叫一次 |
| `procError(err)` | 無 | 容許期間,每次中斷呼叫一次:該次檢查(含重試)失敗時即呼叫,請求一直沒有回應者則於已用時間達容許時間之一半時呼叫;未設定容許時間時不呼叫 |
| `procRecover()` | 無 | 中斷後第一次檢查成功時呼叫一次;未設定容許時間時不呼叫 |

`err` 一律為 `{ text, msg }`。設定容許時間後:

- **可容許者**:只有無從得知權杖是否有效之情形,即沒有得到回應(網路錯誤、請求懸置)與狀態碼 408、429、502、503、504。
- **不容許者**:其餘狀態碼(含 401、403、500)、localStorage 內之權杖已清除(例如使用者在另一個分頁登出)、`procCheckToken` 回傳否或拋錯。這些情形立即停止並呼叫 `procLogout`。同一輪之重試中曾得到這類狀態碼者,以該錯誤呼叫 `procLogout`。
- **計算方式**:以經過時間計,不以次數計。自第一次無從得知之檢查送出時起累計,任一次檢查得到 2xx 即歸零;達容許時間仍未恢復,即停止並以最後一次之錯誤呼叫 `procLogout`。
- **停頓不計**:只計頁面實際在執行之時間。裝置睡眠、分頁凍結或對話框(例如 `alert`)擋住頁面之停頓不計,恢復後接續累計。停頓由檢查之計時器久未觸發得知:頁面可見時,超過 `timePeriod` 加 5 秒即視為停頓;分頁在背景時,瀏覽器會把計時器放慢至每分鐘一次,故須超過 `timePeriod` 加 90 秒,未超過者分不出來而照計。
- **分頁在背景時**:照計之間隔可能含短暫睡眠,故已用時間達容許時間而該次觸發距前次已逾兩個週期者,每次中斷會多等一次觸發再判定,睡前之檢查已失敗或仍在途皆同。至多晚於容許時間約兩次觸發之間隔才通知,最後一次檢查沒有立即失敗者另加其等待時間,合計不超過三次。
- **建議值**:30000 至 60000(30 至 60 秒),可涵蓋一般之伺服器重新啟動與網路切換。容許時間須大於檢查請求正常之回應時間之兩倍,否則回應較慢之請求會被當成中斷;設得愈長,伺服器真正停止服務時使用者愈晚得知。

## Breaking changes

晚於 1.0.115 之版本:

- **回呼回傳有 `then` 方法之物件者,皆等待其結果**:適用 `login` 之 `afterGetUser`、`afterLogin`、`loginSuccess`、`loginError`,`logout` 之 `procLogout`、`afterLogout`、`logoutSuccess`、`logoutError`,以及 `detect` 之 `procCheckToken`。不限原生 Promise,其他 Promise 函式庫與查詢建構器等皆同;`procCheckToken`、`procLogout` 以其最終結果判定,被拒絕者視同該回呼拋錯。回傳此類物件而不需等待者,須改為不回傳或回傳 `true`。同步回傳者與回傳原生 Promise 者不必修改。

晚於 1.0.114 之版本:

- **`{base}`、`{baseNoPort}` 改為目前頁面所在資料夾之網址**:原為整個頁面路徑,以 `/index.html` 開頁者會把檔名併入 API 網址而登入不成。以 `/` 結尾之頁面不受影響。頁面路徑不以 `/` 結尾(例如 `https://example.com/app`)而網址寫成 `'{base}/api/…'` 者,`{base}` 由 `https://example.com/app` 改為 `https://example.com/`,須改以 `https://example.com/app/` 開頁,或改給固定之網址。

晚於 1.0.113 之版本:

- **`getValue('site')` 固定為建構時之專案名稱**:不隨 `window` 內參數物件之 `site` 就地改寫而變;其餘之鍵照常採用就地改寫之值。
- **登入等待 `timeWaitAnimation` 期間,較早呼叫之登出先完成,其後網址上之權杖才被移除者**:等待結束時網址與 localStorage 皆無權杖,以登出清除當時 `login` 會取得之權杖(依序為網址、localStorage)計。與所登出者相同即以 `login superseded` 回報,為另一權杖者照常送出驗證。
- **開發模式下所用權杖為 `error` 而該權杖已由較早呼叫之登出登出者**:`login` 以 `login superseded` 回報;沒有該登出者為 `invalid token`。

晚於 1.0.112 之版本:

- **任一實例登出即停止同一專案全部實例之偵測**:原只停止呼叫 `logout` 之實例自己之偵測,同一專案之其他實例仍繼續檢查,並於登出後另以「令牌已清除」呼叫其 `procLogout`。改為全部停止,其 `procLogout` 不再被呼叫。以其他實例之 `procLogout` 得知使用者已登出者,須改用 `logout` 之 `afterLogout` 或 `logoutSuccess`;登出後仍要偵測者須重新呼叫 `detect`。
- **登入於等待 `timeWaitAnimation` 期間,較早呼叫之登出先完成者,結果改為與其他完成先後相同**:以所登出之同一權杖登入者,原會再次登入並寫回該權杖(權杖來自網址),或以「登入時無效令牌」失敗(來自 localStorage;開發模式則改以 `defToken` 登入),改為一律不生效,`loginError` 收到 `msg` 為 `login superseded` 之錯誤,`afterLogin` 收到 `state` 為 `false` 而 `data` 為該錯誤之物件。以 localStorage 內之另一權杖登入者,原會因該登出清除權杖而失敗,改為照常登入。已依 `msg` 略過 `login superseded` 之使用端不必修改。

晚於 1.0.111 之版本:

- **登入完成前又呼叫 `login`、`logout` 者,該次登入不生效**:原先後完成者皆會改動權杖,登出後才完成之登入會再次寫入權杖。改為先前之登入以錯誤 `{ text: '登入已被後續之登入或登出取代', msg: 'login superseded' }` 呼叫 `loginError`,`afterLogin` 收到 `{ state: false, data: <該錯誤> }`,不呼叫 `loginSuccess`。於 `loginError` 轉址而可能重複呼叫 `login` 之使用端,須先排除 `msg` 為 `login superseded` 者。
- **驗證端點須回 `state` 為 `success`**:`login` 原只把 `state` 為 `error` 者視為失敗;改為只有 `state` 為 `success` 且 `msg` 為使用者物件者成功。`state` 為 `error` 者仍為「登入時驗證失敗」,並帶伺服器之 `msg`;沒有 `state`、為其他值或 `msg` 不是使用者物件者,一律為「登入時無法取得使用者資訊」。未回傳 `state` 之伺服器須補上。
- **同一 `keyGlobal` 不可由不同專案共用**:原後建立者覆寫先建立者之設定;改為建構時拋錯 `invalid opt.keyGlobal: must be a key not used by another site`。同一頁面使用多個專案者,須各給不同之 `keyGlobal`。
- **各實例以自己建構時之設定為準**:原每次皆讀 `window` 內之參數物件。就地改寫該物件之網址(例如 `window.___params___.logOut = …`)仍有效;把整個物件換掉、改寫其 `site`,或同一專案重複建立時,先建立之實例不再受影響,須改用新建立之實例。
- **`getValue` 之鍵以字面比對**:原把 `.`、`[` 視為路徑;改為 `params` 之鍵含這些字元者可直接取得,而 `getValue('a.b')` 不再取巢狀之值,須改寫為 `getValue('a').b`。`keyGlobal` 亦可含這些字元。
- **無法存取 localStorage 時改以結果回報**:寫入或清除權杖失敗(例如空間不足)時,`login`、`logout` 原以瀏覽器之例外 reject 且不呼叫結果回呼;改為 `state` 為 `false`,以 `{ text: '登入時發生例外', msg }`、`{ text: '登出時發生例外', msg }` 呼叫 `loginError`、`logoutError`。以 `catch` 處理者須改由回傳值或回呼判斷。
- **連續登出共用請求**:前一次登出之請求尚未完成時,同一網址不再重複送出。
- **網址為純空白者視為無效**:`urlForVerify` 於建構時拋錯 `invalid opt.urlForVerify: must be a non-blank string`;`checkToken`、`logOut` 視為未設定。原會對目前頁面發出請求。
- **`urlForVerify`、`apiNameForVerify` 已含查詢字串者以 `&` 接上 `token`**:原一律接 `?token=`,伺服器讀不到權杖。
- **`getApi` 之路徑須為非空字串**:否則以字串 `invalid path: must be a non-empty string` reject,不發出請求;原會請求 `/undefined` 等網址。
- **`params` 須為一般物件**:類別實例視為未給,須先展開為一般物件(例如 `{ ...obj }`);帶自訂標籤之一般物件改為可用。
- **`detect` 之錯誤**:設定容許時間而同一輪先得到 401 等明確之錯誤、其後之重試沒有回應者,`procLogout` 收到該明確之錯誤,原為最後一次之錯誤;已收到非 2xx 狀態碼而回應本文中斷者,以該狀態碼判定,原視為沒有回應。
- **專案名稱無效時之訊息**改為 `invalid site: must be a non-empty string`,原為 `invalid site`。

晚於 1.0.108 之版本:

- **權杖併入網址時會編碼**:`params` 網址之 `{token}`,以及 `login` 呼叫驗證端點之 `?token=`,皆改以 `encodeURIComponent` 編碼。只含英數字與 `-`、`_`、`.`、`~` 之權杖,編碼前後相同,不受影響。含 `+`、`%`、`&`、`#` 等字元之權杖,以一般之查詢字串解析讀取之伺服器改為收到原權杖(原會收到變形之值);使用端若已自行先把權杖編碼,須移除該編碼,否則會編碼兩次。自行解析原始網址之伺服器須先解碼;把 `{token}` 用於非網址用途者(`getUrl` 之回傳值)會得到編碼後之字串。
- **佔位之全部出現處皆取代**:`{token}`、`{origin}`、`{originNoPort}`、`{base}`、`{baseNoPort}` 原只取代第一處;值內含 `$&` 等樣式者改為原樣放入,不再變形。
- **`timePeriod` 超過 2147483647 者改用預設 2000**;原會使瀏覽器以極短之間隔連續檢查。`timeWaitAnimation` 超過 2147483647 者改用預設 0。兩者之數字字串只收十進位寫法,十六進位等寫法(例如 `'0xbb8'`)不再接受:`timePeriod` 改用預設 2000,`timeWaitAnimation` 改用預設 0(原雖通過檢查,實際只等待 10 毫秒)。
- **`retry` 只收 0 以上之有限整數**(含十進位數字字串,上限 9007199254740991),其他一律改用預設 3;`Infinity` 不再代表無限重試。
- **`urlForVerify`、`apiName`、`apiNameForVerify` 給了而無效即拋錯**:三者決定權杖送往何處,原會改用預設值而把權杖送往使用端沒有指定之端點;改為呼叫 `wui` 時拋出例如 `invalid opt.urlForVerify: must be a string`。`apiName`、`apiNameForVerify` 須為非空字串;`urlForVerify` 須為字串,空字串代表不指定。`undefined` 與 `null` 為未給,仍用預設值。
- **設定物件只認一般物件之自有屬性**:`login`、`logout`、`detect` 之設定以類別實例傳入,或其鍵來自繼承者,視為未給;`wui` 之設定給了而非一般物件者拋錯 `invalid opt: must be a readable object`。`params` 須為物件,否則視為未給。

## Testing (development only)

The browser tests in `test/` (`npm test`) launch Chromium only through [w-playwright](https://www.npmjs.com/package/w-playwright) (a devDependency, `import wpw from 'w-playwright'`); this package depends on neither `playwright` nor `playwright-core` directly. The tests use the headless shell managed by Playwright only (no real Google Chrome, Microsoft Edge or full Chromium is started).

1. **Installation**: `npm i` brings in `playwright-core` (exact version, pinned by w-playwright). Do not install `playwright` or `playwright-core` separately.
2. **Browser download (network needed on the first run)**: the managed headless shell (about 300 MB unpacked, together with ffmpeg and winldd on Windows) is fetched through w-playwright. The first run needs network access. Each browser test file fetches it in a dedicated `before` hook with `wpw.ensureChromium({ timeout })`, which has a 15-minute budget of its own, separate from the build and server hooks. Playwright's install lock makes only one parallel worker download; the others wait for it (Playwright's own lock retries allow a waiter to wait about 8 minutes; on a very slow network a waiter can give up before the download ends). A timed-out fetch fails every later file in the same worker at once instead of waiting again. Launches never install (`autoInstall: false`), so a missing browser fails immediately instead of downloading inside a short hook. To fetch it in advance, run `await wpw.ensureChromium()` (do not use `npx playwright install`: a different Playwright version in the dependency tree could download a different browser build). On Linux, missing system libraries are not installed automatically (w-playwright option `installDeps`).
3. **Offline**: download the browser on a connected machine with the same w-playwright version, copy Playwright's browser folder to the target machine and point the environment variable `PLAYWRIGHT_BROWSERS_PATH` at it. Set it before the tests start; it is read when Playwright is loaded. The folder must be writable: the check before each run takes an install lock inside it.
4. **Real Chrome / Edge**: not used by these tests. Anything that launches them through w-playwright (`channel: 'chrome'` or `'msedge'`) requires the browser to be installed.
5. **Guard argument**: w-playwright always gives exactly one `--disable-features` on every launch (Playwright's default list plus `AutofillAiWalletPrivatePasses` plus the caller's own). Since Chromium 153, every new browser root process on Windows calls `LogonUser` once with a wrong password for the current user, which counts as a failed logon; ten of them within ten minutes lock the account. Disabling that feature prevents it. There is no option to turn the guard off.
6. **Unsupported environment variables**: `PWDEBUG` (inspector mode) and `SELENIUM_REMOTE_URL` make w-playwright reject the launch.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-ui-loginout/global.html).

