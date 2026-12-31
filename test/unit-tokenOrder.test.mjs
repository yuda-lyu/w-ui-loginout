import assert from 'assert/strict'
import { fakeBrowserEnv, loadSrc } from './tools/fakeBrowserEnv.mjs'
import { mulberry32, playGame } from './tools/tokenOrderGame.mjs'


//unit-tokenOrder: 登入與登出交錯時之結果, 不隨兩者完成之先後, 亦不隨登入取得令牌之時點(等待連線動畫之前或之後)而變, 以替身環境驗證, 不連線
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R22
describe('unit-tokenOrder', function() {

    let KEY = 'app:userToken'
    let SUPERSEDED = { text: '登入已被後續之登入或登出取代', msg: 'login superseded' }
    let USER = { id: 'u1' }
    let OK = { body: { state: 'success', msg: USER } }
    let WAIT = 2000
    let params = { logOut: '{origin}/logout?token={token}' }

    let wui = null
    let env = null

    before(async function() {
        wui = await loadSrc()
    })

    //open, 建立替身環境: 只列驗證與登出兩種請求, 皆懸置待測試決定結果, 其餘請求使該案失敗
    let open = (ls, urlToken = '', host = '127.0.0.1') => {
        close()
        env = fakeBrowserEnv({ ls, href: `http://${host}/app/${urlToken === '' ? '' : `?token=${urlToken}`}` })
        env.setReply((req) => {
            let p = new URL(req.url).pathname
            return p === '/logout' || p === '/app/api/getUserByToken' ? 'hang' : undefined
        })
    }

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

    //setUrlToken, 換掉目前網址之令牌(相當於頁面以history改寫網址), 給空字串代表網址不帶令牌
    let setUrlToken = (token) => {
        window.location.search = token === '' ? '' : `?token=${token}`
    }

    //call, 呼叫login或logout並記錄回呼名稱, 回傳{pm,names}
    let call = (ll, kind) => {
        let names = []
        let opt = {}
        for (let k of kind === 'login' ? ['afterGetUser', 'afterLogin', 'loginSuccess', 'loginError'] : ['procLogout', 'afterLogout', 'logoutSuccess', 'logoutError']) {
            opt[k] = () => {
                names.push(k)
                return true
            }
        }
        return { pm: ll[kind](opt), names }
    }

    //reqOf, 取某種請求, 須恰一個
    let reqOf = (pathname) => {
        let rs = env.reqs.filter((v) => new URL(v.url).pathname === pathname)
        assert.equal(rs.length, 1, pathname)
        return rs[0]
    }
    let tokenOf = (req) => new URL(req.url).searchParams.get('token')

    //登出之令牌一律為tkOld. 欄: 先呼叫者, 登入之令牌, 登入令牌之來源, 登出完成於登入之何時, 登入之結果, 最後localStorage之值
    //  等待: 登入尚在等待連線動畫而未取得令牌; 驗證: 登入已取得令牌而驗證請求在途; 之後: 登入已完成
    let CELLS = [
        //登出先呼叫, 以所登出之令牌登入: 不生效; 登入先完成者無從得知其後之登出, 結果為成功而令牌由登出清除
        ['logout', 'tkOld', 'url', '等待', '取代', ''],
        ['logout', 'tkOld', 'url', '驗證', '取代', ''],
        ['logout', 'tkOld', 'url', '之後', '成功', ''],
        ['logout', 'tkOld', 'ls', '等待', '取代', ''],
        ['logout', 'tkOld', 'ls', '驗證', '取代', ''],
        ['logout', 'tkOld', 'ls', '之後', '成功', ''],

        //登出先呼叫, 以另一令牌登入: 皆生效, 該令牌不受登出影響
        ['logout', 'tkNew', 'url', '等待', '成功', 'tkNew'],
        ['logout', 'tkNew', 'url', '驗證', '成功', 'tkNew'],
        ['logout', 'tkNew', 'url', '之後', '成功', 'tkNew'],
        ['logout', 'tkNew', 'ls', '等待', '成功', 'tkNew'],
        ['logout', 'tkNew', 'ls', '驗證', '成功', 'tkNew'],
        ['logout', 'tkNew', 'ls', '之後', '成功', 'tkNew'],

        //登入先呼叫: 後呼叫之登出為準, 登入一律不生效
        ['login', 'tkOld', 'url', '等待', '取代', ''],
        ['login', 'tkOld', 'url', '驗證', '取代', ''],
        ['login', 'tkOld', 'url', '之後', '取代', ''],
        ['login', 'tkOld', 'ls', '等待', '取代', ''],
        ['login', 'tkOld', 'ls', '驗證', '取代', ''],
        ['login', 'tkOld', 'ls', '之後', '取代', ''],
        ['login', 'tkNew', 'url', '等待', '取代', ''],
        ['login', 'tkNew', 'url', '驗證', '取代', ''],
        ['login', 'tkNew', 'url', '之後', '取代', ''],
        ['login', 'tkNew', 'ls', '等待', '取代', ''],
        ['login', 'tkNew', 'ls', '驗證', '取代', ''],
        ['login', 'tkNew', 'ls', '之後', '取代', ''],
    ]
    for (let logoutReply of ['ok', 500]) {
        it(`TO1 起跑順序 × 令牌異同 × 令牌來源 × 登出完成之時點, 逐格為固定之結果(登出${logoutReply === 'ok' ? '成功' : '失敗'})`, async function() {
            assert.equal(new Set(CELLS.map((v) => v.slice(0, 4).join())).size, 24)
            for (let [first, tk, src, phase, wantLogin, wantLs] of CELLS) {
                let tag = [first, tk, src, phase].join()
                open({ [KEY]: 'tkOld' }, src === 'url' ? 'tkOld' : '')
                let ll = wui('app', { params, timeWaitAnimation: WAIT })

                //依序呼叫, 登入之令牌於登出呼叫後才換上, 登出恆以tkOld送出
                let a = first === 'login' ? call(ll, 'login') : null
                let b = call(ll, 'logout')
                if (src === 'url') {
                    setUrlToken(tk)
                }
                else {
                    env.ls.set(KEY, tk)
                }
                if (a === null) {
                    a = call(ll, 'login')
                }

                let endLogout = async () => {
                    reqOf('/logout').settle(logoutReply)
                    return await b.pm
                }
                let endLogin = async () => {
                    let req = reqOf('/app/api/getUserByToken')
                    assert.equal(tokenOf(req), tk, tag)
                    req.settle(OK)
                    return await a.pm
                }

                let rLogout = null
                let rLogin = null
                if (phase === '等待') {
                    await env.advance(WAIT - 500)
                    assert.equal(env.reqs.length, 1, tag) //登入仍在等待
                    rLogout = await endLogout()
                    assert.equal(env.ls.get(KEY), '', tag)
                    await env.advance(500)
                    rLogin = await endLogin()
                }
                else {
                    await env.advance(WAIT)
                    assert.equal(env.reqs.length, 2, tag)
                    if (phase === '驗證') {
                        rLogout = await endLogout()
                        assert.equal(env.ls.get(KEY), '', tag)
                        rLogin = await endLogin()
                    }
                    else {
                        rLogin = await endLogin()
                        rLogout = await endLogout()
                    }
                }

                assert.equal(tokenOf(reqOf('/logout')), 'tkOld', tag)
                assert.equal(rLogout.state, logoutReply === 'ok', tag)
                assert.deepEqual(b.names, logoutReply === 'ok' ? ['procLogout', 'afterLogout', 'logoutSuccess'] : ['afterLogout', 'logoutError'], tag)
                assert.deepEqual(rLogin, wantLogin === '成功' ? { state: true, data: { token: tk, user: USER } } : { state: false, data: SUPERSEDED }, tag)
                assert.deepEqual(a.names, wantLogin === '成功' ? ['afterGetUser', 'afterLogin', 'loginSuccess'] : ['afterLogin', 'loginError'], tag)
                assert.equal(env.ls.get(KEY), wantLs, tag)
            }
        })
    }

    it('TO2 登出因沒有令牌而失敗: 期間開始之登入不視為被取代, 沒有令牌者以無效令牌回報, 另有令牌者照常登入', async function() {
        open({})
        let ll = wui('app', { params, timeWaitAnimation: WAIT })
        let b = call(ll, 'logout')
        let a = call(ll, 'login')
        assert.deepEqual(await b.pm, { state: false, data: { text: '無法取得登出用token', msg: 'invalid token' } })
        await env.advance(WAIT)
        assert.deepEqual(await a.pm, { state: false, data: { text: '登入時無效令牌', msg: 'invalid token' } })
        assert.equal(env.reqs.length, 0)

        b = call(ll, 'logout')
        env.ls.set(KEY, 'tkNew')
        a = call(ll, 'login')
        assert.equal((await b.pm).state, false)
        await env.advance(WAIT)
        reqOf('/app/api/getUserByToken').settle(OK)
        assert.equal((await a.pm).state, true)
        assert.equal(env.ls.get(KEY), 'tkNew')
    })

    it('TO3 登入等待期間先後有兩個較早之登出完成: 以其中任一個所登出之令牌登入者皆不生效, 以他令牌登入者生效', async function() {
        for (let order of [[0, 1], [1, 0]]) {
            for (let src of ['url', 'ls']) {
                for (let tk of ['tk1', 'tk2', 'tk3']) {
                    let tag = [order, src, tk].join()
                    open({ [KEY]: 'tk1' })
                    let ll = wui('app', { params, timeWaitAnimation: WAIT })
                    let bs = [call(ll, 'logout')]
                    env.ls.set(KEY, 'tk2')
                    bs.push(call(ll, 'logout'))
                    env.ls.set(KEY, src === 'ls' ? tk : 'tk2')
                    setUrlToken(src === 'url' ? tk : '')
                    let a = call(ll, 'login')
                    await env.flush()
                    assert.deepEqual(env.reqs.map(tokenOf), ['tk1', 'tk2'], tag)
                    for (let i of order) {
                        env.reqs[i].settle('ok')
                        assert.equal((await bs[i].pm).state, true, tag)
                        assert.equal(env.ls.get(KEY), '', tag)
                    }
                    await env.advance(WAIT)
                    let req = reqOf('/app/api/getUserByToken')
                    assert.equal(tokenOf(req), tk, tag)
                    req.settle(OK)
                    assert.deepEqual(await a.pm, tk === 'tk3' ? { state: true, data: { token: 'tk3', user: USER } } : { state: false, data: SUPERSEDED }, tag)
                    assert.equal(env.ls.get(KEY), tk === 'tk3' ? 'tk3' : '', tag)
                }
            }
        }
    })

    it('TO4 令牌之讀取先後不變: 等待結束時依序取網址、localStorage, 皆無者才為等待期間被登出清除者', async function() {
        for (let [urlToken, lsToken, want] of [['tkUrl', 'tkLs', 'tkUrl'], ['', 'tkLs', 'tkLs'], ['', '', 'tkWas']]) {
            open({ [KEY]: 'tkOld' })
            let ll = wui('app', { params, timeWaitAnimation: WAIT })
            let b = call(ll, 'logout')
            env.ls.set(KEY, 'tkWas')
            let a = call(ll, 'login')
            await env.flush()
            env.reqs[0].settle('ok')
            await b.pm
            setUrlToken(urlToken)
            env.ls.set(KEY, lsToken)
            await env.advance(WAIT)
            let req = reqOf('/app/api/getUserByToken')
            assert.equal(tokenOf(req), want)
            req.settle(OK)
            assert.deepEqual(await a.pm, { state: true, data: { token: want, user: USER } })
            assert.equal(env.ls.get(KEY), want)
        }
    })

    it('TO4b 登出完成後網址之令牌才被移除: 以登出清除當時登入會取得之令牌(依序為網址、localStorage)計, 與所登出者相同即不生效, 為另一令牌者照常登入', async function() {
        for (let host of ['127.0.0.1', 'localhost']) { //開發模式亦不改用defToken
            for (let logoutReply of ['ok', 500]) {
                for (let [urlToken, lsToken, want] of [
                    ['tkOld', '', '取代'], //令牌只在網址
                    ['tkOld', 'tkLs', '取代'], //localStorage另有令牌, 仍以網址者為先
                    ['tkNew', '', '成功'], //登出呼叫後網址已換成另一令牌
                    ['tkNew', 'tkOld', '成功'],
                    ['', 'tkOld', '取代'], //登出完成前網址之令牌即已移除, 只剩localStorage者
                ]) {
                    let tag = [host, logoutReply, urlToken, lsToken].join()
                    open({}, 'tkOld', host)
                    let ll = wui('app', { params, timeWaitAnimation: WAIT })
                    let b = call(ll, 'logout')
                    setUrlToken(urlToken)
                    env.ls.set(KEY, lsToken)
                    let a = call(ll, 'login')
                    await env.flush()
                    assert.equal(tokenOf(reqOf('/logout')), 'tkOld', tag)
                    reqOf('/logout').settle(logoutReply)
                    assert.equal((await b.pm).state, logoutReply === 'ok', tag)
                    setUrlToken('') //應用於登出完成後才移除網址之令牌
                    await env.advance(WAIT)
                    let req = reqOf('/app/api/getUserByToken')
                    let tk = want === '成功' ? 'tkNew' : 'tkOld'
                    assert.equal(tokenOf(req), tk, tag)
                    req.settle(OK)
                    assert.deepEqual(await a.pm, want === '成功' ? { state: true, data: { token: tk, user: USER } } : { state: false, data: SUPERSEDED }, tag)
                    assert.deepEqual(a.names, want === '成功' ? ['afterGetUser', 'afterLogin', 'loginSuccess'] : ['afterLogin', 'loginError'], tag)
                    assert.equal(env.ls.get(KEY), want === '成功' ? tk : '', tag)
                }
            }
        }
    })

    it('TO4c 登出清除時網址與localStorage皆已沒有令牌: 沒有可留下者, 登入以無效令牌回報; 已有前一次登出留下者保留該次者', async function() {
        open({}, 'tkOld')
        let ll = wui('app', { params, timeWaitAnimation: WAIT })
        let b = call(ll, 'logout')
        let a = call(ll, 'login')
        setUrlToken('')
        await env.flush()
        reqOf('/logout').settle('ok')
        assert.equal((await b.pm).state, true)
        await env.advance(WAIT)
        assert.deepEqual(await a.pm, { state: false, data: { text: '登入時無效令牌', msg: 'invalid token' } })

        //兩次登出, 前一次完成時留下tk2, 其後網址之令牌移除, 後一次完成時已無令牌
        open({}, 'tk1')
        ll = wui('app', { params, timeWaitAnimation: WAIT })
        let b1 = call(ll, 'logout')
        setUrlToken('tk2')
        let b2 = call(ll, 'logout')
        a = call(ll, 'login')
        await env.flush()
        assert.deepEqual(env.reqs.map(tokenOf), ['tk1', 'tk2'])
        env.reqs[0].settle('ok')
        await b1.pm
        setUrlToken('')
        env.reqs[1].settle('ok')
        await b2.pm
        await env.advance(WAIT)
        assert.equal(tokenOf(reqOf('/app/api/getUserByToken')), 'tk2')
        reqOf('/app/api/getUserByToken').settle(OK)
        assert.deepEqual(await a.pm, { state: false, data: SUPERSEDED })
    })

    it('TO5b 登出清除時無法讀取localStorage且網址已無令牌: 登出照常清除與回報; 登入自行讀取時, 仍無法讀取者以該錯誤回報, 已可讀取者以當時之內容計', async function() {
        for (let again of [false, true]) {
            open({ [KEY]: 'tkOld' }, 'tkUrl')
            let ll = wui('app', { params, timeWaitAnimation: WAIT })
            let b = call(ll, 'logout')
            let a = call(ll, 'login')
            setUrlToken('')
            let err = new Error('denied')
            let gets = 0
            env.setLsHook((act) => {
                if (act === 'get') {
                    gets += 1
                    throw err
                }
            })
            await env.flush()
            reqOf('/logout').settle('ok')
            assert.deepEqual(await b.pm, { state: true, data: { token: 'tkUrl' } })
            assert.deepEqual(b.names, ['procLogout', 'afterLogout', 'logoutSuccess'])
            assert.equal(gets, 1) //確實走到讀取失敗
            assert.equal(env.ls.get(KEY), '')
            if (again) {
                env.setLsHook(null)
            }
            await env.advance(WAIT)
            let r = await a.pm
            assert.equal(r.state, false)
            if (again) {
                assert.deepEqual(r.data, { text: '登入時無效令牌', msg: 'invalid token' })
            }
            else {
                assert.equal(r.data.text, '登入時發生例外')
                assert.ok(r.data.msg === err)
            }
        }
    })

    it('TO5 登入等待期間無法讀取localStorage: 登出照常清除與回報, 不reject', async function() {
        open({ [KEY]: 'tkOld' }, 'tkUrl')
        let ll = wui('app', { params, timeWaitAnimation: WAIT })
        env.setLsHook((act) => {
            if (act === 'get') {
                throw new Error('denied')
            }
        })
        let b = call(ll, 'logout')
        let a = call(ll, 'login')
        await env.flush()
        env.reqs[0].settle('ok')
        assert.deepEqual(await b.pm, { state: true, data: { token: 'tkUrl' } })
        assert.deepEqual(b.names, ['procLogout', 'afterLogout', 'logoutSuccess'])
        assert.equal(env.ls.get(KEY), '')
        await env.advance(WAIT)
        reqOf('/app/api/getUserByToken').settle(OK)
        assert.deepEqual(await a.pm, { state: false, data: SUPERSEDED })
    })

    it('TO6 登出完成時沒有尚未取得令牌之登入: 不多讀localStorage', async function() {
        for (let withLogin of [false, true]) {
            open({ [KEY]: 'tkOld' })
            let ll = wui('app', { params })
            let b = call(ll, 'logout')
            if (withLogin) {
                call(ll, 'login')
                await env.advance(500) //已取得令牌
            }
            let gets = 0
            env.setLsHook((act) => {
                gets += act === 'get' ? 1 : 0
            })
            await env.flush()
            env.reqs[0].settle('ok')
            await b.pm
            assert.equal(gets, 0)
            assert.equal(env.ls.get(KEY), '')
        }
    })

    //隨機程式: 兩個實例、4至8次登入與登出, 起跑與完成之先後、令牌、成敗皆隨機, 逐事件與依規則寫成之模型比對(模型見tokenOrderGame.mjs)
    for (let [name, seed, n, burst] of [
        ['起跑與完成交錯', 20261229, 2000, false],
        ['全部起跑後才陸續完成', 18430001, 1000, true],
    ]) {
        it(`TO7 隨機登入與登出(${name}, ${n}局): 每次事件後之localStorage、各次之結果與回呼皆同模型`, async function() {
            let rand = mulberry32(seed)
            let bads = []
            let st = { calls: 0, superseded: 0, revoked: 0, success: 0, waitingLogout: 0, kept: 0 }
            for (let i = 0; i < n; i++) {
                let r = await playGame({ wui, rand, burst })
                for (let k of Object.keys(st)) {
                    st[k] += r.stat[k]
                }
                if (r.bad !== null) {
                    bads.push({ game: i, ...r })
                }
            }
            if (bads.length > 0) {
                assert.fail(`${bads.length}/${n}局不符, 第一局: ${JSON.stringify(bads[0], null, 1)}`)
            }

            //各種情形皆確實發生, 含登出於登入等待期間完成而使其不生效者, 與取令牌時以登出所留下者計者
            for (let k of Object.keys(st)) {
                assert.ok(st[k] >= n / 20, `${k}=${st[k]}`)
            }
        })
    }

})
