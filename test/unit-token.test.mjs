import assert from 'assert/strict'
import { spawnSync } from 'child_process'
import { fakeBrowserEnv, loadSrc } from './tools/fakeBrowserEnv.mjs'


//unit-token: 令牌之寫入與清除(先後呼叫、寫入失敗、連續登出、驗證結果之判定)與多實例, 以替身環境驗證, 不連線
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R6、R10、R12、R22、R23、R24、R25
describe('unit-token', function() {

    let KEY = 'app:userToken'
    let SUPERSEDED = { text: '登入已被後續之登入或登出取代', msg: 'login superseded' }
    let OK = { body: { state: 'success', msg: { id: 'u1' } } }
    let NG = { body: { state: 'error', msg: 'token expired' } }
    let params = { checkToken: '{origin}/checkToken?token={token}', logOut: '{origin}/logout?token={token}' }

    let wui = null
    let env = null

    before(async function() {
        wui = await loadSrc()
    })

    //open, 建立替身環境
    let open = (ls = { [KEY]: 'tk' }, opt = {}) => {
        close()
        env = fakeBrowserEnv({ ls, ...opt })
    }

    let close = () => {
        if (env !== null) {
            env.restore()
            env = null
        }
    }

    afterEach(function() {
        close()
    })

    //mkEvs, 記錄各回呼之名稱與第一個引數
    let mkEvs = (names, on = {}) => {
        let evs = []
        let opt = {}
        for (let name of names) {
            opt[name] = (arg) => {
                evs.push([name, arg])
                return on[name] ? on[name](arg) : true
            }
        }
        return { evs, opt, names: () => evs.map((v) => v[0]) }
    }
    let NAMES_LOGIN = ['afterGetUser', 'afterLogin', 'loginSuccess', 'loginError']
    let NAMES_LOGOUT = ['procLogout', 'afterLogout', 'logoutSuccess', 'logoutError']

    //login, 呼叫login並推進至驗證請求已送出, 回傳{pm,evs,names}
    let login = async (ll, on = {}) => {
        let r = mkEvs(NAMES_LOGIN, on)
        r.pm = ll.login(r.opt)
        await env.advance(500)
        return r
    }

    //logout, 呼叫logout並推進至登出請求已送出
    let logout = async (ll, on = {}) => {
        let r = mkEvs(NAMES_LOGOUT, on)
        r.pm = ll.logout(r.opt)
        await env.flush()
        return r
    }

    it('TK1 登入完成前已登出: 其後才完成之登入不生效, 不論其成敗皆以固定訊息回報恰一次', async function() {
        for (let logoutReply of ['ok', 500]) {
            for (let late of [OK, NG, 'neterr', 500]) {
                let tag = `${logoutReply} ${JSON.stringify(late)}`
                open()
                env.setReply((req) => req.url.includes('/logout') ? logoutReply : 'hang')
                let ll = wui('app', { params })
                let a = await login(ll)
                assert.equal(env.reqs.length, 1, tag)
                let b = await logout(ll)
                assert.equal((await b.pm).state, logoutReply === 'ok', tag)
                assert.equal(env.ls.get(KEY), '', tag)
                env.reqs[0].settle(late)
                assert.deepEqual(await a.pm, { state: false, data: SUPERSEDED }, tag)
                assert.deepEqual(a.evs, [['afterLogin', { state: false, data: SUPERSEDED }], ['loginError', SUPERSEDED]], tag) //取得使用者資訊後之流程亦不執行
                assert.equal(env.ls.get(KEY), '', tag)
            }
        }
    })

    it('TK2 登入完成前又呼叫登入: 以後呼叫者之結果為準, 不論兩者之成敗與完成先後', async function() {
        for (let first of [OK, NG]) {
            for (let second of [OK, NG]) {
                for (let order of [[0, 1], [1, 0]]) {
                    let tag = JSON.stringify([first, second, order])
                    open({ [KEY]: 'tkOld' })
                    env.setReply('hang')
                    let ll = wui('app', { params })
                    let rs = [await login(ll)]
                    env.ls.set(KEY, 'tkNew')
                    rs.push(await login(ll))
                    assert.deepEqual(env.reqs.map((v) => new URL(v.url).searchParams.get('token')), ['tkOld', 'tkNew'], tag)
                    let replies = [first, second]
                    let want = second === OK ? 'tkNew' : ''
                    for (let i of order) {
                        env.reqs[i].settle(replies[i])
                        await rs[i].pm
                        assert.equal(env.ls.get(KEY), i === 0 && order[0] === 0 ? 'tkNew' : want, tag) //先呼叫者完成時不改動令牌
                    }
                    assert.deepEqual(await rs[0].pm, { state: false, data: SUPERSEDED }, tag)
                    assert.deepEqual(rs[0].names(), ['afterLogin', 'loginError'], tag)
                    assert.equal((await rs[1].pm).state, second === OK, tag)
                    if (second === OK) {
                        assert.deepEqual((await rs[1].pm).data, { token: 'tkNew', user: { id: 'u1' } }, tag)
                    }
                }
            }
        }
    })

    it('TK3 afterGetUser等待中登出: 該登入不生效', async function() {
        for (let fail of [false, true]) {
            open()
            env.setReply((req) => req.url.includes('/logout') ? 'ok' : OK)
            let ll = wui('app', { params })
            let go = null
            let a = await login(ll, {
                afterGetUser: () => new Promise((resolve, reject) => {
                    go = fail ? () => reject(new Error('boom')) : resolve
                }),
            })
            assert.deepEqual(a.names(), ['afterGetUser'])
            await (await logout(ll)).pm
            go()
            assert.deepEqual(await a.pm, { state: false, data: SUPERSEDED })
            assert.deepEqual(a.names(), ['afterGetUser', 'afterLogin', 'loginError'])
            assert.equal(env.ls.get(KEY), '')
        }
    })

    it('TK3b 登入依序呼叫: 前一次已完成者不影響後一次', async function() {
        open()
        env.setReply((req) => req.url.includes('/logout') ? 'ok' : OK)
        let ll = wui('app', { params })
        for (let i = 0; i < 2; i++) {
            let a = await login(ll)
            assert.equal((await a.pm).state, true)
            assert.deepEqual(a.names(), ['afterGetUser', 'afterLogin', 'loginSuccess'])
            assert.equal(env.ls.get(KEY), 'tk')
            assert.equal((await (await logout(ll)).pm).state, true)
            assert.equal(env.ls.get(KEY), '')
            env.ls.set(KEY, 'tk')
        }
    })

    it('TK4 登出完成前已以另一令牌登入成功: 不清除該令牌; 其餘情形登出完成時一律清除', async function() {
        for (let logoutReply of ['ok', 500]) {
            for (let [during, want] of [
                ['tkNew', 'tkNew'], //另一令牌登入成功
                ['tkOld', ''], //以所登出之令牌再次登入成功
                [null, ''], //期間沒有登入
            ]) {
                let tag = `${logoutReply} ${during}`
                open({ [KEY]: 'tkOld' })
                env.setReply((req) => req.url.includes('/logout') ? 'hang' : OK)
                let ll = wui('app', { params })
                let b = await logout(ll)
                if (during !== null) {
                    env.ls.set(KEY, during)
                    assert.equal((await (await login(ll)).pm).state, true, tag)
                }
                env.reqs[0].settle(logoutReply)
                assert.equal((await b.pm).state, logoutReply === 'ok', tag)
                assert.equal(env.ls.get(KEY), want, tag)
            }
        }
    })

    it('TK4b 網址帶令牌時登出: localStorage原有之另一令牌亦清除', async function() {
        open({ [KEY]: 'tkOld' }, { href: 'http://127.0.0.1/app/?token=tkUrl' })
        let ll = wui('app', { params })
        assert.deepEqual(await (await logout(ll)).pm, { state: true, data: { token: 'tkUrl' } })
        assert.equal(env.ls.get(KEY), '')
    })

    it('TK4c 登出期間開始之登入: 不論兩者之完成先後結果相同, 以另一令牌登入者生效, 以所登出之令牌登入者不生效', async function() {
        for (let logoutReply of ['ok', 500]) {
            for (let [tk, want] of [['tkNew', 'tkNew'], ['tkOld', '']]) {
                for (let first of ['login', 'logout']) {
                    let tag = `${logoutReply} ${tk} ${first}`
                    open({ [KEY]: 'tkOld' })
                    env.setReply('hang')
                    let ll = wui('app', { params })
                    let b = await logout(ll)
                    env.ls.set(KEY, tk)
                    let a = await login(ll)
                    let done = {
                        login: async () => {
                            env.reqs[1].settle(OK)
                            return await a.pm
                        },
                        logout: async () => {
                            env.reqs[0].settle(logoutReply)
                            return await b.pm
                        },
                    }
                    let r1 = await done[first]()
                    let r2 = await done[first === 'login' ? 'logout' : 'login']()
                    let [rLogin, rLogout] = first === 'login' ? [r1, r2] : [r2, r1]
                    assert.equal(rLogout.state, logoutReply === 'ok', tag)
                    assert.equal(env.ls.get(KEY), want, tag)
                    if (tk === 'tkOld' && first === 'logout') {
                        assert.deepEqual(rLogin, { state: false, data: SUPERSEDED }, tag)
                    }
                    else {
                        assert.equal(rLogin.state, true, tag)
                    }
                }
            }
        }
    })

    it('TK4d 登出期間開始之登入驗證失敗: 令牌清除, 以另一令牌登入者以自身之錯誤回報, 以所登出之令牌登入者以已被取代回報; 登出完成於登入取得令牌之前或之後皆同', async function() {
        for (let [tk, want] of [['tkNew', { text: '登入時驗證失敗', msg: 'token expired' }], ['tkOld', SUPERSEDED]]) {
            for (let wait of [0, 2000]) { //0: 登出完成時登入已取得令牌; 2000: 仍在等待連線動畫
                let tag = `${tk} ${wait}`
                open({ [KEY]: 'tkOld' })
                env.setReply('hang')
                let ll = wui('app', { params, timeWaitAnimation: wait })
                let b = await logout(ll)
                env.ls.set(KEY, tk)
                let a = await login(ll)
                assert.equal(env.reqs.length, wait === 0 ? 2 : 1, tag)
                env.reqs[0].settle('ok')
                assert.equal((await b.pm).state, true, tag)
                await env.advance(wait)
                assert.equal(env.reqs.length, 2, `${tag} 登入未送出驗證請求`)
                assert.equal(new URL(env.reqs[1].url).searchParams.get('token'), tk, tag) //清除後仍以清除前之令牌登入
                env.reqs[1].settle(NG)
                assert.deepEqual(await a.pm, { state: false, data: want }, tag)
                assert.deepEqual(a.evs, [['afterLogin', { state: false, data: want }], ['loginError', want]], tag)
                assert.equal(env.ls.get(KEY), '', tag)
            }
        }
    })

    it('TK5 先後以專案為單位: 同一專案之另一實例登出時亦不生效, 他專案不受影響', async function() {
        for (let [site, keyGlobal, want] of [['app', undefined, false], ['app', '__k2__', false], ['app2', '__k2__', true]]) {
            let tag = `${site} ${keyGlobal}`
            open({ [KEY]: 'tk', 'app2:userToken': 'tk2' })
            env.setReply((req) => req.url.includes('/logout') ? 'ok' : 'hang')
            let l1 = wui('app', { params })
            let l2 = wui(site, { params, keyGlobal })
            let a = await login(l1)
            await (await logout(l2)).pm
            env.reqs[0].settle(OK)
            assert.equal((await a.pm).state, want, tag)
            assert.equal(env.ls.get(KEY), want ? 'tk' : '', tag)
        }
    })

    it('TK6 登入成功而無法寫入localStorage: 視為登入失敗, 以{text,msg}經結果回呼回報, 不reject', async function() {
        for (let [name, bad] of [['皆無法寫入', () => true], ['只有清空可寫入', (v) => v !== '']]) {
            open()
            env.setReply(OK)
            let errs = []
            env.setLsHook((act, k, v) => {
                if (act === 'set' && bad(v)) {
                    errs.push(new Error(`quota ${errs.length}`))
                    throw errs.at(-1)
                }
            })
            let ll = wui('app', { params })
            let a = await login(ll)
            let r = await a.pm
            assert.equal(r.state, false, name)
            assert.deepEqual(Object.keys(r.data), ['text', 'msg'], name)
            assert.equal(r.data.text, '登入時發生例外', name)
            assert.ok(r.data.msg === errs[0], name) //第一次寫入之錯誤, 非其後清除之錯誤
            assert.deepEqual(a.names(), ['afterGetUser', 'afterLogin', 'loginError'], name)
            assert.equal(env.ls.get(KEY), name === '只有清空可寫入' ? '' : 'tk', name) //不留下舊令牌
        }
    })

    it('TK6b 登入失敗而無法清除localStorage: 仍以原錯誤回報, 不reject', async function() {
        open()
        env.setReply(NG)
        env.setLsHook((act) => {
            if (act === 'set') {
                throw new Error('quota')
            }
        })
        let ll = wui('app', { params })
        let a = await login(ll)
        assert.deepEqual(await a.pm, { state: false, data: { text: '登入時驗證失敗', msg: 'token expired' } })
        assert.deepEqual(a.names(), ['afterLogin', 'loginError'])
    })

    it('TK7 登出而無法清除localStorage: 原為成功者視為登出失敗, 原已失敗者保留原錯誤, 皆呼叫結果回呼而不reject', async function() {
        for (let reply of ['ok', 500]) {
            open()
            env.setReply(reply)
            let err = new Error('quota')
            env.setLsHook((act) => {
                if (act === 'set') {
                    throw err
                }
            })
            let ll = wui('app', { params })
            let b = await logout(ll)
            let r = await b.pm
            assert.equal(r.state, false)
            if (reply === 'ok') {
                assert.equal(r.data.text, '登出時發生例外')
                assert.ok(r.data.msg === err)
                assert.deepEqual(b.names(), ['procLogout', 'afterLogout', 'logoutError'])
            }
            else {
                assert.equal(r.data.text, '登出時遭遇錯誤')
                assert.equal(r.data.msg.status, 500)
                assert.deepEqual(b.names(), ['afterLogout', 'logoutError'])
            }
        }
    })

    it('TK7b 無法讀取localStorage: 登入與登出皆以{text,msg}回報而不reject, 登出仍清除', async function() {
        open()
        let err = new Error('denied')
        env.setLsHook((act) => {
            if (act === 'get') {
                throw err
            }
        })
        let ll = wui('app', { params })
        let r = await (await login(ll)).pm
        assert.equal(r.data.text, '登入時發生例外')
        assert.ok(r.data.msg === err)
        env.ls.set(KEY, 'tk')
        r = await (await logout(ll)).pm
        assert.equal(r.data.text, '登出時發生例外')
        assert.ok(r.data.msg === err)
        assert.equal(env.ls.get(KEY), '')
        assert.equal(env.reqs.length, 0)
    })

    it('TK8 前一次登出尚未完成而再次登出: 只送出一個請求, 兩次皆得同一結果且各自呼叫回呼', async function() {
        for (let reply of ['ok', 401]) {
            open()
            env.setReply('hang')
            let ll = wui('app', { params })
            let bs = [await logout(ll), await logout(ll)]
            assert.equal(env.reqs.length, 1)
            env.reqs[0].settle(reply)
            for (let b of bs) {
                let r = await b.pm
                assert.equal(r.state, reply === 'ok')
                assert.deepEqual(b.names(), reply === 'ok' ? ['procLogout', 'afterLogout', 'logoutSuccess'] : ['afterLogout', 'logoutError'])
            }
            assert.equal(env.ls.get(KEY), '')

            //前一次已完成者, 再次登出照常送出請求
            env.ls.set(KEY, 'tk')
            env.setReply('ok')
            assert.equal((await (await logout(ll)).pm).state, true)
            assert.equal(env.reqs.length, 2)
        }
    })

    it('TK8b 前一次登出尚未完成而令牌已不同: 各自送出請求, 完成先後不影響其後之登出', async function() {
        open({ [KEY]: 'tk1' })
        env.setReply('hang')
        let ll = wui('app', { params })
        let b1 = await logout(ll)
        env.ls.set(KEY, 'tk2')
        let b2 = await logout(ll)
        assert.deepEqual(env.reqs.map((v) => new URL(v.url).searchParams.get('token')), ['tk1', 'tk2'])
        env.reqs[0].settle('ok')
        await b1.pm

        //第二次仍未完成, 同一令牌再次登出者共用之
        env.ls.set(KEY, 'tk2')
        let b3 = await logout(ll)
        assert.equal(env.reqs.length, 2)
        env.reqs[1].settle('ok')
        assert.equal((await b2.pm).state, true)
        assert.equal((await b3.pm).state, true)
        assert.equal(env.ls.get(KEY), '')
    })

    it('TK9 驗證結果只認state為success且msg為有內容之物件, 其餘一律登入失敗', async function() {
        let user = { id: 'u1' }
        let noUser = { text: '登入時無法取得使用者資訊', msg: 'invalid user' }
        for (let [body, want] of [
            [{ state: 'success', msg: user }, null],
            [{ state: 'error', msg: 'x' }, { text: '登入時驗證失敗', msg: 'x' }],
            [{ state: 'error', msg: user }, { text: '登入時驗證失敗', msg: user }],
            [{ state: 'cancelled', msg: '' }, noUser],
            [{ state: 'cancelled', msg: user }, noUser],
            [{ state: 'fail', msg: user }, noUser],
            [{ state: 'Success', msg: user }, noUser],
            [{ state: true, msg: user }, noUser],
            [{ msg: user }, noUser],
            [user, noUser],
            [{ state: 'success', msg: {} }, noUser],
            [{ state: 'success', msg: 'u1' }, noUser],
            [{ state: 'success' }, noUser],
            ['<html></html>', noUser],
            ['null', noUser],
            ['', noUser],
        ]) {
            let tag = JSON.stringify(body)
            open()
            env.setReply({ body })
            let a = await login(wui('app', { params }))
            assert.deepEqual(await a.pm, want === null ? { state: true, data: { token: 'tk', user } } : { state: false, data: want }, tag)
            assert.deepEqual(a.names(), want === null ? ['afterGetUser', 'afterLogin', 'loginSuccess'] : ['afterLogin', 'loginError'], tag)
            assert.equal(env.ls.get(KEY), want === null ? 'tk' : '', tag)
        }
    })

    it('TK10 登出成功後, 已登出之令牌不留在記憶體', function() {
        this.timeout(60000)
        let r = spawnSync(process.execPath, ['--expose-gc', './test/tools/heapToken.mjs'], { windowsHide: true, encoding: 'utf8', timeout: 50000 })
        assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
        let o = JSON.parse(r.stdout)
        assert.equal(o.login, true)
        assert.equal(o.logout, true)
        assert.ok(o.before > 0) //登出前確實查得到, 證明查法有效
        assert.equal(o.after, 0)
    })

    it('TK11 開發模式之令牌error視為無效令牌而不送出驗證請求; 該令牌已由較早呼叫之登出登出者, 以已被取代回報', async function() {
        let INVALID = { text: '登入時無效令牌', msg: 'invalid token' }
        for (let [host, src, tkLogout, want] of [
            ['localhost', 'url', null, INVALID], //沒有登出
            ['localhost', 'ls', null, INVALID],
            ['localhost', 'def', null, INVALID], //取自defToken
            ['localhost', 'url', 'error', SUPERSEDED],
            ['localhost', 'ls', 'error', SUPERSEDED],
            ['localhost', 'url', 'tkOld', INVALID], //登出者為另一令牌
            ['127.0.0.1', 'url', null, null], //正式模式照常送出驗證
        ]) {
            let tag = [host, src, tkLogout].join()
            open({}, { href: `http://${host}/app/` })
            env.setReply((req) => req.url.includes('/logout') ? 'hang' : OK)
            let ll = wui('app', { params, timeWaitAnimation: 2000, defToken: 'error' })
            let set = (tk) => {
                if (src === 'url') {
                    window.location.search = `?token=${tk}`
                }
                else if (src === 'ls') {
                    env.ls.set(KEY, tk)
                }
            }
            let b = null
            if (tkLogout !== null) {
                set(tkLogout)
                b = await logout(ll)
            }
            set('error')
            let a = await login(ll)
            if (b !== null) {
                env.reqs[0].settle('ok')
                assert.deepEqual(await b.pm, { state: true, data: { token: tkLogout } }, tag)
            }
            await env.advance(2000)
            let r = await a.pm
            assert.equal(env.reqs.filter((v) => v.url.includes('getUserByToken')).length, want === null ? 1 : 0, tag)
            assert.deepEqual(r, want === null ? { state: true, data: { token: 'error', user: { id: 'u1' } } } : { state: false, data: want }, tag)
        }
    })

    it('TK12 登出之procLogout須回傳真值代表成功: 假值與沒有回傳者視為登出失敗, 錯誤之msg為該回應, 令牌照樣清除', async function() {
        for (let [v, want] of [[undefined, false], [null, false], [0, false], ['', false], [false, false], [Promise.resolve(undefined), false], [true, true], [1, true], ['x', true], [{}, true], [Promise.resolve(true), true]]) {
            open()
            let ll = wui('app', { params })
            let res = null
            let errs = []
            let r = await ll.logout({
                procLogout: (v2) => {
                    res = v2
                    return v
                },
                logoutError: (err) => {
                    errs.push(err)
                },
            })
            assert.equal(res.status, 200)
            assert.equal(r.state, want)
            if (want) {
                assert.deepEqual(r.data, { token: 'tk' })
                assert.equal(errs.length, 0)
            }
            else {
                assert.equal(r.data.text, '登出失敗')
                assert.ok(r.data.msg === res)
                assert.ok(errs.length === 1 && errs[0] === r.data)
            }
            assert.equal(env.ls.get(KEY), '')
        }
    })

    it('MI1 同一keyGlobal而專案不同者: 建構時拋錯, 訊息不含兩者之名稱, 既有實例與全域參數不變', async function() {
        for (let keyGlobal of [undefined, '__kg__', 'a.b']) {
            let k = keyGlobal || '___params___'
            open({ 'siteA:userToken': 'tkA', 'siteB:userToken': 'tkB' })
            let la = wui('siteA', { keyGlobal, params })
            let g = window[k]
            let snap = JSON.stringify(g)
            assert.throws(() => wui('siteB', { keyGlobal, params: { x: '1' } }), { name: 'Error', message: 'invalid opt.keyGlobal: must be a key not used by another site' })
            assert.ok(window[k] === g)
            assert.equal(JSON.stringify(g), snap)
            await (await logout(la)).pm
            assert.deepEqual(env.reqs.map((v) => v.url), ['http://127.0.0.1/logout?token=tkA'])
            assert.equal(env.ls.get('siteA:userToken'), '')
            assert.equal(env.ls.get('siteB:userToken'), 'tkB')
        }
    })

    it('MI2 keyGlobal與專案皆不同之兩實例: 各自以自己之網址、令牌與localStorage鍵運作', async function() {
        open({ 'siteA:userToken': 'tkA', 'siteB:userToken': 'tkB' })
        env.setReply(OK)
        let mk = (site, host) => wui(site, {
            keyGlobal: `__${site}__`,
            urlForVerify: `http://${host}/verify`,
            params: { checkToken: `http://${host}/check?token={token}`, logOut: `http://${host}/logout?token={token}` },
        })
        let la = mk('siteA', 'a.example')
        let lb = mk('siteB', 'b.example')
        for (let [ll, host, tk, me, other] of [[la, 'a.example', 'tkA', 'siteA', 'siteB'], [lb, 'b.example', 'tkB', 'siteB', 'siteA']]) {
            let n = env.reqs.length
            let vOther = env.ls.get(`${other}:userToken`)
            assert.deepEqual((await (await login(ll)).pm).data.token, tk)
            let stop = await ll.detect({ timePeriod: 500 })
            await env.advance(500)
            stop()
            await (await logout(ll)).pm
            assert.deepEqual(env.reqs.slice(n).map((v) => v.url), ['verify', 'check', 'logout'].map((v) => `http://${host}/${v}?token=${tk}`))
            assert.equal(env.ls.get(`${me}:userToken`), '')
            assert.equal(env.ls.get(`${other}:userToken`), vOther)
        }
    })

    it('MI3 同一專案重複建立: 不拋錯, 各實例以自己建構時之設定為準, 全域參數為最後建立者', async function() {
        open()
        let l1 = wui('app', { params: { ...params, x: '1' } })
        let l2 = wui('app', { params: { logOut: '{origin}/logout2?token={token}', x: '2' } })
        assert.equal(l1.getValue('x'), '1')
        assert.equal(l2.getValue('x'), '2')
        assert.equal(window.___params___.x, '2')
        await (await logout(l1)).pm
        assert.deepEqual(env.reqs.map((v) => v.url), ['http://127.0.0.1/logout?token=tk'])
    })

    it('MI4 全域參數物件: 就地改寫其網址者照常採用, 整個換成其他物件或改寫其site者不影響實例', async function() {
        open({ [KEY]: 'tk', 'siteB:userToken': 'tkB' })
        env.setReply(OK)
        let ll = wui('app', { params })
        window.___params___.logOut = '{origin}/logout2?token={token}'
        window.___params___.site = 'siteB'
        assert.equal(ll.getValue('site'), 'app') //專案名稱固定為建構時者, 其餘之鍵採用就地改寫之值
        assert.equal(ll.getValue('logOut'), '{origin}/logout2?token={token}')
        window.___params___ = { site: 'siteB', origin: 'http://b.example', base: 'http://b.example/', checkToken: 'http://b.example/c?token={token}', logOut: 'http://b.example/o?token={token}' }
        await (await login(ll)).pm
        let stop = await ll.detect({ timePeriod: 500 })
        await env.advance(500)
        stop()
        await (await logout(ll)).pm
        assert.deepEqual(env.reqs.map((v) => v.url), [
            'http://127.0.0.1/app/api/getUserByToken?token=tk',
            'http://127.0.0.1/checkToken?token=tk',
            'http://127.0.0.1/logout2?token=tk',
        ])
        assert.equal(env.ls.get(KEY), '')
        assert.equal(env.ls.get('siteB:userToken'), 'tkB')
    })

    it('MI5 全域之同名鍵非本套件所存者: 照常建立', function() {
        for (let v of [undefined, null, 'abc', 123, {}, { site: '' }, { site: 1 }, []]) {
            open()
            window.___params___ = v
            wui('app', { params })
            assert.equal(window.___params___.site, 'app')
        }
    })

    //detect, 啟動偵測並記錄回呼, 回傳{stop,evs}
    let detect = async (ll) => {
        let r = mkEvs(['procCheckToken', 'procLogout', 'procError', 'procRecover'])
        r.stop = await ll.detect({ timePeriod: 1000, timeErrorTolerant: 30000, ...r.opt })
        return r
    }

    //checksOf, 取某令牌之檢查請求數
    let checksOf = (token) => env.reqs.filter((v) => v.url === `http://127.0.0.1/checkToken?token=${token}`).length

    it('MI6 任一實例登出: 同一專案全部實例之偵測於送出登出請求前停止, 不再檢查亦不呼叫任何回呼, 不論登出成敗; 他專案不受影響', async function() {
        for (let checkReply of ['ok', 'hang']) { //hang: 登出時各實例皆有進行中之一輪
            for (let [name, logoutReply, optOther, want] of [
                ['另一實例登出成功', 'ok', { params }, true],
                ['另一實例登出失敗', 500, { params }, false],
                ['另一實例未設定登出網址', null, {}, false],
                ['偵測中之實例登出', 'ok', null, true],
            ]) {
                let tag = `${name} ${checkReply}`
                open({ [KEY]: 'tk', 'app3:userToken': 'tk3' })
                env.setReply((req) => {
                    let u = new URL(req.url)
                    if (u.pathname === '/logout') {
                        return 'hang'
                    }
                    if (u.pathname === '/checkToken') {
                        return u.searchParams.get('token') === 'tk3' ? 'ok' : checkReply
                    }
                    return undefined
                })
                let l1 = wui('app', { params })
                let l2 = wui('app', { params })
                let l3 = wui('app3', { params, keyGlobal: '__k3__' })
                let ds = [await detect(l1), await detect(l2), await detect(l3)]
                assert.equal(env.activeCount(), 3, tag)
                await env.advance(1000)
                assert.equal(checksOf('tk'), 2, tag)
                let ns = ds.map((v) => v.evs.length)

                let b = await logout(optOther === null ? l1 : wui('app', optOther))
                assert.equal(env.activeCount(), 1, tag) //登出請求送出而未完成時, 同專案者皆已停止
                let reqs = [...env.reqs]
                if (logoutReply !== null) {
                    reqs.at(-1).settle(logoutReply)
                }
                assert.equal((await b.pm).state, want, tag)
                assert.equal(env.ls.get(KEY), '', tag)
                for (let req of reqs.filter((v) => checkReply === 'hang' && v.url.endsWith('checkToken?token=tk'))) {
                    req.settle(401) //進行中之一輪於登出後才完成
                }
                await env.advance(5000)
                assert.equal(checksOf('tk'), 2, tag)
                assert.deepEqual([ds[0], ds[1]].map((v) => v.evs.length), ns.slice(0, 2), tag)

                //他專案照常偵測, 自始至終無中斷與登出之通知
                assert.equal(checksOf('tk3'), 6, tag)
                assert.deepEqual(ds[2].names(), Array(6).fill('procCheckToken'), tag)
            }
        }
    })

    it('MI7 各實例各有一個偵測: 重複呼叫只取代自己者, 停止函數只停止該次者; 登出後可重新偵測', async function() {
        open()
        env.setReply((req) => ['/checkToken', '/logout'].includes(new URL(req.url).pathname) ? 'ok' : undefined)
        let l1 = wui('app', { params })
        let l2 = wui('app', { params })
        let d1 = await detect(l1)
        let d2 = await detect(l2)
        let d1b = await detect(l1) //取代l1者, l2者照常
        assert.equal(env.activeCount(), 2)
        d1.stop() //已被取代者之停止函數不影響其後者
        assert.equal(env.activeCount(), 2)
        await env.advance(1000)
        assert.deepEqual([d1, d2, d1b].map((v) => v.evs.length), [0, 1, 1])
        d1b.stop()
        d1b.stop()
        assert.equal(env.activeCount(), 1)

        //登出後重新偵測: 照常檢查; 登出前各次之停止函數不影響之, 另一實例再次登出則停止
        assert.equal((await (await logout(l1)).pm).state, true)
        assert.equal(env.activeCount(), 0)
        env.ls.set(KEY, 'tk')
        let d3 = await detect(l2)
        d2.stop()
        d1b.stop()
        assert.equal(env.activeCount(), 1)
        await env.advance(2000)
        assert.deepEqual(d3.names(), ['procCheckToken', 'procCheckToken'])
        assert.equal(d2.evs.length, 1)
        await (await logout(l1)).pm
        assert.equal(env.activeCount(), 0)
        await env.advance(2000)
        assert.equal(d3.evs.length, 2)
    })

    it('MI8 偵測停止後(停止函數、該實例自己登出), 該次之回呼不留在記憶體', function() {
        this.timeout(60000)
        let r = spawnSync(process.execPath, ['--expose-gc', './test/tools/heapDetect.mjs'], { windowsHide: true, encoding: 'utf8', timeout: 50000 })
        assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
        assert.deepEqual(JSON.parse(r.stdout), { stop: [true, false], logout: [true, false] }) //停止前確實留著, 證明查法有效
    })

})
