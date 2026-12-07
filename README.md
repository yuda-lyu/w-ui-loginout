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
- 適用:登入後定期呼叫檢查網址,失敗時停止偵測並通知頁面(`detect`,須設定 `params.checkToken` 網址;回應內容是否有效由 `procCheckToken` 判定,未提供時任何 2xx 皆視為有效)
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
        // logIn: '{base}sso/?sid=i12-i34-i56-i78', //提供sso指定需返回之專案sid
        // logOut: '{base}sso/api/logout?token={token}',
        // checkToken: '{base}sso/api/checkToken?token={token}',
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
        // logOut: '{base}sso/api/logout?token={token}',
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

- 於瀏覽器執行,且頁面路徑須以 `/` 結尾(`{base}` 為目前頁面之 origin + pathname,各 API 網址由它串接)
- 使用端系統之後端須提供三個 GET 端點(w-web-sso 未提供 `api/getUserByToken`):`api/getUserByToken?token=…` 回 `{"state":"success","msg":<使用者物件>}`;`api/checkToken?token=…` 回 `{"state":"success"}`;`api/logout?token=…` 以 2xx 回應
- 頁面有一個 `id="btnLogout"` 之按鈕
- 網址含 `localhost` 時視為開發模式:取不到權杖會改用 `opt.defToken`(預設 `'sys'`)送後端

```js
import wui from 'w-ui-loginout/src/WUiLoginout.mjs'

//第 1 引數為專案名稱(權杖存於 localStorage 之 `${site}:userToken`); params 之網址可用 {base}、{token} 等佔位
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

//登出: 呼叫 logOut 網址(未給 procLogout 時成敗只看 HTTP 狀態), 清除權杖並停止偵測
document.querySelector('#btnLogout').addEventListener('click', () => {
    ll.logout({
        logoutSuccess: () => {
            console.log('logout success')
        },
    })
})
```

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

