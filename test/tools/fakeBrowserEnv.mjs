import path from 'path'
import { mock } from 'node:test'
import { pathToFileURL } from 'url'
import { fdSrcAbs } from './srcDir.mjs'


//REQ_MAX, 單一案例之請求數上限, 超過者一律懸置: 重試次數無上限之錯誤實作會於同一輪無止盡請求而卡死測試行程, 以此使其停下而由斷言判失敗
let REQ_MAX = 500


//setImmediateReal, 載入時取得之真實setImmediate(假時鐘不影響)
let setImmediateReal = setImmediate


/**
 * 於Node以替身提供src所需之瀏覽器環境(window、localStorage、fetch、setInterval、performance.now), 供單元測試以假時鐘驗證計時相關之行為
 *
 * 時間由advance與sleep推進, 不等待真實時間: performance.now為自有之虛擬時刻, setTimeout與setInterval為node:test之mock.timers;
 * fetch不連線, 每次請求依reply決定結果: 'ok'(200)、3位數之狀態碼數字、'neterr'(拒絕)、'hang'(懸置, 由回傳之請求記錄之settle決定結果)、
 * 物件{status,body,cut}(status預設200, body為字串或可序列化之值, cut為true代表已收到狀態碼而讀取本文時中斷); reply亦可為函數(req,次序)=>結果
 * reply給了上列以外之結果(例如函數對未列出之網址回傳undefined)者為未預期之請求, 該次請求以網路錯誤結束, 並於restore時拋錯使該案失敗, 不以預設之成功帶過
 * 使用後須呼叫restore還原全域
 *
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.href='http://127.0.0.1/app/'] 輸入頁面網址字串
 * @param {Object} [opt.ls={}] 輸入localStorage之初始內容物件
 * @param {String} [opt.visibility=undefined] 輸入document.visibilityState之初始值字串，例如'visible'、'hidden'，未給代表document無此屬性(無從得知頁面是否可見)，可由setVisibility改變
 * @returns {Object} 回傳環境物件{ls,reqs,intervals,rejections,getNow,setReply,setVisibility,setLsHook,flush,advance,sleep,shift,activeCount,restore}；setLsHook(fun)設定localStorage存取前呼叫之函數fun(動作,鍵,值)，動作為'get'或'set'，其拋錯即為該次存取拋錯，給null取消
 */
