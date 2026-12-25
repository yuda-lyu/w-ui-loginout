import assert from 'assert/strict'
import { fakeBrowserEnv, loadSrc } from './tools/fakeBrowserEnv.mjs'


//unit-options: 選項之無效值處置與網址範本之取代、編碼, 以替身環境驗證, 不連線
//斷言對應規則帳本(sgud/rule/rulebook.md)之R20、R21
describe('unit-options', function() {

    let TOKEN = `a+b/c==&d=1#e?f %41$&$'{origin}中` //含網址保留字元、已編碼樣式、取代樣式與佔位字樣

    let wui = null
    let env = null

    before(async function() {
        wui = await loadSrc()
    })

    //open, 建立替身環境, 令牌存於localStorage
    let open = (token = 'tk', href = undefined) => {
        env = fakeBrowserEnv({ href, ls: { 'app:userToken': token } })
    }

    afterEach(function() {
        if (env !== null) {
            env.restore()
            env = null
        }
    })

    let params = { checkToken: '{origin}/checkToken?token={token}', logOut: '{origin}/logout?token={token}' }

    //tokenOf, 伺服器依標準查詢字串解析所得之令牌
    let tokenOf = (req) => {
        return new URL(req.url).searchParams.get('token')
    }

    it('O1 timePeriod: 1至2147483647之整數(含數字字串)有效, 其他取預設2000', async function() {
        let cases = [
            [1, 1],
            [500, 500],
            ['500', 500],
            [2147483647, 2147483647],
            [2147483648, 2000],
            [Number.MAX_SAFE_INTEGER, 2000],
            [Infinity, 2000],
            [NaN, 2000],
            [0, 2000],
            [-1, 2000],
            [1.5, 2000],
            ['abc', 2000],
            ['', 2000],
            [true, 2000],
            [null, 2000],
            [undefined, 2000],
        ]
        open()
        let ll = wui('app', { params })
        for (let [v, ms] of cases) {
            let stop = await ll.detect({ timePeriod: v })
            assert.equal(env.intervals.at(-1).ms, ms, `v=${typeof v} ${String(v)}`)
            stop()
        }
    })

    it('O2 retry: 0以上之有限整數(含數字字串)有效, 其他取預設3', async function() {
        let cases = [
            [0, 1],
            [1, 2],
            ['2', 3],
            [5, 6],
            [Infinity, 4],
            [-Infinity, 4],
            [NaN, 4],
            [-1, 4],
            [1.5, 4],
            ['abc', 4],
            ['', 4],
            [true, 4],
            [null, 4],
            [undefined, 4],
        ]
        for (let [v, n] of cases) {
            open()
            env.setReply(401)
            let ll = wui('app', { params, retry: v })
            await ll.detect({ timePeriod: 500 })
            await env.advance(500)
            assert.equal(env.reqs.length, n, `v=${typeof v} ${String(v)}`)
            env.restore()
            env = null
        }
    })

    it('O3 其餘選項: 無效值取預設', async function() {
        for (let v of [null, 123, '', {}, []]) {
            open()
            let ll = wui('app', { params: 'abc', keyGlobal: v, defToken: v, timeWaitAnimation: 2147483648 })
            assert.deepEqual(Object.keys(window.___params___).sort(), ['base', 'baseNoPort', 'origin', 'originNoPort', 'site'])
            let p = ll.login()
            await env.advance(500)
            assert.equal((await p).state, false) //替身之回應無使用者物件
            assert.deepEqual(env.reqs.map((r) => r.url), ['http://127.0.0.1/app/api/getUserByToken?token=tk'])
            env.restore()
            env = null
        }
    })

    it('O3b 決定令牌送往何處之選項(urlForVerify、apiName、apiNameForVerify): 給了而無效(含讀取時拋錯)即於建構時拋錯, 訊息不含該值, 不改用預設', function() {
        let descs = { urlForVerify: 'a string', apiName: 'a non-empty string', apiNameForVerify: 'a non-empty string' }
        for (let key of Object.keys(descs)) {
            let bads = [123, 0, NaN, true, false, {}, [], ['http://sso.example/v'], new URL('http://sso.example/v'), () => 'http://sso.example/v']
            if (key !== 'urlForVerify') {
                bads.push('')
            }
            let opts = bads.map((v) => ({ params, [key]: v }))
            opts.push(Object.defineProperty({ params }, key, {
                enumerable: true,
                get: () => {
                    throw new Error('boom http://sso.example/v')
                },
            }))
            open()
            for (let opt of opts) {
                assert.throws(() => wui('app', opt), { name: 'Error', message: `invalid opt.${key}: must be ${descs[key]}` })
            }
            assert.equal(window.___params___, undefined) //未寫入全域
            assert.equal(env.reqs.length, 0)
            env.restore()
            env = null
        }
    })

    it('O3c urlForVerify、apiName、apiNameForVerify: undefined與null為未給, urlForVerify之空字串代表不指定; 有效值即為令牌送往之處', async function() {
        let urlDef = 'http://127.0.0.1/app/api/getUserByToken?token=tk'
        let cases = [
            [{ urlForVerify: undefined, apiName: undefined, apiNameForVerify: undefined }, urlDef],
            [{ urlForVerify: null, apiName: null, apiNameForVerify: null }, urlDef],
            [{ urlForVerify: '' }, urlDef],
            [{ apiName: 'a2' }, 'http://127.0.0.1/app/a2/getUserByToken?token=tk'],
            [{ apiNameForVerify: 'v2' }, 'http://127.0.0.1/app/api/v2?token=tk'],
            [{ urlForVerify: 'http://sso.example/v', apiName: 'a2', apiNameForVerify: 'v2' }, 'http://sso.example/v?token=tk'],
        ]
        for (let [opt, url] of cases) {
            open()
            let ll = wui('app', opt)
            let p = ll.login()
            await env.advance(500)
            await p
            assert.deepEqual(env.reqs.map((r) => r.url), [url])
            env.restore()
            env = null
        }
    })

    it('O4 設定物件只認一般物件之自有屬性: 非一般物件者, 建構時拋錯, login、detect、logout則視為未給', async function() {
        class Opt {}
        let n = 0
        let vals = {
            params,
            timePeriod: 500,
            loginError: () => {
                n += 1
            },
            logoutError: () => {
                n += 1
            },
        }
        let bads = [Object.assign(new Opt(), vals), Object.assign(Object.create({ retry: 0 }), vals), Object.assign([], vals), 'abc', 123]
        for (let opt of bads) {
            open('')
            assert.throws(() => wui('app', opt), { name: 'Error', message: 'invalid opt: must be a readable object' })
            assert.equal(window.___params___, undefined)
            let ll = wui('app', { params })
            await ll.detect(opt)
            assert.equal(env.intervals.at(-1).ms, 2000)
            let p = ll.login(opt)
            await env.advance(500)
            assert.equal((await p).state, false)
            assert.equal((await ll.logout(opt)).state, false)
            assert.equal(n, 0)
            env.restore()
            env = null
        }

        //對照: 以一般物件傳入者皆被讀取
        open('')
        let ll = wui('app', vals)
        await ll.detect(vals)
        assert.equal(env.intervals.at(-1).ms, 500)
        let p = ll.login(vals)
        await env.advance(500)
        await p
        await ll.logout(vals)
        assert.equal(n, 2)
    })

    it('O4b 設定物件未給或為null: 全部取預設', async function() {
        for (let opt of [undefined, null]) {
            open()
            let ll = wui('app', opt)
            window.___params___.checkToken = params.checkToken
            env.setReply(401)
            await ll.detect({ timePeriod: 500 })
            await env.advance(500)
            assert.equal(env.reqs.length, 4)
            env.restore()
            env = null
        }
    })

    it('O5 getUrl: 各佔位之全部出現處皆取代', function() {
        open()
        let one = '{token}|{origin}|{originNoPort}|{base}|{baseNoPort}'
        let ll = wui('app', { params: { x: `${one}#${one}#${one}` } })
        let r = 'tk|http://127.0.0.1|http://127.0.0.1|http://127.0.0.1/app/|http://127.0.0.1/app/'
        assert.equal(ll.getUrl('x'), `${r}#${r}#${r}`)
    })

    it('O6 getUrl: 值以字面取代, 不展開取代樣式, 亦不再取代值內之佔位字樣', function() {
        open(`$&$'$\`$$$1{base}`, `http://127.0.0.1/$&/$$/`)
        let ll = wui('app', { params: { x: '<{token}><{base}>' } })
        assert.equal(ll.getUrl('x'), `<${encodeURIComponent(`$&$'$\`$$$1{base}`)}><http://127.0.0.1/$&/$$/>`)
    })

    it('O7 getUrl: 範本非字串拋TypeError, 未設定者回傳空字串', function() {
        open()
        let ll = wui('app', { params: { a: 123, b: null, c: {}, d: '' } })
        for (let k of ['a', 'b', 'c']) {
            assert.throws(() => ll.getUrl(k), TypeError)
        }
        assert.equal(ll.getUrl('d'), '')
        assert.equal(ll.getUrl('none'), '')
    })

    it('O8 令牌併入網址時編碼: login、detect、logout之伺服器端皆讀得原令牌', async function() {
        for (let urlForVerify of ['', 'http://127.0.0.1/sso/getUserByToken']) {
            open(TOKEN)
            env.setReply('ok')
            let ll = wui('app', { params, urlForVerify })

            //login
            let p = ll.login()
            await env.advance(500)
            await p
            assert.equal(env.reqs.length, 1)
            assert.equal(env.reqs[0].url, `${urlForVerify || 'http://127.0.0.1/app/api/getUserByToken'}?token=${encodeURIComponent(TOKEN)}`)
            assert.equal(tokenOf(env.reqs[0]), TOKEN)

            //detect, 替身之登入不成功而清除令牌, 重新寫入
            env.ls.set('app:userToken', TOKEN)
            await ll.detect({ timePeriod: 500 })
            await env.advance(500)
            assert.equal(env.reqs.length, 2)
            assert.equal(tokenOf(env.reqs[1]), TOKEN)

            //logout
            await ll.logout()
            assert.equal(env.reqs.length, 3)
            assert.equal(tokenOf(env.reqs[2]), TOKEN)
            env.restore()
            env = null
        }
    })

    it('O9 一般令牌編碼前後相同', function() {
        for (let token of ['sys', '3f2b8c1e-7d44-4a0b-9a61-0c5e2f7a91bd', 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6InUxIn0.x-_Y7z', 'A1b2~c.d_e-f']) {
            open(token)
            let ll = wui('app', { params: { x: '?token={token}' } })
            assert.equal(ll.getUrl('x'), `?token=${token}`)
            env.restore()
            env = null
        }
    })

})
