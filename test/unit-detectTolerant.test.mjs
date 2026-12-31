import assert from 'assert/strict'
import { fakeBrowserEnv, loadSrc } from './tools/fakeBrowserEnv.mjs'


//unit-detectTolerant: detect之容許中斷(timeErrorTolerant、procError、procRecover), 以假時鐘驗證, 不等待真實時間
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R19
describe('unit-detectTolerant', function() {

    let PERIOD = 2000 //輪詢週期, 第n輪於起動後n*2000ms
    let TOL = 10000 //容許時間
    let N_ROUND = 4 //一輪之請求數: 1次加預設重試3次

    let wui = null
    let env = null

    before(async function() {
        wui = await loadSrc()
    })

    beforeEach(function() {
        env = fakeBrowserEnv({ ls: { 'app:userToken': 'tk' } })
    })

    afterEach(function() {
        env.restore()
        env = null
    })

    //start, 建立實例並啟動偵測, evs依序記錄各回呼{name,arg,t}, on可覆寫各回呼之行為
    let start = async (opt = {}, on = {}, wopt = {}) => {
        let evs = []
        let mk = (name, def) => {
            return (...args) => {
                evs.push({ name, arg: args[0], n: args.length, t: env.getNow() })
                return on[name] ? on[name](args[0]) : def
            }
        }
        let ll = wui('app', { params: { checkToken: '{origin}/checkToken?token={token}', logOut: '{origin}/logout?token={token}' }, ...wopt })
        let t0 = env.getNow()
        let optDetect = {
            timePeriod: PERIOD,
            timeErrorTolerant: TOL,
            procCheckToken: mk('check', true),
            procLogout: mk('logout'),
            procError: mk('error'),
            procRecover: mk('recover'),
            ...opt,
        }
        let stop = await ll.detect(optDetect)
        let names = () => evs.map((v) => v.name)
        let of = (name) => evs.filter((v) => v.name === name)
        return { ll, stop, evs, names, of, t0, optDetect }
    }

    //assertEnded, 偵測已結束: 無計時器, 其後不再請求、不再呼叫回呼
    let assertEnded = async (r) => {
        assert.equal(env.activeCount(), 0)
        let nReq = env.reqs.length
        let nEv = r.evs.length
        env.setReply('ok')
        await env.advance(TOL * 3)
        assert.equal(env.reqs.length, nReq)
        assert.equal(r.evs.length, nEv)
    }

    it('T1 中斷短於容許時間後恢復: 不呼叫procLogout, 恢復後仍有檢查請求', async function() {
        let r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check'])
        env.setReply('neterr')
        await env.advance(PERIOD * 4)
        assert.equal(env.reqs.length, 1 + N_ROUND * 4) //容許期間每輪照常重試
        env.setReply('ok')
        await env.advance(PERIOD)
        let n = env.reqs.length
        await env.advance(PERIOD * 10)
        assert.equal(env.reqs.length, n + 10)
        assert.equal(r.of('logout').length, 0)
        assert.equal(env.activeCount(), 1)
        assert.equal(env.intervals.length, 1) //計時器只建立一個
    })

    it('T2 中斷達容許時間: 自第一次無從得知起算, 到達時以最後一次之錯誤呼叫procLogout恰一次並停止', async function() {
        let r = await start()
        await env.advance(PERIOD)
        let codes = [502, 503, 502, 503, 429, 504] //第2至第7輪
        let tFail = r.t0 + PERIOD * 2
        env.setReply((req) => codes[(req.t - tFail) / PERIOD])
        await env.advance(PERIOD * 5)
        assert.equal(r.of('logout').length, 0) //經過8000ms, 未達
        await env.advance(PERIOD)
        assert.equal(r.of('logout').length, 1)
        let e = r.of('logout')[0]
        assert.equal(e.t - tFail, TOL)
        assert.deepEqual(Object.keys(e.arg).sort(), ['msg', 'text'])
        assert.equal(e.arg.text, '驗證令牌時遭遇錯誤')
        assert.equal(e.arg.msg.status, 504)
        await assertEnded(r)
    })

    it('T2b 容許時間以經過時間計而不以次數計: 週期不同而到達時刻相同', async function() {
        for (let period of [500, 1000, 5000]) {
            env.reqs.length = 0
            env.setReply('neterr')
            let r = await start({ timePeriod: period })
            await env.advance(period + TOL)
            assert.equal(r.of('logout').length, 1, `period=${period}`)
            assert.equal(r.of('logout')[0].t - r.of('error')[0].t, TOL, `period=${period}`)
            assert.equal(env.activeCount(), 0)
        }
    })

    it('T2c 輪詢週期長於1分鐘: 相鄰兩次觸發之正常間隔不視為曾停頓', async function() {
        env.setReply('neterr')
        let r = await start({ timePeriod: 120000, timeErrorTolerant: 300000 })
        await env.advance(120000 * 3)
        assert.deepEqual(r.names(), ['error'])
        await env.advance(120000) //自第一輪起算經過360000ms
        assert.deepEqual(r.names(), ['error', 'logout'])
    })

    it('T3 兩次短中斷其間成功一次: 不累計', async function() {
        let r = await start()
        for (let i = 0; i < 3; i++) {
            env.setReply('neterr')
            await env.advance(PERIOD * 4) //每次6000至8000ms, 合計超過容許時間
            env.setReply('ok')
            await env.advance(PERIOD)
        }
        assert.equal(r.of('logout').length, 0)
        assert.equal(r.of('error').length, 3)
        assert.equal(r.of('recover').length, 3)
    })

    it('T4 容許期間localStorage之令牌被清除: 下一週期立即通知, 不再發請求', async function() {
        let r = await start()
        env.setReply('neterr')
        await env.advance(PERIOD * 2)
        let n = env.reqs.length
        env.ls.set('app:userToken', '')
        await env.advance(PERIOD)
        assert.equal(r.of('logout').length, 1)
        assert.deepEqual(r.of('logout')[0].arg, { text: '令牌已清除', msg: 'invalid token' })
        assert.equal(r.of('logout')[0].t - r.t0, PERIOD * 3)
        assert.equal(env.reqs.length, n)
        await assertEnded(r)
    })

    for (let code of [400, 401, 403, 404, 500, 501, 505]) {
        it(`T5 狀態碼${code}不容許: 該輪即停止並通知, 不呼叫procError`, async function() {
            env.setReply(code)
            let r = await start()
            await env.advance(PERIOD)
            assert.deepEqual(r.names(), ['logout'])
            assert.equal(r.evs[0].arg.text, '驗證令牌時遭遇錯誤')
            assert.equal(r.evs[0].arg.msg.status, code)
            assert.equal(env.reqs.length, N_ROUND)
            await assertEnded(r)
        })
    }

    for (let code of [408, 429, 502, 503, 504]) {
        it(`T6 狀態碼${code}可容許: 恢復後繼續, 未恢復則於到時通知`, async function() {
            env.setReply(code)
            let r = await start()
            await env.advance(PERIOD * 3)
            assert.deepEqual(r.names(), ['error'])
            assert.equal(r.evs[0].arg.msg.status, code)
            env.setReply('ok')
            await env.advance(PERIOD)
            assert.deepEqual(r.names(), ['error', 'check', 'recover'])
            env.setReply(code)
            await env.advance(PERIOD + TOL)
            assert.deepEqual(r.names(), ['error', 'check', 'recover', 'error', 'logout'])
            assert.equal(r.evs[4].arg.msg.status, code)
            await assertEnded(r)
        })
    }

    it('T7 未給timeErrorTolerant、為0或無效: 重試後仍失敗即停止並通知, 不呼叫procError與procRecover', async function() {
        for (let v of [undefined, null, 0, '0', -1, 1.5, NaN, Infinity, 'abc', true, [], {}]) {
            for (let reply of ['neterr', 503]) {
                env.reqs.length = 0
                env.setReply('ok')
                let r = await start({ timeErrorTolerant: v })
                await env.advance(PERIOD)
                env.setReply(reply)
                await env.advance(PERIOD)
                assert.deepEqual(r.names(), ['check', 'logout'], `v=${String(v)}`)
                assert.equal(r.evs[1].arg.text, '驗證令牌時遭遇錯誤')
                assert.equal(r.evs[1].arg.msg.message, reply === 'neterr' ? 'Network Error' : 'Request failed with status code 503')
                assert.equal(env.reqs.length, 1 + N_ROUND)
                await assertEnded(r)
            }
        }
    })

    it('T7b 未給timeErrorTolerant而請求懸置: 維持等待該請求, 期間令牌清除亦於該請求結束後才得知', async function() {
        env.setReply('hang')
        let r = await start({ timeErrorTolerant: undefined })
        await env.advance(TOL * 3)
        env.ls.set('app:userToken', '')
        await env.advance(PERIOD * 3)
        assert.deepEqual(r.names(), [])
        assert.equal(env.reqs.length, 1)
        env.reqs[0].settle('ok')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check', 'logout'])
        assert.equal(r.evs[1].arg.text, '令牌已清除')
    })

    it('T7c timeErrorTolerant可為數字字串', async function() {
        env.setReply('neterr')
        let r = await start({ timeErrorTolerant: String(TOL) })
        await env.advance(PERIOD + TOL - PERIOD)
        assert.deepEqual(r.names(), ['error'])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
    })

    it('T8 請求一直懸置: 已用時間達容許時間之一半即呼叫procError, 不等該請求結束, 到時以網路錯誤通知procLogout恰一次, 期間只有一個請求, 該請求其後完成亦不呼叫回呼', async function() {
        env.setReply('hang')
        let r = await start()
        await env.advance(PERIOD * 3) //第一輪於2000ms送出, 至此已用4000ms
        assert.deepEqual(r.names(), [])
        await env.advance(PERIOD) //已用6000ms
        assert.deepEqual(r.names(), ['error'])
        assert.deepEqual(Object.keys(r.evs[0].arg).sort(), ['msg', 'text'])
        assert.equal(r.evs[0].arg.text, '驗證令牌時遭遇錯誤')
        assert.equal(r.evs[0].arg.msg.message, 'Network Error')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error']) //每次中斷只通知一次
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
        assert.equal(r.evs[1].t - r.t0, PERIOD + TOL)
        assert.equal(r.evs[1].arg.text, '驗證令牌時遭遇錯誤')
        assert.equal(r.evs[1].arg.msg.message, 'Network Error')
        assert.equal(env.reqs.length, 1)
        env.reqs[0].settle('ok')
        await assertEnded(r)
        assert.equal(env.reqs.length, 1)
    })

    it('T8b 先有錯誤後懸置: 自第一次無從得知起算, 以最後一次之錯誤通知', async function() {
        env.setReply(502)
        let r = await start()
        await env.advance(PERIOD)
        env.setReply(503)
        await env.advance(PERIOD)
        env.setReply('hang')
        await env.advance(PERIOD * 3)
        assert.deepEqual(r.names(), ['error'])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
        assert.equal(r.evs[1].t - r.t0, PERIOD + TOL)
        assert.equal(r.evs[1].arg.msg.status, 503)
        await assertEnded(r)
    })

    it('T8c 該輪已失敗而重試懸置: 下一週期即呼叫procError, 重試成功則恢復', async function() {
        env.setReply((req, n) => n === 1 ? 503 : 'hang')
        let r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), [])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        assert.equal(r.evs[0].arg.msg.status, 503)
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        env.setReply('ok')
        env.reqs[1].settle('ok')
        await env.flush()
        assert.deepEqual(r.names(), ['error', 'check', 'recover'])
        await env.advance(TOL * 2)
        assert.equal(r.of('logout').length, 0)
    })

    it('T8d 回應較慢: 已用時間未達容許時間之一半者不屬中斷, 達一半者呼叫procError, 其後得到回應即呼叫procRecover, 皆不登出', async function() {
        for (let [n, names] of [[3, []], [4, ['error']], [5, ['error']]]) {
            env.reqs.length = 0
            env.setReply('hang')
            let r = await start()
            await env.advance(PERIOD * n) //第一輪於2000ms送出, 已用(n-1)*2000ms
            assert.deepEqual(r.names(), names, `n=${n}`)
            env.setReply('ok')
            env.reqs[0].settle('ok')
            await env.flush()
            assert.deepEqual(r.names(), names.length > 0 ? ['error', 'check', 'recover'] : ['check'], `n=${n}`)
            await env.advance(TOL)
            assert.equal(r.of('error').length, names.length, `n=${n}`)
            assert.equal(r.of('logout').length, 0, `n=${n}`)
            assert.equal(r.of('check').length, 1 + TOL / PERIOD, `n=${n}`)
            r.stop()
        }
    })

    it('T8e 恢復後之請求懸置: 為新的中斷, 不沿用前一次中斷之錯誤與已用時間', async function() {
        env.setReply(503)
        let r = await start()
        await env.advance(PERIOD * 3)
        env.setReply('ok')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'check', 'recover'])
        env.setReply('hang')
        await env.advance(PERIOD * 3) //於PERIOD*5送出, 已用4000ms
        assert.deepEqual(r.names(), ['error', 'check', 'recover'])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'check', 'recover', 'error'])
        assert.equal(r.evs[3].arg.msg.message, 'Network Error')
        await env.advance(PERIOD)
        assert.equal(r.of('logout').length, 0)
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'check', 'recover', 'error', 'logout'])
        assert.equal(r.evs[4].arg.msg.message, 'Network Error')
        assert.equal(r.evs[4].t - r.t0, PERIOD * 5 + TOL)
    })

    it('T8f procError於請求懸置時之門檻: 已用時間恰為容許時間之一半即通知', async function() {
        for (let [tol, ms] of [[8000, 4000], [8001, 6000], [7999, 4000]]) {
            env.setReply('hang')
            let r = await start({ timeErrorTolerant: tol })
            await env.advance(PERIOD * 4)
            assert.deepEqual(r.evs.map((v) => [v.name, v.t - r.t0 - PERIOD]), [['error', ms]], `tol=${tol}`)
            r.stop()
        }
    })

    it('T8g 請求懸置而容許時間短於一個週期: 到時仍先呼叫procError再呼叫procLogout', async function() {
        env.setReply('hang')
        let r = await start({ timeErrorTolerant: 1 })
        await env.advance(PERIOD * 2)
        assert.deepEqual(r.names(), ['error', 'logout'])
        assert.equal(r.evs[1].t - r.t0, PERIOD * 2)
        await assertEnded(r)
    })

    it('T8h 請求於兩次觸發之間失敗: 距上一次觸發之時間計入該次判定, 已達容許時間者當下即通知; 未達者不重複計入其後之累計', async function() {
        for (let [tol, ms, names] of [
            [3500, 3500, ['error', 'logout']], //失敗當下恰達, 不等下一次觸發
            [4500, 6000, ['error', 'logout']], //失敗當下未達, 下一輪(4000)亦未達, 再下一輪才到時
        ]) {
            env.reqs.length = 0
            env.setReply((req, n) => n === 1 ? 'hang' : 'neterr')
            let r = await start({ timeErrorTolerant: tol })
            await env.advance(PERIOD + 3500)
            env.reqs[0].settle('neterr')
            await env.flush()
            await env.advance(TOL)
            assert.deepEqual(r.names(), names, `tol=${tol}`)
            assert.equal(r.evs[1].t - r.t0 - PERIOD, ms, `tol=${tol}`)
            r.stop()
        }
    })

    it('T9 請求懸置中令牌被清除: 下一週期立即通知, 不等該請求結束', async function() {
        env.setReply('hang')
        let r = await start()
        await env.advance(PERIOD * 2)
        env.ls.delete('app:userToken')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['logout'])
        assert.deepEqual(r.evs[0].arg, { text: '令牌已清除', msg: 'invalid token' })
        env.reqs[0].settle('ok')
        await assertEnded(r)
    })

    it('T9b procCheckToken等待中: 不計為無從得知, 而令牌被清除仍立即通知', async function() {
        let done = null
        let r = await start({}, {
            check: () => new Promise((resolve) => {
                done = resolve
            })
        })
        await env.advance(TOL * 3)
        assert.deepEqual(r.names(), ['check'])
        assert.equal(env.reqs.length, 1)
        env.ls.set('app:userToken', '')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check', 'logout'])
        assert.equal(r.evs[1].arg.text, '令牌已清除')
        done(true)
        await assertEnded(r)
    })

    it('T9c 背景分頁每分鐘才觸發一次而procCheckToken等待中: 已得到回應, 不計時、不通知', async function() {
        let done = null
        let r = await start({}, {
            check: () => new Promise((resolve) => {
                done = resolve
            })
        })
        await env.advance(PERIOD)
        env.setVisibility('hidden')
        for (let i = 0; i < 5; i++) {
            env.sleep(60000 - PERIOD)
            await env.advance(PERIOD)
        }
        assert.deepEqual(r.names(), ['check'])
        done(true)
        await env.flush()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check', 'check'])
        done(true)
        r.stop()
    })

    it('T10 中斷期間睡眠: 停頓不計入, 喚醒後接續累計', async function() {
        let ms = 3600 * 1000
        env.setReply('neterr')
        let r = await start()
        await env.advance(PERIOD * 2) //已用2000ms
        env.sleep(ms)
        await env.advance(PERIOD) //喚醒後第一次觸發, 仍失敗; 該間隔只計一個週期, 已用4000ms
        assert.deepEqual(r.names(), ['error'])
        await env.advance(PERIOD * 2)
        assert.deepEqual(r.names(), ['error']) //跨睡眠仍屬同一次中斷, 不重複通知
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
        assert.equal(r.evs[1].t - r.evs[0].t, TOL + ms)
        await assertEnded(r)
    })

    it('T10b 睡眠時請求在途, 喚醒後該請求先於計時器失敗: 不計睡眠期間', async function() {
        env.setReply('hang')
        let r = await start({}, {}, { retry: 0 })
        await env.advance(PERIOD)
        env.sleep(3600 * 1000)
        env.setReply('neterr')
        env.reqs[0].settle('neterr')
        await env.flush()
        assert.deepEqual(r.names(), ['error'])
        env.setReply('ok')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'check', 'recover'])
    })

    it('T10c 睡眠時請求在途而喚醒後仍懸置: 停頓不計入, 喚醒後接續累計', async function() {
        let ms = 3600 * 1000
        env.setReply('hang')
        let r = await start()
        await env.advance(PERIOD * 2) //已用2000ms
        env.sleep(ms)
        await env.advance(PERIOD) //已用4000ms
        assert.deepEqual(r.names(), [])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
        assert.equal(r.evs[1].t - r.t0, PERIOD + TOL + ms)
    })

    it('T10d 背景分頁每分鐘才觸發一次: 不視為曾停頓, 中斷期間照計, 到時多等一次觸發才登出', async function() {
        env.setVisibility('hidden')
        env.setReply('neterr')
        let r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        env.sleep(60 * 1000) //下一次觸發與前次相隔62秒, 已逾容許時間
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        env.sleep(60 * 1000)
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
        await assertEnded(r)
    })

    it('T10e 背景分頁每分鐘才觸發一次而已恢復: 先檢查才判定, 不因兩次檢查相隔超過容許時間而登出', async function() {
        env.setVisibility('hidden')
        env.setReply('neterr')
        let r = await start()
        await env.advance(PERIOD)
        env.setReply('ok')
        env.sleep(60 * 1000)
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'check', 'recover'])
    })

    it('T10f 時間取單調時鐘: 系統時間前進或倒退一天皆不影響', async function() {
        let nowReal = Date.now
        try {
            for (let shift of [86400 * 1000, -86400 * 1000]) {
                let base = 1700000000000
                let t0 = env.getNow()
                Date.now = () => base + env.getNow() - t0
                env.setReply('neterr')
                let r = await start()
                await env.advance(PERIOD * 2)
                base += shift //校時
                await env.advance(TOL - PERIOD * 2)
                assert.deepEqual(r.names(), ['error'], `shift=${shift}`)
                await env.advance(PERIOD)
                assert.deepEqual(r.names(), ['error', 'logout'], `shift=${shift}`)
            }
        }
        finally {
            Date.now = nowReal
        }
    })

    it('T11 procError與procRecover: 每次中斷各一次, 先後固定, procError收到{text,msg}, procRecover無引數', async function() {
        let r = await start()
        await env.advance(PERIOD)
        env.setReply('neterr')
        await env.advance(PERIOD * 3)
        env.setReply('ok')
        await env.advance(PERIOD * 2)
        env.setReply(503)
        await env.advance(PERIOD * 2)
        env.setReply('ok')
        await env.advance(PERIOD * 2)
        assert.deepEqual(r.names(), ['check', 'error', 'check', 'recover', 'check', 'error', 'check', 'recover', 'check'])
        let [e1, e2] = r.of('error')
        assert.deepEqual(Object.keys(e1.arg).sort(), ['msg', 'text'])
        assert.equal(e1.arg.text, '驗證令牌時遭遇錯誤')
        assert.equal(e1.arg.msg.message, 'Network Error')
        assert.equal(e1.t - r.t0, PERIOD * 2) //第一次發生時即通知
        assert.equal(e2.arg.msg.status, 503)
        let rec = r.of('recover')
        assert.deepEqual(rec.map((v) => v.n), [0, 0])
        assert.equal(rec[0].t - r.t0, PERIOD * 5)
    })

    it('T11b 恢復後令牌已無效: 只呼叫procLogout, 不呼叫procRecover', async function() {
        env.setReply('neterr')
        let r = await start({}, { check: () => false })
        await env.advance(PERIOD * 2)
        env.setReply('ok')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'check', 'logout'])
        assert.equal(r.evs[2].arg.text, '驗證令牌失敗')
        await assertEnded(r)
    })

    it('T11c procError與procRecover拋錯或reject: 不吞(成為未處理之rejection), 不影響偵測之進行與狀態', async function() {
        for (let mode of ['throw', 'reject']) {
            env.rejections.length = 0
            let fail = (name) => () => {
                let err = new Error(`boom-${name}`)
                if (mode === 'throw') {
                    throw err
                }
                return Promise.reject(err)
            }
            env.setReply('neterr')
            let r = await start({}, { error: fail('error'), recover: fail('recover') })
            await env.advance(PERIOD * 3)
            env.setReply('ok')
            await env.advance(PERIOD * 2)
            env.setReply('neterr')
            await env.advance(PERIOD + TOL)
            assert.deepEqual(r.names(), ['error', 'check', 'recover', 'check', 'error', 'logout'], mode)
            assert.deepEqual(env.rejections.map((v) => v.message), ['boom-error', 'boom-recover', 'boom-error'], mode)
        }
    })

    it('T11d procError與procRecover未給或非函數: 視為未給, 容許照常', async function() {
        for (let v of [undefined, null, 'fun', {}]) {
            env.rejections.length = 0
            env.setReply('neterr')
            let r = await start({ procError: v, procRecover: v })
            await env.advance(PERIOD * 2)
            env.setReply('ok')
            await env.advance(PERIOD)
            env.setReply('neterr')
            await env.advance(PERIOD + TOL)
            assert.deepEqual(r.names(), ['check', 'logout'])
            assert.deepEqual(env.rejections, [])
        }
    })

    it('T12 容許期間呼叫停止函數、再次detect或logout: 前一偵測不再呼叫任何回呼, 不留計時器', async function() {
        for (let how of ['stop', 'detect', 'logout']) {
            for (let reply of ['neterr', 'hang']) {
                env.reqs.length = 0
                env.ls.set('app:userToken', 'tk')
                env.setReply(reply)
                let r = await start()
                await env.advance(PERIOD * 3)
                let nEv = r.evs.length
                let pending = env.reqs[0]
                let stop2 = null
                let nCheck2 = 0
                env.setReply('ok')
                if (how === 'stop') {
                    r.stop()
                }
                if (how === 'detect') {
                    stop2 = await r.ll.detect({
                        timePeriod: PERIOD,
                        procCheckToken: () => {
                            nCheck2 += 1
                            return true
                        },
                    })
                }
                if (how === 'logout') {
                    await r.ll.logout()
                }
                assert.equal(env.activeCount(), how === 'detect' ? 1 : 0, how)
                if (reply === 'hang') {
                    pending.settle('neterr')
                }
                await env.advance(TOL * 2)
                assert.equal(r.evs.length, nEv, `${how} ${reply}`)
                if (how === 'detect') {
                    assert.equal(nCheck2, TOL * 2 / PERIOD) //新偵測照常進行
                    stop2()
                }
                assert.equal(env.activeCount(), 0)
            }
        }
    })

    it('T12b 於回呼內呼叫停止函數: 其後不再呼叫任何回呼', async function() {
        //到時之procError(請求懸置而第一次得知中斷)內停止者, 不再呼叫procLogout
        let r = null
        env.setReply('hang')
        r = await start({ timeErrorTolerant: 1 }, { error: () => r.stop() })
        await env.advance(PERIOD + TOL * 2)
        assert.deepEqual(r.names(), ['error'])
        assert.equal(env.activeCount(), 0)

        //已用時間過半之procError內停止者
        env.setReply('hang')
        r = await start({}, { error: () => r.stop() })
        await env.advance(PERIOD + TOL * 2)
        assert.deepEqual(r.names(), ['error'])
        assert.equal(env.activeCount(), 0)

        //中斷之procError內停止
        env.setReply('neterr')
        r = await start({}, { error: () => r.stop() })
        await env.advance(PERIOD + TOL * 2)
        assert.deepEqual(r.names(), ['error'])
        assert.equal(env.activeCount(), 0)

        //procCheckToken內停止者, 不再呼叫procRecover
        env.setReply('neterr')
        r = await start({}, {
            check: () => {
                r.stop()
                return true
            }
        })
        await env.advance(PERIOD)
        env.setReply('ok')
        await env.advance(TOL)
        assert.deepEqual(r.names(), ['error', 'check'])
        assert.equal(env.activeCount(), 0)
    })

    it('T13 同一輪之重試中曾得明確之錯誤回覆: 不屬無從得知, 該輪即停止', async function() {
        env.setReply((req, n) => n === 1 ? 401 : 'neterr')
        let r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['logout'])
        assert.equal(env.reqs.length, N_ROUND)
        await assertEnded(r)
    })

    it('T13b 已得明確之錯誤回覆而重試懸置: 不呼叫procError, 到時以該錯誤通知', async function() {
        env.setReply((req, n) => n === 1 ? 401 : 'hang')
        let r = await start()
        await env.advance(PERIOD + TOL)
        assert.deepEqual(r.names(), ['logout'])
        assert.equal(r.evs[0].arg.msg.status, 401)
        await assertEnded(r)
    })

    it('T13c 前一輪之明確錯誤經重試成功後, 其後之中斷仍可容許', async function() {
        env.setReply((req, n) => n === 1 ? 401 : 'ok')
        let r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check'])
        env.setReply('neterr')
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check', 'error'])
    })

    it('T13d 同一輪先得明確之錯誤回覆而其後之重試無從得知: 以最近一次之明確錯誤通知', async function() {
        for (let [replies, status] of [
            [[401, 503, 503, 503], 401],
            [[401, 'neterr', 'neterr', 'neterr'], 401],
            [[503, 401, 'neterr', 503], 401],
            [[401, 403, 503, 'neterr'], 403],
            [[503, 503, 503, 401], 401],
        ]) {
            let i0 = env.reqs.length
            env.setReply((req, n) => replies[n - i0 - 1])
            let r = await start()
            await env.advance(PERIOD)
            let tag = replies.join()
            assert.deepEqual(r.names(), ['logout'], tag)
            assert.equal(r.evs[0].arg.text, '驗證令牌時遭遇錯誤', tag)
            assert.equal(r.evs[0].arg.msg.status, status, tag)
            await assertEnded(r)
        }

        //容許時間為最小值1者亦同
        let i0 = env.reqs.length
        env.setReply((req, n) => [401, 503, 503, 503][n - i0 - 1])
        let r = await start({ timeErrorTolerant: 1 })
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['logout'])
        assert.equal(r.evs[0].arg.msg.status, 401)
        await assertEnded(r)
    })

    it('T13e 未設定容許時間者: 以最後一次重試之錯誤通知', async function() {
        let replies = [401, 403, 502, 503]
        env.setReply((req, n) => replies[n - 1])
        let r = await start({ timeErrorTolerant: 0 })
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['logout'])
        assert.equal(r.evs[0].arg.msg.status, 503)
        await assertEnded(r)
    })

    it('T13f 已收到明確之錯誤狀態碼而回應本文中斷: 不屬無從得知, 該輪即停止並以該狀態碼通知', async function() {
        env.setReply({ status: 401, cut: true })
        let r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['logout'])
        assert.equal(r.evs[0].arg.msg.status, 401)
        await assertEnded(r)

        //對照: 狀態碼為2xx而本文中斷者屬無從得知
        env.setReply({ status: 200, cut: true })
        r = await start()
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        r.stop()
    })

    it('T14 容許期間procCheckToken拋錯: 立即停止並通知', async function() {
        let r = await start({}, {
            check: () => {
                throw new Error('boom-check')
            }
        })
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['check', 'logout'])
        assert.equal(r.evs[1].arg.text, '驗證令牌時發生例外')
        assert.equal(r.evs[1].arg.msg.message, 'boom-check')
        await assertEnded(r)
    })

    it('T15 procCheckToken對暫時無法判定之回覆回傳真值: 略過該輪, 不登出', async function() {
        let blocked = true
        let r = await start({}, {
            check: (res) => blocked ? true : res.data.state === 'success'
        })
        await env.advance(TOL * 2)
        blocked = false
        await env.advance(PERIOD)
        assert.equal(r.of('check').length, TOL * 2 / PERIOD + 1)
        assert.equal(r.of('logout').length, 0)
    })

    //pause, 檢查請求在途時頁面停頓ms毫秒, 其後該請求得到結果v; order為恢復當下先處理計時器('timer')或先處理回應('reply'); 計時器已到期故恢復當下即觸發
    let pause = async (ms, order, v) => {
        let req = env.reqs.at(-1)
        await env.advance(PERIOD - 500)
        env.sleep(ms)
        if (order === 'timer') {
            await env.advance(500)
            req.settle(v)
            await env.flush()
        }
        else {
            req.settle(v)
            await env.flush()
            await env.advance(500)
        }
    }

    it('T16 頁面可見, 檢查請求在途時停頓長於容許時間而伺服器正常: 無任何通知, 恢復後照常檢查', async function() {
        env.setVisibility('visible')
        for (let tol of [30000, 60000]) {
            for (let ms of [35000, 60000, 85000]) {
                for (let order of ['timer', 'reply']) {
                    env.reqs.length = 0
                    let tag = `tol=${tol} ms=${ms} order=${order}`
                    env.setReply((req, n) => n === 2 ? 'hang' : 'ok')
                    let r = await start({ timeErrorTolerant: tol })
                    await env.advance(PERIOD * 2)
                    assert.equal(env.reqs.length, 2)
                    await pause(ms, order, 'ok')
                    await env.advance(PERIOD * 5)
                    assert.deepEqual([...new Set(r.names())], ['check'], tag)
                    assert.equal(r.of('check').length, order === 'timer' ? 7 : 8, tag) //回應先者於恢復當下之觸發另檢查一次
                    r.stop()
                }
            }
        }
    })

    it('T16b 頁面可見, 停頓後該請求失敗且其後連續失敗10秒才恢復: 不登出, procError與procRecover各一次', async function() {
        env.setVisibility('visible')
        for (let ms of [35000, 60000, 85000]) {
            for (let order of ['timer', 'reply']) {
                env.reqs.length = 0
                let tag = `ms=${ms} order=${order}`
                env.setReply((req, n) => n === 2 ? 'hang' : (n === 1 ? 'ok' : 'neterr'))
                let r = await start({ timeErrorTolerant: 30000 })
                await env.advance(PERIOD * 2)
                await pause(ms, order, 'neterr')
                await env.advance(10000)
                assert.deepEqual(r.names(), ['check', 'error'], tag)
                env.setReply('ok')
                await env.advance(PERIOD)
                assert.deepEqual(r.names(), ['check', 'error', 'check', 'recover'], tag)
                r.stop()
            }
        }
    })

    it('T16c 判定曾停頓之界線: 前後兩次觸發皆可見者為週期加5秒, 其餘(含無從得知者)為週期加90秒; 超過者該間隔只計一個週期, 未超過者照計', async function() {
        let P = 500
        let tol = 100000
        let cases = [
            //前次觸發時, 本次觸發時, 停頓, 是否照計
            ['visible', 'visible', 5000, true],
            ['visible', 'visible', 5500, false],
            ['hidden', 'hidden', 5500, true],
            ['hidden', 'hidden', 90000, true],
            ['hidden', 'hidden', 90500, false],
            ['visible', 'hidden', 5500, true],
            ['visible', 'hidden', 90000, true],
            ['visible', 'hidden', 90500, false],
            ['hidden', 'visible', 5500, true],
            ['hidden', 'visible', 90000, true],
            ['hidden', 'visible', 90500, false],
            [undefined, undefined, 5500, true],
            [undefined, undefined, 90000, true],
            [undefined, undefined, 90500, false],
        ]
        for (let [v0, v1, ms, counted] of cases) {
            let tag = `${v0} ${v1} ${ms}`
            env.reqs.length = 0
            env.setVisibility(v1) //起動時與第一次觸發時不同, 前次觸發時之可見與否須逐次更新
            env.setReply('neterr')
            let r = await start({ timePeriod: P, timeErrorTolerant: tol }, {}, { retry: 0 })
            env.setVisibility(v0)
            await env.advance(P)
            assert.deepEqual(r.names(), ['error'], tag)
            env.setVisibility(v1)
            env.sleep(ms)
            await env.advance(P)
            await env.advance(tol)
            assert.deepEqual(r.names(), ['error', 'logout'], tag)
            assert.equal(r.evs[1].t - r.evs[0].t, counted ? tol : tol + ms, tag)
        }
    })

    it('T16d 頁面反覆停頓而伺服器一直離線: 仍於有限次觸發內到時', async function() {
        let tol = 30000
        for (let vis of ['visible', 'hidden']) {
            for (let ms of [35000, 95000]) {
                for (let reply of ['neterr', 'hang']) {
                    let tag = `${vis} ${ms} ${reply}`
                    env.setVisibility(vis)
                    env.setReply(reply)
                    let r = await start({ timeErrorTolerant: tol })
                    let n = -1 //第一次無從得知之後之觸發次數
                    while (r.of('logout').length === 0 && n < 100) {
                        env.sleep(ms)
                        await env.advance(PERIOD)
                        n += 1
                    }
                    //分不出來之停頓(35秒, 隱藏)照計, 第一次觸發即達容許時間, 不論該輪已失敗或在途皆延後一次
                    //判定為停頓者每次只計一個週期, 只有請求在途者延後一次
                    let counted = vis === 'hidden' && ms === 35000
                    let nMin = counted ? 1 : tol / PERIOD
                    assert.equal(n, counted || reply === 'hang' ? nMin + 1 : nMin, tag)
                    assert.deepEqual(r.names(), ['error', 'logout'], tag)
                }
            }
        }
    })

    it('T16e 背景分頁每分鐘觸發一次: 恰登出一次, 不早於容許時間, 不晚於容許時間加兩次觸發之間隔', async function() {
        let gap = 60000
        for (let tol of [30000, 60000, 90000, 200000]) {
            for (let reply of ['neterr', 503, 'hang']) {
                let tag = `tol=${tol} reply=${reply}`
                env.setVisibility('visible')
                env.setReply('ok')
                let r = await start({ timeErrorTolerant: tol })
                await env.advance(PERIOD)
                env.setVisibility('hidden')
                env.setReply(reply)
                await env.advance(PERIOD)
                let tFail = env.getNow() //第一次無從得知之檢查送出之時刻
                for (let i = 0; i < 10; i++) {
                    env.sleep(gap - PERIOD)
                    await env.advance(PERIOD)
                }
                assert.deepEqual(r.names(), ['check', 'error', 'logout'], tag)
                let ms = r.of('logout')[0].t - tFail
                assert.ok(ms >= tol && ms <= tol + gap * 2, `${tag} ms=${ms}`)
            }
        }
    })

    it('T16f 分頁隱藏時短暫停頓(分不出來而照計)長於容許時間: 每次中斷延後一次判定, 伺服器正常者不登出', async function() {
        for (let vis of ['hidden', undefined]) {
            for (let ms of [35000, 60000, 85000]) {
                for (let order of ['timer', 'reply']) {
                    for (let v of ['ok', 'neterr']) {
                        env.reqs.length = 0
                        let tag = `vis=${vis} ms=${ms} order=${order} v=${v}`
                        env.setVisibility(vis)
                        env.setReply((req, n) => n === 2 || n === 4 ? 'hang' : 'ok')
                        let r = await start({ timeErrorTolerant: 30000 }, {}, { retry: 0 })
                        await env.advance(PERIOD * 2)
                        for (let i = 0; i < 2; i++) { //恢復後再停頓一次: 新的中斷可再延後
                            assert.ok(env.reqs.at(-1).settle, tag) //前提: 該請求在途
                            await pause(ms, order, v)
                            assert.equal(r.of('logout').length, 0, tag)
                            while (env.reqs.length < 4 + i * 2) {
                                await env.advance(PERIOD)
                            }
                        }
                        assert.equal(r.of('logout').length, 0, tag)
                        assert.equal(r.of('error').length, r.of('recover').length, tag)
                        assert.equal(r.of('error').length, order === 'reply' && v === 'ok' ? 0 : 2, tag)
                        r.stop()
                    }
                }
            }
        }
    })

    it('T16g 每次中斷至多延後一次: 延後至下一次觸發後仍未恢復即登出', async function() {
        let ms = 35000
        let run = async (next) => {
            env.reqs.length = 0
            env.setVisibility('hidden')
            env.setReply((req, n) => n === 1 ? 'hang' : next)
            let r = await start({ timeErrorTolerant: 30000 }, {}, { retry: 0 })
            await env.advance(PERIOD)
            return r
        }

        //一直懸置: 恢復當下先通知procError, 下一次觸發即登出
        let r = await run('ok')
        env.sleep(ms)
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error'])
        await env.advance(PERIOD)
        assert.deepEqual(r.names(), ['error', 'logout'])
        await assertEnded(r)

        //恢復當下該請求失敗(先於或晚於計時器, 兩者結果須相同): 跨過該停頓之觸發期間內不判定, 再下一輪失敗即登出
        for (let order of ['timer', 'reply']) {
            r = await run(503)
            await pause(ms, order, 'neterr')
            assert.deepEqual(r.names(), ['error'], order)
            await env.advance(PERIOD)
            assert.deepEqual(r.names(), ['error', 'logout'], order)
            assert.equal(r.evs[1].arg.msg.status, 503, order)
            await assertEnded(r)
        }
    })

    it('T16h 到時當下之間隔恰為兩個週期者不延後, 超過者延後; 已用時間恰達容許時間者亦同', async function() {
        for (let reply of ['hang', 'neterr']) {
            for (let [ms, tol, names] of [
                [PERIOD, PERIOD * 2, ['error', 'logout']],
                [PERIOD + 500, PERIOD * 2, ['error']],
                [PERIOD + 500, PERIOD * 2 + 500, ['error']],
            ]) {
                env.setReply(reply)
                let r = await start({ timeErrorTolerant: tol })
                await env.advance(PERIOD)
                env.sleep(ms)
                await env.advance(PERIOD) //與前次觸發相隔ms加一個週期, 已達容許時間
                assert.deepEqual(r.names(), names, `reply=${reply} ms=${ms} tol=${tol}`)
                r.stop()
            }
        }
    })

    it('T16i 分頁隱藏(含睡前可見而喚醒時隱藏)、睡前一輪已失敗而短暫睡眠: 喚醒後該輪仍失敗不登出, 下一輪成功即恢復, 下一輪仍失敗才登出', async function() {
        for (let [v0, v1] of [['hidden', 'hidden'], ['visible', 'hidden'], [undefined, undefined]]) {
            for (let ms of [35000, 60000, 85000]) {
                for (let ok of [true, false]) {
                    let tag = `${v0} ${v1} ms=${ms} ok=${ok}`
                    env.setVisibility(v0)
                    env.setReply('ok')
                    let r = await start({ timeErrorTolerant: 30000 })
                    await env.advance(PERIOD)
                    env.setReply('neterr')
                    await env.advance(PERIOD)
                    assert.deepEqual(r.names(), ['check', 'error'], tag) //前提: 睡前該輪(含重試)已失敗, 目前閒置
                    env.setVisibility(v1)
                    env.sleep(ms)
                    await env.advance(PERIOD) //喚醒後第一次觸發, 網路尚未接回
                    assert.deepEqual(r.names(), ['check', 'error'], tag)
                    if (ok) {
                        env.setReply('ok')
                    }
                    await env.advance(PERIOD)
                    assert.deepEqual(r.names(), ok ? ['check', 'error', 'check', 'recover'] : ['check', 'error', 'logout'], tag)
                    r.stop()
                }
            }
        }
    })

    it('T16m 喚醒後計時器先補觸發一次而下一次不足一個週期: 自補觸發起滿一個週期前不登出, 其後成功即恢復, 仍失敗才登出', async function() {
        for (let next of [500, 1000, 1500]) {
            for (let ok of [true, false]) {
                let tag = `next=${next} ok=${ok}`
                env.setVisibility('hidden')
                env.setReply('ok')
                let r = await start({ timeErrorTolerant: 30000 })
                await env.advance(PERIOD)
                env.setReply('neterr')
                await env.advance(PERIOD)
                assert.deepEqual(r.names(), ['check', 'error'], tag) //前提: 睡前該輪(含重試)已失敗, 目前閒置
                env.sleep(35000)
                await env.shift(PERIOD) //喚醒當下補觸發一次, 網路尚未接回
                assert.deepEqual(r.names(), ['check', 'error'], tag)
                let nReq = env.reqs.length
                await env.shift(PERIOD - next)
                await env.advance(next) //下一次觸發距補觸發只有next, 網路仍未接回
                assert.ok(env.reqs.length > nReq, tag) //前提: 確有觸發並送出請求
                assert.deepEqual(r.names(), ['check', 'error'], tag)
                if (ok) {
                    env.setReply('ok')
                }
                await env.advance(PERIOD)
                assert.deepEqual(r.names(), ok ? ['check', 'error', 'check', 'recover'] : ['check', 'error', 'logout'], tag)
                r.stop()
            }
        }
    })

    it('T16j 伺服器正常而輪詢週期不短於容許時間: 請求在途時停頓超過界線者亦延後一次, 不登出', async function() {
        for (let [vis, ms] of [['visible', 35000], ['visible', 3600 * 1000], ['hidden', 95000], ['hidden', 3600 * 1000]]) {
            for (let order of ['timer', 'reply']) {
                env.reqs.length = 0
                let tag = `${vis} ms=${ms} order=${order}`
                env.setVisibility(vis)
                env.setReply((req, n) => n === 2 ? 'hang' : 'ok')
                let r = await start({ timeErrorTolerant: PERIOD })
                await env.advance(PERIOD * 2)
                await pause(ms, order, 'ok')
                await env.advance(PERIOD * 3)
                assert.equal(r.of('logout').length, 0, tag)
                assert.ok(r.of('check').length >= 4, tag)
                r.stop()
            }
        }
    })

    it('T16k 停頓超過界線而閒置者不延後, 亦不用掉該次中斷之延後: 其後請求在途時再停頓仍可延後', async function() {
        env.setVisibility('visible')
        env.setReply('neterr')
        let r = await start({}, {}, { retry: 0 })
        await env.advance(PERIOD * 5) //已用8000ms, 閒置
        env.setReply('hang')
        env.sleep(3600 * 1000)
        await env.advance(PERIOD) //只計一個週期, 已用10000ms而達容許時間, 該輪在途
        assert.deepEqual(r.names(), ['error'])
        await pause(35000, 'timer', 'ok')
        assert.deepEqual(r.names(), ['error', 'check', 'recover'])
        r.stop()
    })

    it('T16l 每輪請求在途時皆停頓而伺服器一直離線, 恢復當下請求之失敗先於計時器處理: 仍於有限次觸發內到時', async function() {
        for (let [vis, ms, n] of [
            ['visible', 35000, TOL / PERIOD + 1], //每次計一個週期, 達容許時間後略過一次
            ['hidden', 95000, TOL / PERIOD + 1],
            ['hidden', 35000, 3], //照計, 第1次即達容許時間, 延後至跨過該停頓之觸發期間結束
        ]) {
            let tag = `${vis} ms=${ms}`
            env.setVisibility(vis)
            env.setReply('hang')
            let r = await start({}, {}, { retry: 0 })
            await env.advance(PERIOD)
            let k = 0
            while (r.of('logout').length === 0 && k < 50) {
                await pause(ms, 'reply', 'neterr')
                k += 1
            }
            assert.equal(k, n, tag)
            assert.deepEqual(r.names(), ['error', 'logout'], tag)
            assert.equal(env.activeCount(), 0, tag)
        }
    })

})