function fakeBrowserEnv(opt = {}) {
    let { href = 'http://127.0.0.1/app/', ls: lsInit = {}, visibility = undefined } = opt
    let u = new URL(href)
    let now = 1000 //虛擬之performance.now
    let ls = new Map(Object.entries(lsInit))
    let reqs = []
    let intervals = [] //曾建立之輪詢計時器{ms,active}
    let rejections = [] //未處理之rejection之原因
    let reply = 'ok'
    let unexpected = [] //未預期之請求之網址

    //isReply, 是否為可用之結果
    let isReply = (r) => {
        return ['ok', 'neterr', 'hang'].includes(r) || (Number.isInteger(r) && r >= 100 && r <= 599) || (typeof r === 'object' && r !== null)
    }

    //respond, 依結果產生回應
    let respond = (r) => {
        if (!isReply(r) || r === 'hang') {
            throw new Error(`invalid reply: ${String(r)}`)
        }
        if (r === 'neterr') {
            return Promise.reject(new TypeError('Failed to fetch'))
        }
        let o = typeof r === 'object' ? r : {}
        let status = o.status || (typeof r === 'number' ? r : 200)
        let body = 'body' in o ? o.body : { state: status === 200 ? 'success' : 'error', msg: `m${status}` }
        return Promise.resolve({
            status,
            statusText: `st${status}`,
            headers: new Headers(),
            text: async () => {
                if (o.cut) {
                    throw new TypeError('terminated')
                }
                return typeof body === 'string' ? body : JSON.stringify(body)
            },
        })
    }

    //fetchFake
    let fetchFake = (url) => {
        let req = { url, t: now, reply }
        reqs.push(req)
        let r = typeof reply === 'function' ? reply(req, reqs.length) : reply
        if (!isReply(r)) {
            unexpected.push(url)
            return Promise.reject(new TypeError('Failed to fetch'))
        }
        if (r === 'hang' || reqs.length > REQ_MAX) {
            return new Promise((resolve, reject) => {
                req.settle = (v) => {
                    respond(v).then(resolve, reject)
                }
            })
        }
        return respond(r)
    }

    //globals, 以描述子替換, 供restore還原
    let olds = []
    let define = (key, value) => {
        olds.push([key, Object.getOwnPropertyDescriptor(globalThis, key)])
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true, enumerable: true })
    }
    let doc = {
        visibilityState: visibility,
    }
    define('window', {
        document: doc,
        location: { href, origin: u.origin, pathname: u.pathname, search: u.search, port: u.port },
        performance: { now: () => now },
    })
    define('location', globalThis.window.location) //wsemi之isDev讀全域location之href判定開發模式
    let lsHook = null
    define('localStorage', {
        getItem: (k) => {
            if (lsHook !== null) {
                lsHook('get', k)
            }
            return ls.has(k) ? ls.get(k) : null
        },
        setItem: (k, v) => {
            if (lsHook !== null) {
                lsHook('set', k, v)
            }
            ls.set(k, String(v))
        },
    })
    define('fetch', fetchFake)

    //setInterval、clearInterval, 於假時鐘外層記錄建立與清除
    mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
    let setIntervalMock = globalThis.setInterval
    let clearIntervalMock = globalThis.clearInterval
    let ids = new Map()
    globalThis.setInterval = (fun, ms) => {
        let id = setIntervalMock(fun, ms)
        let o = { ms, active: true }
        ids.set(id, o)
        intervals.push(o)
        return id
    }
    globalThis.clearInterval = (id) => {
        if (!ids.has(id)) {
            return //非本環境所建者略過(同瀏覽器): 前一案留下之偵測於本案登出時亦被停止, 交給假時鐘者會誤刪本案之計時器
        }
        ids.get(id).active = false
        clearIntervalMock(id)
    }

    //onRejection, mocha收到後會再發一次同一事件, 故以promise去重
    let seen = new WeakSet()
    let onRejection = (reason, promise) => {
        if (!seen.has(promise)) {
            seen.add(promise)
            rejections.push(reason)
        }
    }
    process.on('unhandledRejection', onRejection)

    //flush, 等目前可完成之非同步流程全部完成(替身之回應只經微任務, 於下一個真實之setImmediate前已完成)
    let flush = async () => {
        for (let i = 0; i < 3; i++) {
            await new Promise((resolve) => setImmediateReal(resolve))
        }
    }

    //advance, 推進時間, 計時器依序觸發; 每步500ms, 測試之週期須為其倍數
    let advance = async (ms) => {
        for (let i = 0; i < ms; i += 500) {
            now += 500
            mock.timers.tick(500)
            await flush()
        }
    }

    //sleep, 頁面停頓(裝置睡眠、分頁凍結、對話框擋住頁面): 單調時鐘前進而計時器皆未觸發
    let sleep = (ms) => {
        now += ms
    }

    //shift, 計時器之時間格點相對於時鐘提前ms: 時鐘不動而計時器前進, 滿一個週期即觸發. 供模擬瀏覽器於停頓後先補觸發一次、下一次仍落在原時間格點(距喚醒不足一個週期)
    let shift = async (ms) => {
        for (let i = 0; i < ms; i += 500) {
            mock.timers.tick(500)
            await flush()
        }
    }

    //restore
    let restore = () => {
        process.off('unhandledRejection', onRejection)
        globalThis.setInterval = setIntervalMock
        globalThis.clearInterval = clearIntervalMock
        mock.timers.reset()
        for (let [key, desc] of olds.reverse()) {
            if (desc === undefined) {
                delete globalThis[key]
            }
            else {
                Object.defineProperty(globalThis, key, desc)
            }
        }
        if (unexpected.length > 0) {
            throw new Error(`unexpected request: ${unexpected.join(', ')}`)
        }
    }

    return {
        ls,
        reqs,
        intervals,
        rejections,
        getNow: () => now,
        setReply: (r) => {
            reply = r
        },
        setVisibility: (v) => {
            doc.visibilityState = v
        },
        setLsHook: (fun) => {
            lsHook = fun
        },
        flush,
        advance,
        sleep,
        shift,
        activeCount: () => intervals.filter((v) => v.active).length,
        restore,
    }
}


/**
 * 載入受測之src(目錄由fdSrcAbs決定)
 *
 * @returns {Promise} 回傳Promise，resolve為WUiLoginout函數
 */
async function loadSrc() {
    let m = await import(pathToFileURL(path.join(fdSrcAbs(), 'WUiLoginout.mjs')).href)
    return m.default
}


export {
    fakeBrowserEnv,
    loadSrc
}
