import { getHeapSnapshot } from 'v8'
import { loadSrc } from './fakeBrowserEnv.mjs'


//heapToken: 登入成功後登出, 以堆積快照查令牌字串是否仍留在記憶體, 結果以一行JSON輸出{login,logout,before,after}, before與after為登出前後快照內之出現次數
//須獨立行程並以node --expose-gc執行(mocha行程內另有測試自己持有之令牌); 替身不連線, 未列出之請求即結束行程


//mark, 令牌之辨識字樣, 只於取完快照後才組出, 使快照內不含搜尋用之字串
let mark = () => ['heap', 'token', process.pid].join('~')


//countInHeap, 回收後取堆積快照, 回傳辨識字樣之出現次數
async function countInHeap() {
    'x'.replace(/x/, '') //使正則之最近一次比對輸入(引擎會保留)不是含令牌之網址
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        globalThis.gc()
    }
    let bufs = []
    for await (let b of getHeapSnapshot()) {
        bufs.push(Buffer.from(b))
    }
    return Buffer.concat(bufs).toString('latin1').split(mark()).length - 1
}


let ls = new Map([['app:userToken', mark()]])
globalThis.window = {
    document: { visibilityState: 'visible' },
    performance: globalThis.performance,
    location: { href: 'http://127.0.0.1/app/', origin: 'http://127.0.0.1', pathname: '/app/', search: '', port: '' },
}
globalThis.location = globalThis.window.location
globalThis.localStorage = {
    getItem: (k) => ls.has(k) ? ls.get(k) : null,
    setItem: (k, v) => {
        ls.set(k, v)
    },
}
globalThis.fetch = async (url) => {
    let p = new URL(url).pathname
    if (p !== '/app/api/getUserByToken' && p !== '/logout') {
        console.log(`unexpected request: ${p}`)
        process.exit(1)
    }
    return { status: 200, statusText: 'OK', headers: new Headers(), text: async () => JSON.stringify({ state: 'success', msg: { id: 'u1' } }) }
}

let wui = await loadSrc()
let ll = wui('app', { params: { logOut: '{origin}/logout?token={token}' } })
let stateOf = async (kind) => (await ll[kind]()).state

let login = await stateOf('login')
let before = await countInHeap()
let logout = await stateOf('logout')
let after = await countInHeap()
console.log(JSON.stringify({ login, logout, before, after }))
