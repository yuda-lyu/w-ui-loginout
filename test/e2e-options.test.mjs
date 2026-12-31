import assert from 'assert'
import { setupE2e, readEvents, waitEvent, evsOf } from './tools/e2eHelpers.mjs'


//e2e-options: 由src之opt鍵與公開函式全列舉(反向覆蓋)補齊之案例
//斷言對應規則帳本(sgud/rule/rulebook_testlist.md)測試清單之P2–P11
describe('e2e-options', function() {

    let env = setupE2e({ name: 'e2e-options' })

    let tpl = '{token}|{origin}|{originNoPort}|{base}|{baseNoPort}'

    it('P2 公開函式: getUrl之五種佔位符、parseUrl、getTokenFromUrl、getToken(URL優先於LS)、getValue', async function() {
        let cfg = {
            login: false,
            wopt: { params: { x: tpl } },
            calls: [
                { fn: 'getUrl', args: ['x'] },
                { fn: 'getUrl', args: ['noSuchKey'] },
                { fn: 'parseUrl' },
                { fn: 'getTokenFromUrl' },
                { fn: 'getToken' },
                { fn: 'getValue', args: ['site'] },
                { fn: 'getValue', args: ['x'] },
            ],
        }
        let { page } = await env.openApp({ search: '?token=urlv&a=1', preLS: 'lsv', cfg })
        await waitEvent(page, 'call.getValue', { count: 2 })
        let evs = await readEvents(page)
        let o = `http://127.0.0.1:${env.port}` //作業系統配發之實際埠
        let gu = evsOf(evs, 'call.getUrl')
        assert.strictEqual(gu[0].arg, `urlv|${o}|http://127.0.0.1|${o}/app/|http://127.0.0.1/app/`)
        assert.strictEqual(gu[1].arg, '')
        assert.deepStrictEqual(evsOf(evs, 'call.parseUrl')[0].arg, { token: 'urlv', a: '1' })
        assert.strictEqual(evsOf(evs, 'call.getTokenFromUrl')[0].arg, 'urlv')
        assert.strictEqual(evsOf(evs, 'call.getToken')[0].arg, 'urlv')
        assert.deepStrictEqual(evsOf(evs, 'call.getValue').map((v) => v.arg), ['probe', tpl])
    })

    it('P2b getToken: URL無token時取LS', async function() {
        let { page } = await env.openApp({ preLS: 'lsv', cfg: { login: false, calls: [{ fn: 'getToken' }] } })
        await waitEvent(page, 'call.getToken')
        assert.strictEqual(evsOf(await readEvents(page), 'call.getToken')[0].arg, 'lsv')
    })

    it('P2c getApi: 成功resolve回應本文, 500時reject字串(不含網址)', async function() {
        let { page } = await env.openApp({ cfg: { login: false, calls: [{ fn: 'getApi', args: ['getUserByToken?token=good'] }] } })
        await waitEvent(page, 'call.getApi.resolve')
        assert.deepStrictEqual(evsOf(await readEvents(page), 'call.getApi.resolve')[0].arg, { state: 'success', msg: { id: 'u1', name: 'User u1', token: 'good' } })

        env.srv.setMode({ verify: 'e500' })
        let r2 = await env.openApp({ cfg: { login: false, calls: [{ fn: 'getApi', args: ['getUserByToken?token=good'] }] } })
        await waitEvent(r2.page, 'call.getApi.reject')
        assert.strictEqual(evsOf(await readEvents(r2.page), 'call.getApi.reject')[0].arg, 'Error: Request failed with status code 500')
    })

    it('P3 keyGlobal自訂: 參數存於自訂鍵, getValue由其讀取, 不寫預設鍵', async function() {
        let cfg = {
            login: false,
            wopt: { keyGlobal: '__kg__', params: { x: 'v' } },
            calls: [{ fn: 'getValue', args: ['x'] }],
            dumpGlobal: ['__kg__', '___params___'],
        }
        let { page } = await env.openApp({ cfg })
        await waitEvent(page, 'global.___params___')
        let evs = await readEvents(page)
        assert.deepStrictEqual(evsOf(evs, 'global.__kg__')[0].arg, ['base', 'baseNoPort', 'origin', 'originNoPort', 'site', 'x'])
        assert.strictEqual(evsOf(evs, 'global.___params___')[0].arg, '[undefined]')
        assert.strictEqual(evsOf(evs, 'call.getValue')[0].arg, 'v')
    })

    it('P4 timeWaitAnimation: 驗證請求於延遲後才送出(預設0則立即)', async function() {
        let delayOf = () => {
            let lg = env.srv.getLog()
            let tPage = lg.find((v) => v.path === '/app/').t
            let tVerify = lg.find((v) => v.path === '/app/api/getUserByToken').t
            return tVerify - tPage
        }

        let { page } = await env.openApp({ token: 'good', cfg: { wopt: { timeWaitAnimation: 1500 } } })
        await waitEvent(page, 'login.return')
        let d1 = delayOf()
        assert.ok(d1 >= 1400, `d1=${d1}`)

        env.srv.clearLog()
        let r2 = await env.openApp({ token: 'good' })
        await waitEvent(r2.page, 'login.return')
        let d0 = delayOf()
        assert.ok(d0 < 1000, `d0=${d0}`)
    })

    it('P5 defToken自訂: 開發模式無token時送出自訂值', async function() {
        let { page } = await env.openApp({ host: 'localhost', cfg: { wopt: { defToken: 'mydef' } } })
        await waitEvent(page, 'login.return')
        let reqs = env.srv.getLog().filter((v) => v.path === '/app/api/getUserByToken')
        assert.deepStrictEqual(reqs.map((v) => v.query.token), ['mydef'])
        assert.strictEqual(evsOf(await readEvents(page), 'loginSuccess')[0].arg.token, 'mydef')
    })

    it('P6 apiName、apiNameForVerify自訂: 驗證請求路徑改變', async function() {
        let { page } = await env.openApp({ token: 'good', cfg: { wopt: { apiName: 'myapi', apiNameForVerify: 'whoami' } } })
        await waitEvent(page, 'login.return')
        let paths = env.srv.getLog().map((v) => v.path)
        assert.ok(paths.includes('/app/myapi/whoami'))
        assert.ok(!paths.includes('/app/api/getUserByToken'))
        assert.strictEqual(evsOf(await readEvents(page), 'loginSuccess').length, 1)
    })

    it('P7 retry自訂為0: detect檢查失敗只請求1次即procLogout', async function() {
        env.srv.setMode({ checkToken: 'e401' })
        let cfg = { wopt: { retry: 0, params: { checkToken: '{origin}/sso/api/checkToken?token={token}' } }, detect: { timePeriod: 200 } }
        let { page } = await env.openApp({ token: 'good', cfg })
        await waitEvent(page, 'detect.procLogout')
        let reqs = env.srv.getLog().filter((v) => v.path === '/sso/api/checkToken')
        assert.strictEqual(reqs.length, 1)
    })

    it('P8 回呼回傳promise時被await: 後續回呼於其完成後才呼叫', async function() {
        let cfg = {
            wopt: { params: { logOut: '{origin}/sso/api/logout?token={token}' } },
            async: ['afterGetUser', 'logout.procLogout'],
            asyncMs: 300,
        }
        let { page } = await env.openApp({ token: 'good', cfg })
        await waitEvent(page, 'login.return')
        await page.locator('#btnLogout').click()
        await waitEvent(page, 'logout.return')
        let names = (await readEvents(page)).map((v) => v.ev)
        let idx = (n) => names.indexOf(n)
        assert.ok(idx('afterGetUser') < idx('afterGetUser.done') && idx('afterGetUser.done') < idx('afterLogin'), names.join(','))
        assert.ok(idx('afterLogin') < idx('loginSuccess'))
        assert.ok(idx('logout.procLogout') < idx('logout.procLogout.done') && idx('logout.procLogout.done') < idx('afterLogout'), names.join(','))
        assert.ok(idx('afterLogout') < idx('logoutSuccess'))
    })

    it('P9 getUrl: 佔位重複出現時全部取代, 令牌編碼且取代樣式不展開', async function() {
        let token = `a+b/c=&d#e%41$&$'{origin}`
        let cfg = { login: false, wopt: { params: { x: `${tpl}#${tpl}` } }, calls: [{ fn: 'getUrl', args: ['x'] }] }
        let { page } = await env.openApp({ preLS: token, cfg })
        await waitEvent(page, 'call.getUrl')
        let o = `http://127.0.0.1:${env.port}` //作業系統配發之實際埠
        let r = `${encodeURIComponent(token)}|${o}|http://127.0.0.1|${o}/app/|http://127.0.0.1/app/`
        assert.strictEqual(evsOf(await readEvents(page), 'call.getUrl')[0].arg, `${r}#${r}`)
    })

    it('P10 令牌含網址保留字元: 登入驗證(兩種端點)、檢查令牌與登出時, 伺服器皆收到原令牌', async function() {
        let token = `a+b/c=&d#e%41$&`
        let params = { logOut: '{origin}/sso/api/logout?token={token}', checkToken: '{origin}/sso/api/checkToken?token={token}' }
        for (let urlForVerify of ['', `http://127.0.0.1:${env.port}/sso/api/getUserByToken`]) {
            env.srv.clearLog()
            let { page } = await env.openApp({ token, cfg: { wopt: { params, urlForVerify }, detect: { timePeriod: 200 } } })
            await waitEvent(page, 'detect.procCheckToken')
            await page.locator('#btnLogout').click()
            await waitEvent(page, 'logout.return')
            let reqs = env.srv.getLog().filter((v) => v.path.includes('/api/'))
            let paths = [...new Set(reqs.map((v) => v.path))]
            assert.deepStrictEqual(paths, [urlForVerify === '' ? '/app/api/getUserByToken' : '/sso/api/getUserByToken', '/sso/api/checkToken', '/sso/api/logout'])
            assert.deepStrictEqual([...new Set(reqs.map((v) => v.query.token))], [token])
        }
    })

    it('P11 urlForVerify、apiName、apiNameForVerify給了而無效: 建構時拋錯, 令牌不送往任何端點', async function() {
        let descs = { urlForVerify: 'a string', apiName: 'a non-empty string', apiNameForVerify: 'a non-empty string' }
        for (let key of Object.keys(descs)) {
            env.srv.clearLog()
            let { page } = await env.openApp({ token: 'good', cfg: { wopt: { [key]: ['http://sso.example/v'] } } })
            await waitEvent(page, 'construct.throw')
            assert.strictEqual(evsOf(await readEvents(page), 'construct.throw')[0].arg.message, `invalid opt.${key}: must be ${descs[key]}`)
            assert.deepStrictEqual(env.srv.getLog().filter((v) => v.path.includes('/api/')), [])
        }
    })

})
