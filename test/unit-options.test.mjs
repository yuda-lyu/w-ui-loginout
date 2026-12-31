import assert from 'assert/strict'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { fakeBrowserEnv, loadSrc } from './tools/fakeBrowserEnv.mjs'


//unit-options: 選項之無效值處置與網址範本之取代、編碼, 以替身環境驗證, 不連線
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R20、R21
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

    it('O5b base與baseNoPort: 目前頁面所在資料夾之網址, 路徑末段不以斜線結尾者視為檔名而去除; 登入驗證之網址由其串接', async function() {
        for (let [href, base, baseNoPort] of [
            ['https://a.example/', 'https://a.example/', 'https://a.example/'],
            ['https://a.example/index.html', 'https://a.example/', 'https://a.example/'],
            ['https://a.example/app/', 'https://a.example/app/', 'https://a.example/app/'],
            ['https://a.example/app/index.html?x=/b/c#/d/e', 'https://a.example/app/', 'https://a.example/app/'],
            ['https://a.example/app', 'https://a.example/', 'https://a.example/'],
            ['https://a.example/v1.2/app/', 'https://a.example/v1.2/app/', 'https://a.example/v1.2/app/'],
            ['http://a.example:8080/app/index.html', 'http://a.example:8080/app/', 'http://a.example/app/'],
        ]) {
            open('tk', href)
            env.setReply({ body: { state: 'success', msg: { id: 'u1' } } })
            let ll = wui('app', { params: { x: '{base}|{baseNoPort}' } })
            assert.equal(ll.getUrl('x'), `${base}|${baseNoPort}`, href)
            let p = ll.login()
            await env.advance(500)
            assert.equal((await p).state, true, href)
            assert.deepEqual(env.reqs.map((r) => r.url), [`${base}api/getUserByToken?token=tk`], href)
            env.restore()
            env = null
        }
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

    it('O10 keyGlobal與params之鍵可含「.」「[」等字元: 登入、偵測、登出與取值皆照常, 只存取本專案之localStorage鍵', async function() {
        for (let keyGlobal of ['a.b', 'x[0]', 'app.v1.params']) {
            open()
            env.setReply({ body: { state: 'success', msg: { id: 'u1' } } })
            let ll = wui('app', { keyGlobal, params: { ...params, 'k.1': '<{token}>', 'k[0]': 'v' } })
            assert.equal(window[keyGlobal].site, 'app', keyGlobal)
            assert.equal(ll.getValue('site'), 'app', keyGlobal)
            assert.equal(ll.getValue('k.1'), '<{token}>', keyGlobal)
            assert.equal(ll.getValue('k[0]'), 'v', keyGlobal)
            assert.equal(ll.getUrl('k.1'), '<tk>', keyGlobal)
            let p = ll.login()
            await env.advance(500)
            assert.equal((await p).state, true, keyGlobal)
            let stop = await ll.detect({ timePeriod: 500 })
            await env.advance(500)
            stop()
            assert.equal((await ll.logout()).state, true, keyGlobal)
            assert.deepEqual(env.reqs.map((r) => r.url), [
                'http://127.0.0.1/app/api/getUserByToken?token=tk',
                'http://127.0.0.1/checkToken?token=tk',
                'http://127.0.0.1/logout?token=tk',
            ], keyGlobal)
            assert.deepEqual([...env.ls.entries()], [['app:userToken', '']], keyGlobal)
            env.restore()
            env = null
        }
    })

    it('O10b getValue: 鍵以字面比對, 未設定者回傳空字串', function() {
        open()
        let ll = wui('app', { params: { a: { b: 1 }, n: 0, z: null } })
        assert.deepEqual(ll.getValue('a'), { b: 1 })
        assert.equal(ll.getValue('a.b'), '')
        assert.equal(ll.getValue('n'), 0)
        assert.equal(ll.getValue('z'), null)
        assert.equal(ll.getValue('none'), '')
        assert.equal(ll.getValue(), '')
    })

    it('O10c params之鍵: 內建流程只讀取checkToken與logOut, 其餘由getUrl(取代佔位)、getValue(原值)取用; 由本套件填入之鍵不採用使用端所給者', async function() {
        open()
        env.setReply({ body: { state: 'success', msg: { id: 'u1' } } })
        let extra = { logIn: '{base}sso/?sid=s1', goSSO: '{base}sso/?token={token}', goPerm: '{baseNoPort}perm/?token={token}' }
        let ll = wui('app', { params: { ...params, ...extra, site: 'x', origin: 'http://x.example', originNoPort: 'http://x.example', base: 'http://x.example/', baseNoPort: 'http://x.example/' } })
        let p = ll.login()
        await env.advance(500)
        assert.equal((await p).state, true)
        let stop = await ll.detect({ timePeriod: 500 })
        await env.advance(500)
        stop()
        assert.equal((await ll.logout()).state, true)
        assert.deepEqual(env.reqs.map((r) => r.url), [
            'http://127.0.0.1/app/api/getUserByToken?token=tk',
            'http://127.0.0.1/checkToken?token=tk',
            'http://127.0.0.1/logout?token=tk',
        ])
        env.ls.set('app:userToken', 'tk')
        assert.deepEqual(Object.keys(extra).map((k) => ll.getValue(k)), Object.values(extra))
        assert.deepEqual(Object.keys(extra).map((k) => ll.getUrl(k)), ['http://127.0.0.1/app/sso/?sid=s1', 'http://127.0.0.1/app/sso/?token=tk', 'http://127.0.0.1/app/perm/?token=tk'])
        assert.deepEqual(['site', 'origin', 'originNoPort', 'base', 'baseNoPort'].map((k) => ll.getValue(k)), ['app', 'http://127.0.0.1', 'http://127.0.0.1', 'http://127.0.0.1/app/', 'http://127.0.0.1/app/'])
    })

    it('O11 驗證端點之網址已含查詢字串者: 令牌接於其後, 既有參數不變', async function() {
        for (let [opt, url] of [
            [{ urlForVerify: 'http://sso.example/v' }, 'http://sso.example/v?token='],
            [{ urlForVerify: 'http://sso.example/v?app=x' }, 'http://sso.example/v?app=x&token='],
            [{ urlForVerify: '/v?app=x&b=1' }, '/v?app=x&b=1&token='],
            [{ apiNameForVerify: 'v2?app=x' }, 'http://127.0.0.1/app/api/v2?app=x&token='],
        ]) {
            open(TOKEN)
            let p = wui('app', opt).login()
            await env.advance(500)
            await p
            assert.deepEqual(env.reqs.map((r) => r.url), [`${url}${encodeURIComponent(TOKEN)}`])
            let q = new URL(env.reqs[0].url, 'http://127.0.0.1').searchParams
            assert.equal(q.get('token'), TOKEN)
            assert.equal(q.get('app'), url.includes('app=x') ? 'x' : null)
            env.restore()
            env = null
        }
    })

    it('O12 網址為純空白者視為無效, 不送出請求: urlForVerify於建構時拋錯, checkToken與logOut視為未設定', async function() {
        for (let v of [' ', '   ', '\t\n', '　']) {
            open()
            assert.throws(() => wui('app', { params, urlForVerify: v }), { name: 'Error', message: 'invalid opt.urlForVerify: must be a non-blank string' })
            assert.equal(window.___params___, undefined)
            let ll = wui('app', { params: { checkToken: v, logOut: v } })
            await assert.rejects(ll.detect({ timePeriod: 500 }), { text: '無法取得驗證令牌用設定資訊', msg: 'invalid urlCheckToken' })
            assert.equal(env.activeCount(), 0)
            assert.deepEqual(await ll.logout(), { state: false, data: { text: '無法取得登出用設定資訊', msg: 'invalid urlLogOut' } })
            assert.equal(env.reqs.length, 0)
            env.restore()
            env = null
        }
    })

    it('O13 defToken: 開發模式且沒有令牌時送出, 無效值取預設sys', async function() {
        for (let [v, token] of [['dev1', 'dev1'], ['sys', 'sys'], [undefined, 'sys'], [null, 'sys'], [123, 'sys'], [0, 'sys'], [true, 'sys'], ['', 'sys'], [{}, 'sys'], [[], 'sys'], [() => 'x', 'sys']]) {
            open('', 'http://localhost/app/')
            let p = wui('app', { defToken: v }).login()
            await env.advance(500)
            await p
            assert.deepEqual(env.reqs.map((r) => r.url), [`http://localhost/app/api/getUserByToken?token=${token}`], String(v))
            env.restore()
            env = null
        }
    })

    it('O13b timeWaitAnimation: 只收0至2147483647之十進位整數, 無效值取預設0', async function() {
        for (let [v, n] of [[900, 0], ['900', 0], [0, 1], ['0xbb8', 1], [900.5, 1], [-1, 1], [2147483648, 1]]) {
            open()
            let p = wui('app', { timeWaitAnimation: v }).login()
            await env.advance(500)
            assert.equal(env.reqs.length, n, `v=${typeof v} ${String(v)}`)
            await env.advance(1500)
            assert.equal(env.reqs.length, 1)
            await p
            env.restore()
            env = null
        }
    })

    it('O14 params須為一般物件: 帶自訂標籤者亦可, 類別實例、陣列與偽裝標籤者視為未給', function() {
        class Params {}
        let bare = Object.assign(Object.create(null), { x: 'v' })
        let tagged = { x: 'v', [Symbol.toStringTag]: 'Abc' }
        let fake = Object.assign([], { x: 'v', [Symbol.toStringTag]: 'Object' })
        for (let [v, want] of [[{ x: 'v' }, 'v'], [bare, 'v'], [tagged, 'v'], [fake, ''], [Object.assign(new Params(), { x: 'v' }), ''], [Object.assign([], { x: 'v' }), ''], [Object.assign(() => {}, { x: 'v' }), '']]) {
            open()
            assert.equal(wui('app', { params: v }).getValue('x'), want)
            env.restore()
            env = null
        }
    })

    it('O15 getApi: path須為非空字串, 否則以字串reject而不送出請求', async function() {
        open()
        let ll = wui('app', { params })
        for (let v of [undefined, null, '', 0, 123, true, {}, []]) {
            let err = await ll.getApi(v).then(() => 'resolved', (e) => e)
            assert.equal(err, 'invalid path: must be a non-empty string')
        }
        assert.equal(env.reqs.length, 0)
        assert.deepEqual(await ll.getApi('a?b=1'), { state: 'success', msg: 'm200' })
        assert.deepEqual(env.reqs.map((r) => r.url), ['http://127.0.0.1/app/api/a?b=1'])
    })

    it('O16 site須為非空字串, 否則於建構時拋錯, 不寫入全域', function() {
        open()
        for (let v of [undefined, null, '', 0, 123, true, {}, [], ['app']]) {
            assert.throws(() => wui(v, { params }), { name: 'Error', message: 'invalid site: must be a non-empty string' })
        }
        assert.equal(window.___params___, undefined)
    })

    it('O17 選項之讀取次序: debug晚於全部其他選項, 每鍵只讀一次', async function() {
        open('')
        let ll = wui('app', { params })
        let KEYS = {
            wui: ['params', 'keyGlobal', 'timeWaitAnimation', 'defToken', 'apiName', 'apiNameForVerify', 'urlForVerify', 'retry'],
            login: ['afterGetUser', 'afterLogin', 'loginError', 'loginSuccess'],
            detect: ['timePeriod', 'timeErrorTolerant', 'procCheckToken', 'procLogout', 'procError', 'procRecover'],
            logout: ['procLogout', 'afterLogout', 'logoutError', 'logoutSuccess'],
        }
        for (let [name, keys] of Object.entries(KEYS)) {
            let reads = []
            let opt = {}
            for (let key of ['debug', ...keys]) {
                Object.defineProperty(opt, key, {
                    enumerable: true,
                    get: () => {
                        reads.push(key)
                        return undefined
                    },
                })
            }
            if (name === 'wui') {
                wui('app', opt)
            }
            else {
                let p = ll[name](opt).catch(() => {})
                await env.advance(500)
                await p
            }
            assert.deepEqual(reads, [...keys, 'debug'], name)
        }
    })

    it('O18 debug為true時: 無效而改用預設之選項各有一則提示, 標明所屬函數、鍵名與應有之種類', async function() {
        open('')
        let ll = wui('app', { params })
        let FUN = 'a function'
        let cases = {
            wui: ['w-ui-loginout', {
                params: 'a plain object',
                keyGlobal: 'a non-empty string',
                timeWaitAnimation: 'an integer from 0 to 2147483647',
                defToken: 'a non-empty string',
                retry: 'a non-negative integer',
            }],
            login: ['w-ui-loginout login', { afterGetUser: FUN, afterLogin: FUN, loginError: FUN, loginSuccess: FUN }],
            detect: ['w-ui-loginout detect', {
                timePeriod: 'an integer from 1 to 2147483647',
                timeErrorTolerant: 'a non-negative integer',
                procCheckToken: FUN,
                procLogout: FUN,
                procError: FUN,
                procRecover: FUN,
            }],
            logout: ['w-ui-loginout logout', { procLogout: FUN, afterLogout: FUN, logoutError: FUN, logoutSuccess: FUN }],
        }
        for (let [name, [tag, descs]] of Object.entries(cases)) {
            getOptReader.resetWarned() //同一鍵每個行程只提示一次, 重設後不受他案影響
            let msgs = []
            let opt = { debug: true, funLog: (msg) => msgs.push(msg) }
            for (let key of Object.keys(descs)) {
                opt[key] = true
            }
            if (name === 'wui') {
                wui('app', opt)
            }
            else {
                let p = ll[name](opt).catch(() => {})
                await env.advance(500)
                await p
            }
            assert.deepEqual(msgs.map((v) => v.split(', using ')[0]), Object.entries(descs).map(([key, desc]) => `[${tag}] invalid opt.${key}: must be ${desc}`), name)
        }
    })

})
