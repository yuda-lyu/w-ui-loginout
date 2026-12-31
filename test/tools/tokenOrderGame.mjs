import { fakeBrowserEnv } from './fakeBrowserEnv.mjs'


let KEY = 'app:userToken'
let SUPERSEDED = { text: '登入已被後續之登入或登出取代', msg: 'login superseded' }


/**
 * 產生指定種子之亂數函數(mulberry32)
 *
 * @param {Integer} seed 輸入種子整數
 * @returns {Function} 回傳函數, 每次呼叫回傳0(含)至1(不含)之數字
 */
function mulberry32(seed) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}


/**
 * 依規則(規則帳本R22)寫成之模型: 只記各次呼叫之起訖與令牌, 判定時掃描全部紀錄, 不沿用src之世代與標記
 *
 * 規則: ①一次登入開始後又有任何登入或登出開始者, 不生效; ②較早開始之登出, 於該登入期間完成而所登出之令牌即該登入所用者, 不生效;
 * ③不生效者不改動令牌; 生效之登入, 成功者寫入, 失敗者清除; ④登出完成時清除, 惟最近一次登入成功者較該登出晚開始且令牌不同時不清除;
 * ⑤登入於等待結束時取令牌: 網址, 其次localStorage; 兩者皆無而等待期間曾有登出清除令牌者, 以清除當時會取得者(同樣依序為網址、localStorage)計
 *
 * @param {String} ls 輸入localStorage內令牌之初始值
 * @returns {Object} 回傳模型物件
 */
function genModel(ls) {
    let calls = []
    let step = 0
    let lastOk = null //最近一次成功之登入
    let m = { ls, calls }

    m.next = () => {
        step += 1
    }

    m.start = (c) => {
        c.seq = calls.length
        c.at = step
        c.end = null
        c.tk = c.kind === 'logout' ? c.tk : null //登入尚未取得令牌
        calls.push(c)
    }

    //superseded, 該登入目前是否已不生效
    m.superseded = (c) => {
        return calls.some((v) => v.seq > c.seq) || m.revoked(c)
    }

    //revoked, 是否有較早開始之登出, 於該登入期間完成而登出了同一令牌
    m.revoked = (c) => {
        return calls.some((v) => v.kind === 'logout' && v.seq < c.seq && v.end !== null && v.end > c.at && v.tk !== '' && v.tk === c.tk)
    }

    //acquire, 登入等待結束而取令牌, 回傳是否取得
    m.acquire = (c, url) => {
        c.tk = url || m.ls || c.was || ''
        return c.tk !== ''
    }

    //endLogin, 登入完成, res為{state,data}, 回傳該次應得之結果
    m.endLogin = (c, res) => {
        c.end = step
        if (m.superseded(c)) {
            return { state: false, data: SUPERSEDED }
        }
        m.ls = res.state ? c.tk : ''
        if (res.state) {
            lastOk = c
        }
        return res
    }

    //endLogout, 登出完成, url為當時網址之令牌
    m.endLogout = (c, url) => {
        c.end = step
        if (lastOk !== null && lastOk.seq > c.seq && lastOk.tk !== c.tk) {
            return
        }
        let was = url || m.ls
        for (let v of calls) {
            if (v.kind === 'login' && v.end === null && v.tk === null && was !== '') {
                v.was = was
            }
        }
        m.ls = ''
    }

    return m
}


/**
 * 進行一局隨機之登入與登出, 逐事件比對src與模型
 *
 * 令牌之來源為網址(隨機改變, 可不帶)與localStorage(只由src寫入); 同一實例之前一次登出尚未完成而令牌相同者共用其請求, 一起完成
 *
 * @param {Object} opt 輸入設定物件
 * @param {Function} opt.wui 輸入受測函數
 * @param {Function} opt.rand 輸入亂數函數
 * @param {Boolean} opt.burst 輸入是否於全部起跑後才推進時間與完成請求, 此時另以封閉式核對最後之localStorage: 只看最後一次呼叫
 * @returns {Promise} 回傳Promise，resolve為{bad,logs,stat}，bad為null代表全部相符，否則為第一個不符之說明，logs為該局之事件，stat為各種情形之次數
 */
