import { loadSrc } from './fakeBrowserEnv.mjs'


//heapDetect: 偵測停止後, 該次之回呼是否仍留在記憶體, 以WeakRef查, 結果以一行JSON輸出{stop,logout}, 各為[停止前,停止後]是否仍留著
//須獨立行程並以node --expose-gc執行(測試用之假時鐘會留著計時器之回呼); 輪詢週期取一小時故不會送出請求, 仍有請求者即結束行程


globalThis.window = {
    document: { visibilityState: 'visible' },
    performance: globalThis.performance,
    location: { href: 'http://127.0.0.1/app/', origin: 'http://127.0.0.1', pathname: '/app/', search: '', port: '' },
}
globalThis.location = globalThis.window.location
globalThis.localStorage = {
    getItem: () => 'tk',
    setItem: () => {},
}
globalThis.fetch = async () => {
    console.log('unexpected request')
    process.exit(1)
}


//isHeld, 回收後查是否仍留著
let isHeld = async (ref) => {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        globalThis.gc()
    }
    return ref.deref() !== undefined
}


//start, 啟動偵測, 只留下停止函數與其回呼之弱參照
let start = async (ll) => {
    let procLogout = () => {}
    let stop = await ll.detect({ timePeriod: 60 * 60 * 1000, procLogout })
    return { stop, ref: new WeakRef(procLogout) }
}


let wui = await loadSrc()
let ll = wui('app', { params: { checkToken: '{origin}/checkToken?token={token}' } }) //未設定登出網址, 登出不送請求而失敗, 仍停止偵測
let rs = {}
for (let kind of ['stop', 'logout']) {
    let d = await start(ll)
    let before = await isHeld(d.ref)
    if (kind === 'stop') {
        d.stop()
    }
    else {
        await ll.logout()
    }
    d.stop = null
    rs[kind] = [before, await isHeld(d.ref)]
}
console.log(JSON.stringify(rs))
