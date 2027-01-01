import assert from 'assert/strict'
import { fakeBrowserEnv, loadSrc } from './tools/fakeBrowserEnv.mjs'


//unit-callbackWait: 使用端回呼之回傳值是否等待, 以替身環境驗證, 不連線
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R26, 拋錯與拒絕之處置為R10、R11
describe('unit-callbackWait', function() {

    let KEY = 'app:userToken'
    let PERIOD = 2000
    let USER = { id: 'u1' }
    let OK = { body: { state: 'success', msg: USER } }
    let NG = { body: { state: 'error', msg: 'token expired' } }
    let params = { checkToken: '{origin}/checkToken?token={token}', logOut: '{origin}/logout?token={token}' }

    let wui = null
    let env = null

    before(async function() {
        wui = await loadSrc()
    })

    let close = () => {
        if (env !== null) {
            let e = env
            env = null
            e.restore()
        }
    }

    afterEach(function() {
        close()
    })

    //TaggedPromise, 自設標籤之Promise子類
    class TaggedPromise extends Promise {
        get [Symbol.toStringTag]() {
            return 'TaggedPromise'
        }
    }

    //FORMS, 須等待之回傳形式, mk(start)回傳該形式之物件, start(ok,bad)決定何時以何值完成
    let FORMS = {
        '原生Promise': (start) => new Promise(start),
        '只有then之物件': (start) => ({ then: start }),
        '有then與subscribe之物件': (start) => ({ then: start, subscribe: () => {} }),
        '有then之函數': (start) => Object.assign(() => {}, { then: start }),
        '自設標籤之Promise子類': (start) => new TaggedPromise(start),
    }

    //mkThenThrow, 讀取then即拋錯之物件
    let mkThenThrow = (err) => Object.defineProperty({}, 'then', {
        get() {
            throw err
        },
    })

    //SITES, 各站之流程flow、伺服器回覆reply、是否為流程內回呼hook(拋錯即該流程失敗)、該回呼之後之第一個可觀察步驟next(空字串代表流程函數完成)
    let SITES = {
        'login.afterGetUser': { flow: 'login', fn: 'afterGetUser', reply: OK, hook: true, next: 'afterLogin' },
        'login.afterLogin': { flow: 'login', fn: 'afterLogin', reply: OK, hook: false, next: 'loginSuccess' },
        'login.loginSuccess': { flow: 'login', fn: 'loginSuccess', reply: OK, hook: false, next: '' },
        'login.loginError': { flow: 'login', fn: 'loginError', reply: NG, hook: false, next: '' },
        'detect.procCheckToken': { flow: 'detect', fn: 'procCheckToken', reply: 'ok', hook: true, next: 'procLogout' },
        'logout.procLogout': { flow: 'logout', fn: 'procLogout', reply: 'ok', hook: true, next: 'afterLogout' },
        'logout.afterLogout': { flow: 'logout', fn: 'afterLogout', reply: 'ok', hook: false, next: 'logoutSuccess' },
        'logout.logoutSuccess': { flow: 'logout', fn: 'logoutSuccess', reply: 'ok', hook: false, next: '' },
        'logout.logoutError': { flow: 'logout', fn: 'logoutError', reply: 500, hook: false, next: '' },
    }
    let NAMES = {
        login: ['afterGetUser', 'afterLogin', 'loginSuccess', 'loginError'],
        detect: ['procCheckToken', 'procLogout'],
        logout: ['procLogout', 'afterLogout', 'logoutSuccess', 'logoutError'],
    }
    let TEXT_EXCEPTION = { login: '登入時發生例外', detect: '驗證令牌時發生例外', logout: '登出時發生例外' }

    //run, 執行一站所屬之流程, 該站之回呼為fun, 其餘回呼只記錄並回傳真值; 回傳{evs,names,out,stop}, out為流程函數之結果{ok}或{err}, 未完成者為null, onEvent於每個步驟發生時呼叫(流程函數完成者為空字串)
    let run = async (site, fun, onEvent = () => {}) => {
        let { flow, fn, reply } = SITES[site]
        close()
        env = fakeBrowserEnv({ ls: { [KEY]: 'tk' } })
        env.setReply(reply)
        let r = { evs: [], out: null, stop: null }
        r.names = () => r.evs.map((v) => v[0])
        let opt = { timePeriod: PERIOD }
        for (let name of NAMES[flow]) {
            opt[name] = (arg) => {
                r.evs.push([name, arg])
                onEvent(name)
                return name === fn ? fun() : true
            }
        }
        let ll = wui('app', { params })
        let pm = ll[flow](opt)
        pm.then((v) => {
            r.out = { ok: v }
            if (flow === 'detect') {
                r.stop = v
                return
            }
            onEvent('')
        }, (err) => {
            r.out = { err }
            onEvent('')
        })
        await env.advance(flow === 'detect' ? PERIOD : 500)
        return r
    }

    //assertValue, 該站之回呼以v為結果時之應有狀態
    let assertValue = (site, r, v, tag) => {
        let { flow, fn } = SITES[site]
        if (flow === 'detect') {
            if (v) {
                assert.deepEqual(r.names(), ['procCheckToken'], tag)
                assert.equal(env.activeCount(), 1, tag)
            }
            else {
                assert.deepEqual(r.names(), ['procCheckToken', 'procLogout'], tag)
                assert.equal(r.evs[1][1].text, '驗證令牌失敗', tag)
                assert.ok(r.evs[1][1].msg === r.evs[0][1], tag) //msg為該次之回應
                assert.equal(env.activeCount(), 0, tag)
            }
            return
        }
        assert.ok(r.out !== null && 'ok' in r.out, tag)
        let failed = fn === 'loginError' || fn === 'logoutError' || (fn === 'procLogout' && !v)
        assert.equal(r.out.ok.state, !failed, tag)
        let tail = flow === 'login' ? ['afterLogin', failed ? 'loginError' : 'loginSuccess'] : ['afterLogout', failed ? 'logoutError' : 'logoutSuccess']
        let head = flow === 'login' ? (failed ? [] : ['afterGetUser']) : (fn === 'logoutError' ? [] : ['procLogout'])
        assert.deepEqual(r.names(), [...head, ...tail], tag)
        if (fn === 'procLogout' && !v) {
            assert.equal(r.out.ok.data.text, '登出失敗', tag)
            assert.ok(r.out.ok.data.msg === r.evs[0][1], tag)
        }
    }

    //assertError, 該站之回呼以err失敗時之應有狀態: 流程內回呼走錯誤通道, 結束通知以原拋出值reject且其後之通知不呼叫
    let assertError = (site, r, err, tag) => {
        let { flow, fn, hook } = SITES[site]
        if (!hook) {
            assert.ok(r.out !== null && r.out.err === err, tag)
            assert.equal(r.names().at(-1), fn, tag)
            return
        }
        if (flow === 'detect') {
            assert.deepEqual(r.names(), ['procCheckToken', 'procLogout'], tag)
            assert.equal(r.evs[1][1].text, TEXT_EXCEPTION[flow], tag)
            assert.ok(r.evs[1][1].msg === err, tag)
            assert.equal(env.activeCount(), 0, tag)
            return
        }
        assert.ok(r.out !== null && 'ok' in r.out, tag)
        assert.equal(r.out.ok.state, false, tag)
        assert.equal(r.out.ok.data.text, TEXT_EXCEPTION[flow], tag)
        assert.ok(r.out.ok.data.msg === err, tag)
        assert.deepEqual(r.names(), [fn, ...(flow === 'login' ? ['afterLogin', 'loginError'] : ['afterLogout', 'logoutError'])], tag)
        assert.equal(env.ls.get(KEY), '', tag)
    }

    for (let site of Object.keys(SITES)) {

        it(`CW1 ${site}: 同步值直接為結果, 各種須等待者以其最終結果為結果, 恰啟動一次`, async function() {
            for (let v of [true, false]) {
                assertValue(site, await run(site, () => v), v, `同步值 ${v}`)
                for (let [name, mk] of Object.entries(FORMS)) {
                    let n = 0
                    let r = await run(site, () => mk((ok) => {
                        n += 1
                        ok(v)
                    }))
                    assertValue(site, r, v, `${name} ${v}`)
                    assert.equal(n, 1, `${name} ${v}`)
                }
                assert.deepEqual(env.rejections, [])
            }
        })

        it(`CW2 ${site}: 完成之前不進行其後之步驟, 完成後才接續`, async function() {
            for (let [name, mk] of Object.entries(FORMS)) {
                let done = null
                let r = await run(site, () => mk((ok) => {
                    done = ok
                }))
                await env.flush()
                assert.equal(r.names().at(-1), SITES[site].fn, name) //該回呼之後沒有其他步驟
                assert.ok(SITES[site].flow === 'detect' || r.out === null, name)
                done(false)
                await env.flush()
                assertValue(site, r, false, name)
            }
        })

        it(`CW3 ${site}: 同步拋錯、各種須等待者之拒絕、讀取then即拋錯, 皆依該回呼拋錯處置`, async function() {
            let err = new Error('from callback')
            let funs = {
                '同步拋錯': () => {
                    throw err
                },
                '讀取then即拋錯': () => mkThenThrow(err),
            }
            for (let [name, mk] of Object.entries(FORMS)) {
                funs[`${name}之拒絕`] = () => mk((ok, bad) => {
                    bad(err)
                })
            }
            assert.equal(Object.keys(funs).length, 7)
            for (let [name, fun] of Object.entries(funs)) {
                assertError(site, await run(site, fun), err, name)
                assert.deepEqual(env.rejections, [], name)
            }
        })

        it(`CW4 ${site}: 同步回傳者不延後其後之步驟, 比已完成之原生Promise少一個微任務`, async function() {
            //countTicks, 自該回呼被呼叫至其後第一個可觀察步驟所經之微任務數
            let countTicks = async (fun) => {
                let n = null
                let ended = false
                let step = () => {
                    if (!ended && n < 200) {
                        n += 1
                        queueMicrotask(step)
                    }
                }
                let r = await run(site, () => {
                    n = 0
                    queueMicrotask(step)
                    return fun()
                }, (name) => {
                    if (n !== null && name === SITES[site].next) {
                        ended = true
                    }
                })
                assert.ok(ended, JSON.stringify(r.names()))
                return n
            }
            let groups = [[false, undefined, null, 0, '']]
            if (SITES[site].flow !== 'detect') { //真值者偵測繼續而沒有其後之步驟可觀察, 見CW5
                groups.push([true, {}, { then: 'x' }, [], () => {}])
            }
            for (let vs of groups) { //真值與假值之後之流程不同, 各以同組之首值為基準
                let base = await countTicks(() => Promise.resolve(vs[0]))
                for (let v of vs) {
                    assert.equal(await countTicks(() => v), base - 1, `${typeof v} ${String(vs[0])}`)
                }
            }
        })

    }

    it('CW5 detect: procCheckToken回傳沒有then方法之物件或函數者為真值, 偵測繼續', async function() {
        for (let v of [{}, { then: 'x' }, { then: null }, [], () => {}, 1, 'ok']) {
            let r = await run('detect.procCheckToken', () => v)
            assertValue('detect.procCheckToken', r, v, typeof v)
            await env.advance(PERIOD)
            assert.deepEqual(r.names(), ['procCheckToken', 'procCheckToken'], typeof v)
        }
    })

    it('CW6 detect: 等待只有then之物件期間不重疊檢查, 期間停止者其後之結果不呼叫任何回呼', async function() {
        for (let outcome of ['falsy', 'reject']) {
            let fns = null
            let r = await run('detect.procCheckToken', () => ({
                then: (ok, bad) => {
                    fns = { ok, bad }
                },
            }))
            await env.advance(PERIOD * 3)
            assert.equal(env.reqs.length, 1, outcome)
            r.stop()
            if (outcome === 'falsy') {
                fns.ok(false)
            }
            else {
                fns.bad(new Error('late'))
            }
            await env.advance(PERIOD * 3)
            assert.deepEqual(r.names(), ['procCheckToken'], outcome)
            assert.equal(env.reqs.length, 1, outcome)
            assert.deepEqual(env.rejections, [], outcome)
        }
    })

})