async function playGame({ wui, rand, burst }) {
    let int = (n) => Math.floor(rand() * n)
    let pick = (vs) => vs[int(vs.length)]
    let TKS = ['t1', 't2', 't3']

    let ls0 = pick(['', ...TKS])
    let env = fakeBrowserEnv({ ls: ls0 === '' ? {} : { [KEY]: ls0 } })
    env.setReply((req) => ['/logout', '/app/api/getUserByToken'].includes(new URL(req.url).pathname) ? 'hang' : undefined)

    let logs = []
    let stat = { calls: 0, superseded: 0, revoked: 0, success: 0, waitingLogout: 0, kept: 0 }
    let bad = null
    try {
        let m = genModel(ls0)
        let url = ''
        let now = 0
        let insts = [0, 1].map(() => {
            let wait = pick([0, 500, 1000, 2000])
            return { wait, ll: wui('app', { timeWaitAnimation: wait, params: { logOut: '{origin}/logout?token={token}' } }) }
        })
        let left = 4 + int(5)

        //expect, 記錄該次呼叫應得之結果與回呼
        let expect = (c, res) => {
            c.want = res
            if (c.kind === 'login') {
                c.wantNames.push('afterLogin', res.state ? 'loginSuccess' : 'loginError')
            }
            else {
                c.wantNames.push('afterLogout', res.state ? 'logoutSuccess' : 'logoutError')
            }
        }

        //start, 呼叫一次登入或登出
        let start = async () => {
            left -= 1
            let inst = pick(insts)
            let kind = pick(['login', 'login', 'logout'])
            let c = { kind, inst, names: [], wantNames: [], got: null, want: null, req: null, due: now + inst.wait, hook: null, was: '' }
            let opt = {}
            for (let k of kind === 'login' ? ['afterLogin', 'loginSuccess', 'loginError'] : ['procLogout', 'afterLogout', 'logoutSuccess', 'logoutError']) {
                opt[k] = () => {
                    c.names.push(k)
                    return true
                }
            }
            if (kind === 'login') {
                opt.afterGetUser = () => {
                    c.names.push('afterGetUser')
                    return new Promise((resolve, reject) => {
                        c.hook = { resolve, reject }
                    })
                }
            }
            c.tk = kind === 'logout' ? url || m.ls : ''
            m.start(c)
            let nReq = env.reqs.length
            inst.ll[kind](opt).then((r) => {
                c.got = r
            }, (err) => {
                c.got = { reject: String(err) }
            })
            await env.flush()
            logs.push(`${kind}#${c.seq}(inst${insts.indexOf(inst)}, wait${inst.wait}, url=${url}, tk=${c.tk})`)
            if (kind === 'login') {
                return
            }
            if (c.tk === '') {
                m.endLogout(c, url)
                expect(c, { state: false, data: { text: '無法取得登出用token', msg: 'invalid token' } })
                return
            }
            let prev = m.calls.findLast((v) => v !== c && v.kind === 'logout' && v.inst === inst && v.req !== null) //該實例前一次有送出請求(或共用)之登出
            let shared = prev !== undefined && prev.end === null && prev.tk === c.tk
            c.req = shared ? prev.req : env.reqs[nReq]
            if (env.reqs.length !== nReq + (shared ? 0 : 1)) {
                bad = `logout#${c.seq}之請求數不符`
            }
        }

        //tick, 推進500ms, 等待結束之登入取得令牌
        let tick = async () => {
            now += 500
            let nReq = env.reqs.length
            await env.advance(500)
            logs.push(`tick(url=${url})`)
            for (let c of m.calls.filter((v) => v.kind === 'login' && v.tk === null && v.due <= now && v.end === null).sort((a, b) => a.due - b.due || a.seq - b.seq)) {
                stat.kept += url === '' && m.ls === '' && c.was !== '' ? 1 : 0 //以登出所留下者計
                if (m.acquire(c, url)) {
                    c.req = env.reqs[nReq]
                    nReq += 1
                    let tk = c.req ? new URL(c.req.url).searchParams.get('token') : null
                    if (tk !== c.tk) {
                        bad = `login#${c.seq}送出之令牌${tk}, 應為${c.tk}`
                        return
                    }
                }
                else {
                    expect(c, m.endLogin(c, { state: false, data: { text: '登入時無效令牌', msg: 'invalid token' } }))
                }
            }
            if (env.reqs.length !== nReq) {
                bad = '登入之請求數不符'
            }
        }

        //settle, 決定一個在途請求之結果
        let settle = async (req) => {
            let cs = m.calls.filter((v) => v.req === req)
            if (cs[0].kind === 'logout') {
                let ok = pick([true, true, false])
                logs.push(`end ${cs.map((v) => `logout#${v.seq}`).join()} ${ok}`)
                stat.waitingLogout += m.calls.some((v) => v.kind === 'login' && v.end === null && v.tk === null) ? 1 : 0
                req.settle(ok ? 'ok' : 500)
                for (let c of cs) {
                    m.endLogout(c, url)
                    if (ok) {
                        c.wantNames.push('procLogout')
                    }
                    expect(c, { state: ok, data: ok ? { token: c.tk } : '登出時遭遇錯誤' })
                }
            }
            else {
                let c = cs[0]
                let ok = pick([true, true, false])
                logs.push(`end login#${c.seq} ${ok}`)
                req.settle({ body: ok ? { state: 'success', msg: { id: c.tk } } : { state: 'error', msg: 'x' } })
                if (!ok) {
                    expect(c, m.endLogin(c, { state: false, data: { text: '登入時驗證失敗', msg: 'x' } }))
                }
                else if (m.superseded(c)) {
                    expect(c, m.endLogin(c, null)) //已不生效者不執行afterGetUser
                }
                else {
                    c.wantNames.push('afterGetUser')
                    c.hooking = true
                }
            }
            req.done = true
            await env.flush()
        }

        //release, 結束一個afterGetUser
        let release = async (c) => {
            let ok = pick([true, true, false])
            logs.push(`hook login#${c.seq} ${ok}`)
            c.hooking = false
            expect(c, m.endLogin(c, ok ? { state: true, data: { token: c.tk, user: { id: c.tk } } } : { state: false, data: { text: '登入時發生例外', msg: 'boom' } }))
            if (c.hook === null) {
                bad = `login#${c.seq}未呼叫afterGetUser`
                return
            }
            c.hook[ok ? 'resolve' : 'reject']('boom')
            await env.flush()
        }

        //check, 每次事件後比對
        let check = () => {
            let ls = env.ls.get(KEY) || ''
            if (ls !== m.ls) {
                return `localStorage為${ls}, 應為${m.ls}`
            }
            for (let c of m.calls) {
                let got = c.got && c.got.data && c.got.data.text === '登出時遭遇錯誤' ? { state: c.got.state, data: c.got.data.text } : c.got
                if (JSON.stringify(got) !== JSON.stringify(c.want)) {
                    return `${c.kind}#${c.seq}之結果為${JSON.stringify(got)}, 應為${JSON.stringify(c.want)}`
                }
                if (c.names.join() !== c.wantNames.join()) {
                    return `${c.kind}#${c.seq}之回呼為${c.names}, 應為${c.wantNames}`
                }
            }
            return null
        }

        while (bad === null) {
            m.next()
            let reqs = env.reqs.filter((v) => !v.done)
            let hooks = m.calls.filter((v) => v.hooking)
            let waits = m.calls.filter((v) => v.kind === 'login' && v.tk === null && v.end === null)
            let acts = []
            if (left > 0) {
                acts.push('start', 'start', 'url')
            }
            if (!(burst && left > 0)) {
                acts.push(...reqs.map(() => 'settle'), ...hooks.map(() => 'release'), ...(waits.length > 0 ? ['tick', 'tick'] : []))
            }
            if (acts.length === 0) {
                break
            }
            let act = pick(acts)
            if (act === 'start') {
                await start()
            }
            else if (act === 'url') {
                url = pick(['', '', ...TKS])
                window.location.search = url === '' ? '' : `?token=${url}`
                continue
            }
            else if (act === 'settle') {
                await settle(pick(reqs))
            }
            else if (act === 'release') {
                await release(pick(hooks))
            }
            else {
                await tick()
            }
            bad = bad || check()
        }

        //封閉式核對: 全部起跑後才有任何一次完成者, 最後之localStorage只取決於最後一次呼叫, 與完成之先後無關
        if (burst && bad === null) {
            let c = m.calls.at(-1)
            let want = c.kind === 'login' && c.want.state && !m.calls.some((v) => v.kind === 'logout' && v.tk !== '' && v.tk === c.tk && v.at < c.at) ? c.tk : ''
            if ((env.ls.get(KEY) || '') !== want) {
                bad = `最後之localStorage為${env.ls.get(KEY)}, 應為${want}`
            }
        }

        stat.calls = m.calls.length
        for (let c of m.calls.filter((v) => v.kind === 'login')) {
            stat.superseded += c.want && c.want.data === SUPERSEDED ? 1 : 0
            stat.revoked += c.want && c.want.data === SUPERSEDED && !m.calls.some((v) => v.seq > c.seq && v.at < c.end) ? 1 : 0
            stat.success += c.want && c.want.state ? 1 : 0
        }
    }
    finally {
        env.restore()
    }
    return { bad, logs: bad === null ? [] : logs, stat }
}


export {
    mulberry32,
    playGame
}
